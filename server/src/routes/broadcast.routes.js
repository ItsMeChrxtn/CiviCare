const express = require('express');
const broadcastController = require('../controllers/broadcast.controller');
const { protect } = require('../middleware/auth');
const { restrictTo, requirePermission } = require('../middleware/role');
const { ROLES, PERMISSIONS } = require('../config/constants');

const router = express.Router();

router.use(protect, restrictTo(ROLES.ADMIN, ROLES.OFFICIAL), requirePermission(PERMISSIONS.BROADCAST_SMS));
router.post('/', broadcastController.sendBroadcast);
router.get('/sms-usage', broadcastController.getSmsUsage);

module.exports = router;
