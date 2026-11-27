const express = require('express');
const eventController = require('../controllers/event.controller');
const { protect, optionalAuth } = require('../middleware/auth');
const { restrictTo, requireSuperAdmin, requirePermission } = require('../middleware/role');
const upload = require('../middleware/upload');
const { ROLES, PERMISSIONS } = require('../config/constants');

const router = express.Router();

router.get('/', optionalAuth, eventController.getAllEvents);
router.get('/:id', optionalAuth, eventController.getEvent);

router.use(protect);

router.post('/:id/join', restrictTo(ROLES.RESIDENT), eventController.joinEvent);
router.delete('/:id/join', restrictTo(ROLES.RESIDENT), eventController.leaveEvent);

router.get('/:id/participants', restrictTo(ROLES.ADMIN, ROLES.OFFICIAL), requirePermission(PERMISSIONS.MANAGE_EVENTS), eventController.getParticipants);
router.post('/:id/checkin', restrictTo(ROLES.ADMIN, ROLES.OFFICIAL), requirePermission(PERMISSIONS.MANAGE_EVENTS), eventController.checkInAttendance);

router.post('/', restrictTo(ROLES.ADMIN, ROLES.OFFICIAL), requirePermission(PERMISSIONS.MANAGE_EVENTS), upload.single('coverImage'), eventController.createEvent);
router.patch('/:id', restrictTo(ROLES.ADMIN, ROLES.OFFICIAL), requirePermission(PERMISSIONS.MANAGE_EVENTS), upload.single('coverImage'), eventController.updateEvent);
router.patch(
  '/:id/gallery',
  restrictTo(ROLES.ADMIN, ROLES.OFFICIAL), requirePermission(PERMISSIONS.MANAGE_EVENTS),
  upload.array('images', 10),
  eventController.addGalleryImages
);
router.patch('/:id/archive', restrictTo(ROLES.ADMIN, ROLES.OFFICIAL), requirePermission(PERMISSIONS.MANAGE_EVENTS), eventController.archiveEvent);
router.patch('/:id/restore', requireSuperAdmin, eventController.restoreEvent);

module.exports = router;
