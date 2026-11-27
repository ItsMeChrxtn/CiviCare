import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { FiPlus, FiTrash2, FiKey, FiEdit2, FiLock, FiShield } from 'react-icons/fi';
import api from '../../utils/api';
import { useAuth } from '../../contexts/AuthContext';
import Modal from '../../components/common/Modal';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import EmptyState from '../../components/common/EmptyState';
import { CardSkeleton } from '../../components/common/Skeleton';

const ROLE_ORDER = ['admin', 'official', 'resident'];
const EMPTY_FORM = { name: '', description: '', permissions: [] };

/**
 * Roles & Permissions. Panel revision: the super admin can change the permissions of every role,
 * the built-in Admin, Official and Resident roles included. The super admin account itself always
 * keeps full access and can't be edited.
 */
const Roles = () => {
  const { user, refreshMe } = useAuth();
  const isSuperAdmin = Boolean(user?.isSuperAdmin);
  const [roles, setRoles] = useState(null);
  const [permissions, setPermissions] = useState([]);
  const [editing, setEditing] = useState(null); // role being edited, or 'new'
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);

  const load = () => {
    api.get('/roles?limit=100').then(({ data }) =>
      setRoles(
        [...data.data].sort((a, b) => {
          const rank = (r) => (ROLE_ORDER.includes(r.name) ? ROLE_ORDER.indexOf(r.name) : ROLE_ORDER.length);
          return rank(a) - rank(b) || a.name.localeCompare(b.name);
        })
      )
    );
    api.get('/roles/permissions?limit=100').then(({ data }) => setPermissions(data.data));
  };

  useEffect(() => {
    load();
  }, []);

  const openNew = () => {
    setForm(EMPTY_FORM);
    setEditing('new');
  };
  const openEdit = (role) => {
    setForm({ name: role.name, description: role.description || '', permissions: (role.permissions || []).map((p) => p._id) });
    setEditing(role);
  };
  const toggle = (id) => setForm((f) => ({ ...f, permissions: f.permissions.includes(id) ? f.permissions.filter((p) => p !== id) : [...f.permissions, id] }));
  const setAll = (on) => setForm((f) => ({ ...f, permissions: on ? permissions.map((p) => p._id) : [] }));

  const save = async (e) => {
    e.preventDefault();
    if (editing === 'new' && form.name.trim().length < 2) return toast.error('Role name is required');
    setSaving(true);
    try {
      if (editing === 'new') {
        await api.post('/roles', form);
        toast.success('Role created');
      } else {
        await api.patch(`/roles/${editing._id}`, { permissions: form.permissions, description: form.description, name: editing.isSystemRole ? undefined : form.name });
        toast.success(`Permissions of ${editing.name} updated`);
      }
      setEditing(null);
      load();
      refreshMe?.().catch(() => {});
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save role');
    } finally {
      setSaving(false);
    }
  };

  const deleteRole = async () => {
    setSaving(true);
    try {
      await api.delete(`/roles/${deleting._id}`);
      toast.success('Role deleted');
      setDeleting(null);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete role');
    } finally {
      setSaving(false);
    }
  };

  const isNew = editing === 'new';

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="page-header mb-0">
          <h1 className="page-title">Roles & Permissions</h1>
          <p className="page-subtitle">
            {isSuperAdmin ? 'Choose what each role can do. The super admin always has full access.' : 'Only the super admin can change role permissions.'}
          </p>
        </div>
        {isSuperAdmin && (
          <button onClick={openNew} className="btn-primary shrink-0">
            <FiPlus /> New Custom Role
          </button>
        )}
      </div>

      {roles === null ? (
        <CardSkeleton />
      ) : !roles.length ? (
        <EmptyState title="No roles found" />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="card animate-fadeIn border border-amber-200 p-5 dark:border-amber-500/20">
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                <FiShield className="h-4 w-4" />
              </div>
              <span className="font-display font-bold">Super Admin</span>
              <FiLock className="ml-auto text-gray-400" aria-label="Cannot be edited" />
            </div>
            <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">Has every permission. This role can't be edited.</p>
            <span className="badge mt-3 bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">All permissions</span>
          </div>

          {roles.map((r) => (
            <div key={r._id} className="card card-hover animate-fadeIn p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-100 text-primary-600 dark:bg-primary-500/10 dark:text-primary-400">
                    <FiKey className="h-4 w-4" />
                  </div>
                  <span className="font-display font-bold capitalize">{r.name}</span>
                </div>
                {isSuperAdmin && (
                  <div className="flex shrink-0 gap-1">
                    <button onClick={() => openEdit(r)} className="rounded-lg p-1.5 text-primary-600 transition hover:bg-primary-50 dark:hover:bg-primary-500/10" aria-label={`Edit permissions of ${r.name}`} title="Edit permissions">
                      <FiEdit2 />
                    </button>
                    {!r.isSystemRole && (
                      <button onClick={() => setDeleting(r)} className="rounded-lg p-1.5 text-red-500 transition hover:bg-red-50 dark:hover:bg-red-500/10" aria-label={`Delete ${r.name}`} title="Delete role">
                        <FiTrash2 />
                      </button>
                    )}
                  </div>
                )}
              </div>
              <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">{r.description}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {r.permissions?.slice(0, 5).map((p) => (
                  <span key={p._id} className="badge bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                    {p.label}
                  </span>
                ))}
                {r.permissions?.length > 5 && <span className="badge bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300">+{r.permissions.length - 5} more</span>}
                {!r.permissions?.length && <span className="text-xs text-gray-400">No specific permissions</span>}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={Boolean(editing)} onClose={() => setEditing(null)} title={isNew ? 'Create Custom Role' : `Edit Permissions — ${editing?.name || ''}`} size="lg">
        <form onSubmit={save} className="space-y-4">
          {(isNew || !editing?.isSystemRole) && (
            <div>
              <label htmlFor="role-name" className="mb-1 block text-sm font-medium">
                Role Name
              </label>
              <input id="role-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="input-field" />
            </div>
          )}
          <div>
            <label htmlFor="role-desc" className="mb-1 block text-sm font-medium">
              Description
            </label>
            <input id="role-desc" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} className="input-field" />
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-sm font-medium">
                Permissions ({form.permissions.length}/{permissions.length})
              </span>
              <span className="flex gap-3 text-xs font-semibold">
                <button type="button" onClick={() => setAll(true)} className="text-primary-600 hover:underline">
                  Select all
                </button>
                <button type="button" onClick={() => setAll(false)} className="text-gray-500 hover:underline">
                  Clear
                </button>
              </span>
            </div>
            <div className="grid max-h-72 grid-cols-1 gap-1 overflow-y-auto rounded-xl border border-gray-100 bg-gray-50/50 p-3 sm:grid-cols-2 dark:border-gray-800 dark:bg-gray-900/30">
              {permissions.map((p) => (
                <label key={p._id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition hover:bg-white dark:hover:bg-gray-800">
                  <input type="checkbox" checked={form.permissions.includes(p._id)} onChange={() => toggle(p._id)} className="accent-primary-600" />
                  {p.label}
                </label>
              ))}
            </div>
            {!isNew && editing?.isSystemRole && (
              <p className="mt-2 text-xs text-gray-400">Changes apply to every {editing.name} account the next time their page loads. Removing a permission hides that page and blocks its actions.</p>
            )}
          </div>
          <button type="submit" disabled={saving} className="btn-primary w-full">
            {saving ? 'Saving...' : isNew ? 'Create Role' : 'Save Permissions'}
          </button>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={deleteRole}
        loading={saving}
        title="Delete role"
        message={`Delete the "${deleting?.name}" role?`}
        confirmLabel="Delete"
        danger
      />
    </div>
  );
};

export default Roles;
