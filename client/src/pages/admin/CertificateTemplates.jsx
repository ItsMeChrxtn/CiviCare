import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import { FiUpload, FiEye, FiDownload, FiRotateCcw, FiSave, FiFileText } from 'react-icons/fi';
import api from '../../utils/api';
import { downloadFile } from '../../utils/download';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import { CardSkeleton } from '../../components/common/Skeleton';

const HELP = {
  form: 'Fill-in form: the resident’s details are written into the blanks of this form. Download the current template, make your changes (e.g. new officials or logo) without moving the blanks, then upload it and check the preview.',
  letterhead:
    'Letterhead: upload the barangay’s letterhead (logo, header, officials, footer). The title, certificate wording, date and QR code are printed inside the text area below.',
};

const LayoutFields = ({ item, onSaved }) => {
  const [layout, setLayout] = useState(item.template.layout || { top: 30, left: 12, right: 12 });
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setLayout((l) => ({ ...l, [key]: e.target.value }));

  const save = async () => {
    setSaving(true);
    try {
      const { data } = await api.patch(`/certificate-templates/${item.type}/layout`, layout);
      toast.success(data.message);
      onSaved(data.data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-3 rounded-xl bg-gray-50 p-3 dark:bg-gray-800/50">
      <p className="mb-2 text-xs font-semibold text-gray-600 dark:text-gray-300">Text area on the page (percent of the page)</p>
      <div className="flex flex-wrap items-end gap-3">
        {[
          ['top', 'Starts from top', 5, 80],
          ['left', 'Left margin', 3, 40],
          ['right', 'Right margin', 3, 40],
        ].map(([key, label, min, max]) => (
          <div key={key}>
            <label htmlFor={`${item.type}-${key}`} className="mb-1 block text-xs">
              {label} (%)
            </label>
            <input id={`${item.type}-${key}`} type="number" min={min} max={max} value={layout[key]} onChange={set(key)} className="input-field !w-24 !py-1.5" />
          </div>
        ))}
        <button type="button" onClick={save} disabled={saving} className="btn-secondary !py-1.5 text-sm">
          <FiSave /> {saving ? 'Saving...' : 'Save position'}
        </button>
      </div>
      <p className="mt-2 text-xs text-gray-400">Move the text down if it covers the header, then check the preview.</p>
    </div>
  );
};

/**
 * Panel revision: the barangay uploads its own certificate templates, so a changed form
 * can be used right away without changing the system.
 */
const CertificateTemplates = () => {
  const [items, setItems] = useState(null);
  const [busy, setBusy] = useState('');
  const [resetting, setResetting] = useState(null);

  const load = () =>
    api
      .get('/certificate-templates')
      .then(({ data }) => setItems(data.data))
      .catch(() => setItems([]));
  useEffect(() => {
    load();
  }, []);

  const replace = (updated) => setItems((list) => list.map((i) => (i.type === updated.type ? updated : i)));

  const upload = async (item, file) => {
    if (!file) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') return toast.error('Please choose a PDF file.');
    if (file.size > 5 * 1024 * 1024) return toast.error('The template must be 5 MB or smaller.');
    setBusy(`${item.type}-upload`);
    try {
      const form = new FormData();
      form.append('template', file);
      const { data } = await api.post(`/certificate-templates/${item.type}`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
      replace(data.data);
      toast.success(`${data.message}. Check the preview before approving requests.`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Upload failed');
    } finally {
      setBusy('');
    }
  };

  const preview = async (item) => {
    const tab = window.open('', '_blank');
    setBusy(`${item.type}-preview`);
    try {
      const { data } = await api.get(`/certificate-templates/${item.type}/preview`, { responseType: 'blob' });
      const url = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
      if (tab) tab.location.href = url;
      else window.location.assign(url);
    } catch {
      tab?.close();
      toast.error('Preview failed');
    } finally {
      setBusy('');
    }
  };

  const reset = async () => {
    setBusy(`${resetting.type}-reset`);
    try {
      const { data } = await api.delete(`/certificate-templates/${resetting.type}`);
      replace(data.data);
      toast.success(data.message);
      setResetting(null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed');
    } finally {
      setBusy('');
    }
  };

  if (items === null) return <CardSkeleton />;

  return (
    <div className="card animate-fadeIn max-w-3xl space-y-4 p-6">
      <div>
        <p className="text-sm font-semibold">Certificate Templates</p>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Upload the barangay’s own PDF template for each document. New certificates are printed on the uploaded template; certificates already issued are not changed.
        </p>
      </div>

      {items.map((item) => (
        <div key={item.type} className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex min-w-0 items-start gap-2.5">
              <FiFileText className="mt-0.5 shrink-0 text-primary-600" />
              <div className="min-w-0">
                <p className="font-semibold">{item.label}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {item.template
                    ? `Using uploaded template: ${item.template.fileName} · ${format(new Date(item.template.updatedAt), 'MMM d, yyyy h:mm a')}`
                    : item.kind === 'form'
                      ? 'Using the built-in Barangay Certificate form'
                      : 'Using the standard layout (no letterhead uploaded)'}
                </p>
              </div>
            </div>
            <span className={`badge ${item.template ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400' : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'}`}>
              {item.template ? 'Custom template' : 'Built-in'}
            </span>
          </div>
          <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{HELP[item.kind]}</p>

          <div className="mt-3 flex flex-wrap gap-2">
            <label className={`btn-primary cursor-pointer !py-1.5 text-sm ${busy ? 'pointer-events-none opacity-60' : ''}`}>
              <FiUpload /> {busy === `${item.type}-upload` ? 'Uploading...' : item.template ? 'Replace PDF' : 'Upload PDF'}
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="sr-only"
                aria-label={`Upload template for ${item.label}`}
                onChange={(e) => {
                  upload(item, e.target.files[0]);
                  e.target.value = '';
                }}
              />
            </label>
            <button type="button" onClick={() => preview(item)} disabled={Boolean(busy)} className="btn-secondary !py-1.5 text-sm">
              <FiEye /> {busy === `${item.type}-preview` ? 'Opening...' : 'Preview sample'}
            </button>
            {(item.template || item.kind === 'form') && (
              <button
                type="button"
                onClick={() => downloadFile(`/certificate-templates/${item.type}/file`, {}, item.template?.fileName || `${item.type}-template.pdf`).catch(() => toast.error('Download failed'))}
                className="btn-secondary !py-1.5 text-sm"
              >
                <FiDownload /> Download current template
              </button>
            )}
            {item.template && (
              <button type="button" onClick={() => setResetting(item)} disabled={Boolean(busy)} className="btn-ghost !py-1.5 text-sm text-red-600">
                <FiRotateCcw /> Use built-in
              </button>
            )}
          </div>

          {item.template && item.kind === 'letterhead' && <LayoutFields key={item.template.updatedAt} item={item} onSaved={replace} />}
        </div>
      ))}

      <ConfirmDialog
        isOpen={Boolean(resetting)}
        onClose={() => setResetting(null)}
        onConfirm={reset}
        loading={busy === `${resetting?.type}-reset`}
        title="Use built-in template"
        message={`Remove the uploaded template for ${resetting?.label}? New certificates will use the built-in layout again.`}
        confirmLabel="Remove template"
        danger
      />
    </div>
  );
};

export default CertificateTemplates;
