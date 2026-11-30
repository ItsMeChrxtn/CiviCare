const express = require('express');
const multer = require('multer');
const controller = require('../controllers/certificateTemplate.controller');
const { protect } = require('../middleware/auth');
const { restrictTo, requirePermission } = require('../middleware/role');
const { ROLES, PERMISSIONS } = require('../config/constants');
const ApiError = require('../utils/ApiError');
const { MAX_SIZE } = require('../services/certificateTemplate.service');

const router = express.Router();

// Certificate templates are PDFs, kept in memory and checked before saving.
const uploadPdf = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_SIZE },
  fileFilter: (_req, file, cb) =>
    file.mimetype === 'application/pdf' || /\.pdf$/i.test(file.originalname || '') ? cb(null, true) : cb(ApiError.badRequest('Only PDF files can be used as a certificate template.')),
});

router.use(protect, restrictTo(ROLES.ADMIN), requirePermission(PERMISSIONS.MANAGE_SETTINGS));

router.get('/', controller.listTemplates);
router.post('/:type', uploadPdf.single('template'), controller.uploadTemplate);
router.patch('/:type/layout', controller.updateLayout);
router.delete('/:type', controller.removeTemplate);
router.get('/:type/file', controller.downloadTemplate);
router.get('/:type/preview', controller.previewTemplate);

module.exports = router;
