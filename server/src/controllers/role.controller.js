const catchAsync = require('../utils/catchAsync');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const Role = require('../models/Role');
const Permission = require('../models/Permission');
const { writeLog } = require('../services/log.service');

/** Keeps only permission ids that really exist. */
const validPermissionIds = async (ids) => {
  if (!Array.isArray(ids)) throw ApiError.badRequest('Please choose the permissions for this role.');
  const found = await Permission.find({ _id: { $in: ids.filter((id) => /^[a-f0-9]{24}$/i.test(String(id))) } }).select('_id');
  return found.map((p) => p._id);
};

// @route POST /api/roles (super admin - custom role)
const createRole = catchAsync(async (req, res) => {
  const name = String(req.body.name || '').trim();
  if (name.length < 2) throw ApiError.badRequest('Role name is required.');
  if (await Role.exists({ name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') })) throw ApiError.conflict('A role with this name already exists.');
  const role = await Role.create({ name, description: req.body.description?.trim(), permissions: await validPermissionIds(req.body.permissions || []) });
  await writeLog({ req, action: 'ROLE_CREATE', module: 'roles', description: `Created role "${role.name}"` });
  res.status(201).json(new ApiResponse(201, await role.populate('permissions'), 'Role created'));
});

// @route PATCH /api/roles/:id (super admin - edit what a role may do, built-in roles included)
const updateRolePermissions = catchAsync(async (req, res) => {
  const role = await Role.findById(req.params.id);
  if (!role) throw ApiError.notFound('Role not found');

  role.permissions = await validPermissionIds(req.body.permissions);
  // Built-in roles keep their name because accounts are linked to it.
  if (!role.isSystemRole && req.body.name?.trim()) role.name = req.body.name.trim();
  if (req.body.description !== undefined) role.description = String(req.body.description).trim();
  await role.save();

  await writeLog({ req, action: 'ROLE_PERMISSIONS_UPDATE', module: 'roles', description: `Updated permissions of "${role.name}" (${role.permissions.length})` });
  res.status(200).json(new ApiResponse(200, await role.populate('permissions'), 'Role permissions updated'));
});

// @route DELETE /api/roles/:id (super admin - custom roles only)
const deleteRole = catchAsync(async (req, res) => {
  const role = await Role.findById(req.params.id);
  if (!role) throw ApiError.notFound('Role not found');
  if (role.isSystemRole) throw ApiError.badRequest('Built-in roles cannot be deleted.');
  await role.deleteOne();
  await writeLog({ req, action: 'ROLE_DELETE', module: 'roles', description: `Deleted role "${role.name}"` });
  res.status(200).json(new ApiResponse(200, null, 'Role deleted'));
});

module.exports = { createRole, updateRolePermissions, deleteRole };
