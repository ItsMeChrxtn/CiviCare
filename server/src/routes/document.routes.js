const express = require('express');
const documentController = require('../controllers/document.controller');
const { protect } = require('../middleware/auth');
const upload = require('../middleware/upload');
const { restrictTo, requireSuperAdmin, requirePermission } = require('../middleware/role');
const { ROLES, PERMISSIONS } = require('../config/constants');

const router = express.Router();

router.get('/verify/:referenceCode', documentController.verifyDocument); // public QR verification

router.use(protect);

router.get('/stats/overview', restrictTo(ROLES.ADMIN, ROLES.OFFICIAL), documentController.getDocumentStats);
router.get('/open', restrictTo(ROLES.RESIDENT), documentController.getOpenRequests);
router.post('/', restrictTo(ROLES.RESIDENT), upload.single('validId'), documentController.createDocumentRequest);
router.get('/', documentController.getAllDocuments);
router.get('/:id', documentController.getDocument);
router.patch('/:id/priority', restrictTo(ROLES.ADMIN, ROLES.OFFICIAL), requirePermission(PERMISSIONS.MANAGE_DOCUMENTS), documentController.setPriority);
router.patch('/:id/process', restrictTo(ROLES.ADMIN, ROLES.OFFICIAL), requirePermission(PERMISSIONS.MANAGE_DOCUMENTS), documentController.markProcessing);
router.patch('/:id/review', restrictTo(ROLES.ADMIN, ROLES.OFFICIAL), requirePermission(PERMISSIONS.MANAGE_DOCUMENTS), documentController.reviewDocument);
router.patch('/:id/claim', restrictTo(ROLES.ADMIN, ROLES.OFFICIAL), requirePermission(PERMISSIONS.MANAGE_DOCUMENTS), documentController.markClaimed);
router.patch('/:id/archive', restrictTo(ROLES.ADMIN, ROLES.OFFICIAL), requirePermission(PERMISSIONS.MANAGE_DOCUMENTS), documentController.archiveDocumentRequest);
router.patch('/:id/restore', requireSuperAdmin, documentController.restoreDocumentRequest);

module.exports = router;
