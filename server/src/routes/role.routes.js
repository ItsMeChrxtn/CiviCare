const express = require('express');
const Role = require('../models/Role');
const Permission = require('../models/Permission');
const factory = require('../controllers/handlerFactory');
const roleController = require('../controllers/role.controller');
const { protect } = require('../middleware/auth');
const { restrictTo, requirePermission, requireSuperAdmin } = require('../middleware/role');
const { ROLES, PERMISSIONS } = require('../config/constants');

const router = express.Router();

router.use(protect, restrictTo(ROLES.ADMIN), requirePermission(PERMISSIONS.MANAGE_ROLES));

// Permissions (mostly seeded, read + label edits only)
router.get('/permissions', factory.getAll(Permission, { searchFields: ['key', 'label'] }));
router.post('/permissions', requireSuperAdmin, factory.createOne(Permission));
router.patch('/permissions/:id', requireSuperAdmin, factory.updateOne(Permission));
router.delete('/permissions/:id', requireSuperAdmin, factory.deleteOne(Permission));

// Custom roles
router.get('/', factory.getAll(Role, { searchFields: ['name'], populate: 'permissions' }));
router.get('/:id', factory.getOne(Role, { populate: 'permissions' }));
router.post('/', requireSuperAdmin, roleController.createRole);
// Panel revision: only the super admin changes what a role may do (built-in roles included).
router.patch('/:id', requireSuperAdmin, roleController.updateRolePermissions);
router.delete('/:id', requireSuperAdmin, roleController.deleteRole);

module.exports = router;
