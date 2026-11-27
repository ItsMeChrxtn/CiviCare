const express = require('express');
const logController = require('../controllers/log.controller');
const { protect } = require('../middleware/auth');
const { restrictTo, requireSuperAdmin, requirePermission } = require('../middleware/role');
const { ROLES, PERMISSIONS } = require('../config/constants');

const router = express.Router();

router.use(protect);

router.get('/', restrictTo(ROLES.ADMIN), requirePermission(PERMISSIONS.VIEW_AUDIT_LOGS), logController.getAllLogs);
// Panel revision: only the super admin can open the archive of soft-deleted records.
router.get('/archives', requireSuperAdmin, logController.getAllArchives);

module.exports = router;
