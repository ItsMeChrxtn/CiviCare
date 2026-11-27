const express = require('express');
const settingsController = require('../controllers/settings.controller');
const { protect, optionalAuth } = require('../middleware/auth');
const { restrictTo, requireSuperAdmin, requirePermission } = require('../middleware/role');
const { ROLES, PERMISSIONS } = require('../config/constants');
const upload = require('../middleware/upload');

const router = express.Router();

// Publicly readable (general info, FAQs, categories power public pages/forms)
router.get('/:key', optionalAuth, settingsController.getSetting);

// Officials keep the Emergency Hub alert levels current without needing full admin settings access.
router.put('/emergency', protect, restrictTo(ROLES.ADMIN, ROLES.OFFICIAL), requirePermission(PERMISSIONS.MANAGE_HAZARDS), settingsController.updateEmergencyStatus);

router.use(protect, restrictTo(ROLES.ADMIN));
router.get('/', settingsController.getAllSettings);
router.post('/upload', upload.single('image'), settingsController.uploadImage);
router.put('/:key', requirePermission(PERMISSIONS.MANAGE_SETTINGS), settingsController.updateSetting);
router.get('/backup/export', settingsController.exportBackup);
// Panel revision: a restore can bring back archived residents and announcements, so it is super admin only.
router.post('/backup/restore', requireSuperAdmin, settingsController.restoreBackup);
router.get('/backup/auto', settingsController.getAutoBackups);
router.post('/backup/auto', settingsController.runBackupNow);
router.get('/backup/auto/:name', settingsController.downloadAutoBackup);

module.exports = router;
