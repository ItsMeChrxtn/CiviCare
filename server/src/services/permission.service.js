const Permission = require('../models/Permission');
const Role = require('../models/Role');
const { PERMISSIONS, ROLES } = require('../config/constants');

/**
 * Panel revision: the super admin decides what each role (resident, official, admin and custom roles)
 * may do. The super admin itself always has every permission and can't be restricted.
 */
const ALL_PERMISSIONS = Object.values(PERMISSIONS);
// Display names that differ from the key (the chatbot became an FAQ page; the key stays for older roles).
const LABEL_OVERRIDES = {
  [PERMISSIONS.MANAGE_CHATBOT]: 'Manage FAQ',
  [PERMISSIONS.BROADCAST_SMS]: 'Broadcast SMS',
};
const labelFor = (key) =>
  LABEL_OVERRIDES[key] ||
  key
    .split('_')
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');

/**
 * Keys this user may use, or null when their role has no permission list yet (older databases),
 * in which case the built-in role rules alone apply.
 */
const permissionsFor = async (user) => {
  if (!user) return [];
  if (user.isSuperAdmin) return ALL_PERMISSIONS;
  const role = await Role.findOne({ name: user.role }).populate('permissions', 'key').lean();
  if (!role) return null;
  return (role.permissions || []).map((p) => p.key);
};

const hasPermission = async (user, key) => {
  const keys = await permissionsFor(user);
  return keys === null || keys.includes(key);
};

/** User as sent to the browser, with the permission keys the sidebar uses to hide pages. */
const withPermissions = async (user) => ({ ...user.toJSON(), permissions: await permissionsFor(user) });

/**
 * Startup: makes sure every permission exists and the built-in roles have a permission list.
 * A permission added in a later version is given to the official and admin roles once, so nobody loses access.
 */
const ensurePermissions = async () => {
  const existing = new Set((await Permission.find().select('key').lean()).map((p) => p.key));
  const missing = ALL_PERMISSIONS.filter((key) => !existing.has(key));
  if (missing.length) {
    await Permission.insertMany(missing.map((key) => ({ key, label: labelFor(key), group: key.split('_')[0] })), { ordered: false }).catch(() => {});
  }
  // Permissions created before a rename keep their old label in the database; bring them up to date.
  await Promise.all(Object.entries(LABEL_OVERRIDES).map(([key, label]) => Permission.updateOne({ key }, { label })));
  const docs = await Permission.find().select('_id key').lean();
  const idsOf = (keys) => docs.filter((p) => keys.includes(p.key)).map((p) => p._id);

  const defaults = {
    [ROLES.RESIDENT]: { description: 'Default resident account', keys: [] },
    [ROLES.OFFICIAL]: { description: 'Barangay official / staff account', keys: ALL_PERMISSIONS.filter((k) => k !== PERMISSIONS.MANAGE_SETTINGS) },
    [ROLES.ADMIN]: { description: 'System administrator - full access', keys: ALL_PERMISSIONS },
  };
  for (const [name, { description, keys }] of Object.entries(defaults)) {
    // eslint-disable-next-line no-await-in-loop
    const role = await Role.findOne({ name });
    if (!role) {
      // eslint-disable-next-line no-await-in-loop
      await Role.create({ name, description, isSystemRole: true, permissions: idsOf(keys) });
    } else if (missing.length && name !== ROLES.RESIDENT) {
      // eslint-disable-next-line no-await-in-loop
      await Role.updateOne({ _id: role._id }, { $addToSet: { permissions: { $each: idsOf(missing.filter((k) => keys.includes(k))) } } });
    }
  }
};

module.exports = { ALL_PERMISSIONS, permissionsFor, hasPermission, withPermissions, ensurePermissions };
