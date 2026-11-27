const mongoose = require('mongoose');
const { DOCUMENT_STATUS } = require('../config/constants');

const documentSchema = new mongoose.Schema(
  {
    referenceCode: { type: String, required: true, unique: true }, // e.g. DOC-2026-000321
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

    // Built-in DOCUMENT_TYPE values or a document type the barangay added in Settings (panel revision).
    type: { type: String, required: true, match: /^[a-z0-9_]+$/ },
    purpose: { type: String, required: true, trim: true },

    // Extra fields depending on document type (business name, income bracket, etc.)
    details: { type: mongoose.Schema.Types.Mixed, default: {} },

    // Photo of the resident's Barangay ID or any valid ID showing a Magdiwang address (panel revision)
    validId: {
      url: { type: String, default: '' },
      publicId: { type: String, default: '' },
    },

    status: { type: String, enum: Object.values(DOCUMENT_STATUS), default: DOCUMENT_STATUS.PENDING },
    priority: { type: String, enum: ['normal', 'urgent'], default: 'normal' },

    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    rejectionReason: { type: String, trim: true },

    fee: { type: Number, default: 0 },

    // Barangay Certificate: community tax (cedula) and official receipt details entered on approval.
    issuance: {
      cedulaNo: { type: String, trim: true, maxlength: 40 },
      cedulaDateIssued: { type: String, trim: true, maxlength: 40 },
      cedulaIssuedAt: { type: String, trim: true, maxlength: 60 },
      orNo: { type: String, trim: true, maxlength: 40 },
    },

    qrCode: { type: String }, // encodes verification URL / reference code
    // HMAC over the issued document's fields; embedded in the QR so edited/forged copies fail verification.
    verificationHash: { type: String, select: false },
    scanLogs: [
      {
        scannedAt: { type: Date, default: Date.now },
        result: { type: String, enum: ['valid', 'tampered', 'invalid'] },
        ipAddress: String,
        userAgent: String,
      },
    ],
    pdfFile: {
      url: { type: String, default: '' },
      publicId: { type: String, default: '' },
    },

    issuedAt: { type: Date },
    claimedAt: { type: Date },

    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);

documentSchema.index({ status: 1, type: 1 });
documentSchema.index({ requestedBy: 1 });

module.exports = mongoose.model('Document', documentSchema);
