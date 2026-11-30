const mongoose = require('mongoose');

/**
 * Panel revision: the barangay uploads its own certificate template (PDF) per document type, so a
 * changed form (new officials, logo or year) can be used without changing the system.
 * The file is kept in the database so it is always available when a document is generated.
 */
const certificateTemplateSchema = new mongoose.Schema(
  {
    type: { type: String, required: true, unique: true, trim: true }, // document type, e.g. barangay_certificate
    fileName: { type: String, trim: true },
    data: { type: Buffer, required: true, select: false },
    size: { type: Number },
    pageWidth: { type: Number },
    pageHeight: { type: Number },
    // Where the certificate text goes on a letterhead template (not used by the Barangay Certificate form).
    layout: {
      top: { type: Number, default: 30 }, // % of page height from the top where the title starts
      left: { type: Number, default: 12 }, // % of page width
      right: { type: Number, default: 12 }, // % of page width
    },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('CertificateTemplate', certificateTemplateSchema);
