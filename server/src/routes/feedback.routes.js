const express = require('express');
const feedbackController = require('../controllers/feedback.controller');
const { protect } = require('../middleware/auth');
const { restrictTo, requireSuperAdmin, requirePermission } = require('../middleware/role');
const { ROLES, PERMISSIONS } = require('../config/constants');

const router = express.Router();

router.use(protect);

router.post('/', restrictTo(ROLES.RESIDENT), feedbackController.createFeedback);
router.get('/', feedbackController.getAllFeedback);
router.get('/community', feedbackController.getCommunityFeedback);
router.patch('/:id/respond', restrictTo(ROLES.ADMIN, ROLES.OFFICIAL), requirePermission(PERMISSIONS.MANAGE_FEEDBACK), feedbackController.respondToFeedback);
router.patch('/:id/archive', restrictTo(ROLES.ADMIN, ROLES.OFFICIAL), requirePermission(PERMISSIONS.MANAGE_FEEDBACK), feedbackController.archiveFeedback);
router.patch('/:id/restore', requireSuperAdmin, feedbackController.restoreFeedback);

module.exports = router;
