import { useState } from 'react';
import toast from 'react-hot-toast';
import { FiPlus, FiTrash2, FiSave } from 'react-icons/fi';
import api from '../../utils/api';
import { SERVICE_DOCUMENTS } from '../../utils/constants';
import { invalidateSetting } from '../../hooks/useSetting';

const DEFAULT_BODY =
  'This is to certify that {name} is a bonafide resident of this Barangay. ' +
  'This {document} is being issued upon the request of the above-named person for {purpose}.';

/**
 * Panel revision: the barangay adds its own document types (e.g. "Barangay ID", "First Time Job Seeker").
 * Each one can be requested by residents and is printed with its own title and wording when approved.
 */
const DocumentTypesEditor = ({ initial, onSaved }) => {
  const [items, setItems] = useState(() => (initial || []).map((d) => ({ ...d, key: d.value })));
  const [saving, setSaving] = useState(false);

  const update = (index, changes) => setItems((list) => list.map((d, i) => (i === index ? { ...d, ...changes } : d)));
  const add = () => setItems((list) => [...list, { key: `new-${Date.now()}`, label: '', body: '', active: true }]);
  const remove = (index) => setItems((list) => list.filter((_, i) => i !== index));

  const save = async () => {
    if (items.some((d) => d.label.trim().length < 3)) return toast.error('Each document needs a name (at least 3 characters).');
    setSaving(true);
    try {
      const payload = items.map(({ value, label, body, active }) => ({ value, label: label.trim(), body: body?.trim(), active }));
      const { data } = await api.put('/settings/documentTypes', { items: payload });
      setItems(data.data.map((d) => ({ ...d, key: d.value })));
      invalidateSetting('documentTypes');
      toast.success('Document types saved');
      onSaved?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save document types');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card animate-fadeIn max-w-3xl space-y-5 p-6">
      <div>
        <p className="text-sm font-semibold">Documents residents can request</p>
        <p className="text-sm text-gray-500 dark:text-gray-400">All documents are issued free of charge.</p>
      </div>

      <div className="divide-y divide-gray-100 rounded-xl border border-gray-100 dark:divide-gray-800 dark:border-gray-800">
        {SERVICE_DOCUMENTS.map((d) => (
          <div key={d.value} className="flex items-center justify-between gap-3 px-4 py-2.5">
            <span className="text-sm">{d.label}</span>
            <span className="badge bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400">Built-in</span>
          </div>
        ))}
      </div>

      <div className="space-y-3">
        <p className="text-sm font-semibold">Added by the barangay</p>
        {!items.length && <p className="text-sm text-gray-400">No added documents yet. Click “Add Document Type” to offer another document.</p>}
        {items.map((d, i) => (
          <div key={d.key} className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-gray-700">
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[12rem] flex-1">
                <label htmlFor={`doc-name-${d.key}`} className="mb-1 block text-sm font-medium">
                  Document name
                </label>
                <input
                  id={`doc-name-${d.key}`}
                  value={d.label}
                  maxLength={60}
                  onChange={(e) => update(i, { label: e.target.value })}
                  placeholder="e.g. First Time Job Seeker Certificate"
                  className="input-field"
                />
              </div>
              <label className="flex items-center gap-2 pb-2.5 text-sm">
                <input type="checkbox" checked={d.active !== false} onChange={(e) => update(i, { active: e.target.checked })} className="accent-primary-600" />
                Offered to residents
              </label>
              <button type="button" onClick={() => remove(i)} className="mb-1 rounded-lg p-2 text-red-500 transition hover:bg-red-50 dark:hover:bg-red-500/10" aria-label={`Remove ${d.label || 'document'}`}>
                <FiTrash2 />
              </button>
            </div>
            <div>
              <label htmlFor={`doc-body-${d.key}`} className="mb-1 block text-sm font-medium">
                Certificate wording <span className="font-normal text-gray-400">(optional)</span>
              </label>
              <textarea
                id={`doc-body-${d.key}`}
                rows={3}
                maxLength={1200}
                value={d.body || ''}
                onChange={(e) => update(i, { body: e.target.value })}
                placeholder={DEFAULT_BODY}
                className="input-field"
              />
              <p className="mt-1 text-xs text-gray-400">
                {'{name}'}, {'{purpose}'} and {'{document}'} are replaced with the resident's name, the purpose and the document name. Left blank, the standard wording above is used.
              </p>
            </div>
          </div>
        ))}
        <p className="text-xs text-gray-400">Removing a document only stops new requests; requests already made keep their records.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={add} className="btn-secondary">
          <FiPlus /> Add Document Type
        </button>
        <button type="button" onClick={save} disabled={saving} className="btn-primary">
          <FiSave /> {saving ? 'Saving...' : 'Save Document Types'}
        </button>
      </div>
    </div>
  );
};

export default DocumentTypesEditor;
