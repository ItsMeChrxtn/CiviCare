const { PDFDocument, StandardFonts, rgb, degrees } = require('pdf-lib');
const catchAsync = require('../utils/catchAsync');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const CertificateTemplate = require('../models/CertificateTemplate');
const { REQUESTABLE_DOCUMENT_TYPES } = require('../config/constants');
const { getCustomDocumentTypes, customCertificateText } = require('../services/documentTypes.service');
const { inspectPdf, renderCertificate, currentTemplateFile } = require('../services/certificateTemplate.service');
const { DOCUMENT_TITLES, DOCUMENT_BODY } = require('../services/pdf.service');
const { writeLog } = require('../services/log.service');

const BUILT_IN_LABELS = { barangay_certificate: 'Barangay Certificate', certificate_of_indigency: 'Certificate of Indigency' };

/** Every document the barangay offers (built-in and added), with its label. */
const documentTypes = async () => [
  ...REQUESTABLE_DOCUMENT_TYPES.map((value) => ({ value, label: BUILT_IN_LABELS[value] || value })),
  ...(await getCustomDocumentTypes()).map(({ value, label, body }) => ({ value, label, body, custom: true })),
];

const findType = async (type) => {
  const found = (await documentTypes()).find((d) => d.value === type);
  if (!found) throw ApiError.notFound('Unknown document type.');
  return found;
};

const clampLayout = ({ top, left, right } = {}, fallback = {}) => {
  const num = (v, d, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : d;
  };
  return { top: num(top, fallback.top ?? 30, 5, 80), left: num(left, fallback.left ?? 12, 3, 40), right: num(right, fallback.right ?? 12, 3, 40) };
};

const summary = (doc, template) => ({
  type: doc.value,
  label: doc.label,
  custom: Boolean(doc.custom),
  // The Barangay Certificate is a fill-in form; the others print their text onto a letterhead.
  kind: doc.value === 'barangay_certificate' ? 'form' : 'letterhead',
  template: template
    ? { fileName: template.fileName, size: template.size, updatedAt: template.updatedAt, pageWidth: template.pageWidth, pageHeight: template.pageHeight, layout: template.layout }
    : null,
});

// @route GET /api/certificate-templates
const listTemplates = catchAsync(async (_req, res) => {
  const [types, templates] = await Promise.all([documentTypes(), CertificateTemplate.find().lean()]);
  res.status(200).json(new ApiResponse(200, types.map((d) => summary(d, templates.find((t) => t.type === d.value)))));
});

// @route POST /api/certificate-templates/:type (multipart "template")
const uploadTemplate = catchAsync(async (req, res) => {
  const doc = await findType(req.params.type);
  const size = await inspectPdf(req.file?.buffer);
  const existing = await CertificateTemplate.findOne({ type: doc.value }).lean();
  const template = await CertificateTemplate.findOneAndUpdate(
    { type: doc.value },
    {
      type: doc.value,
      fileName: String(req.file.originalname || `${doc.value}.pdf`).slice(0, 120),
      data: req.file.buffer,
      size: req.file.size,
      ...size,
      layout: clampLayout(req.body, existing?.layout),
      uploadedBy: req.user._id,
    },
    { upsert: true, new: true }
  ).lean();
  await writeLog({ req, action: 'TEMPLATE_UPLOAD', module: 'settings', description: `Uploaded certificate template for ${doc.label}` });
  res.status(200).json(new ApiResponse(200, summary(doc, template), `Template for ${doc.label} uploaded`));
});

// @route PATCH /api/certificate-templates/:type/layout
const updateLayout = catchAsync(async (req, res) => {
  const doc = await findType(req.params.type);
  const template = await CertificateTemplate.findOneAndUpdate({ type: doc.value }, { layout: clampLayout(req.body) }, { new: true }).lean();
  if (!template) throw ApiError.notFound('Upload a template first.');
  res.status(200).json(new ApiResponse(200, summary(doc, template), 'Text position saved'));
});

// @route DELETE /api/certificate-templates/:type (go back to the built-in layout)
const removeTemplate = catchAsync(async (req, res) => {
  const doc = await findType(req.params.type);
  await CertificateTemplate.deleteOne({ type: doc.value });
  await writeLog({ req, action: 'TEMPLATE_REMOVE', module: 'settings', description: `Removed certificate template for ${doc.label}` });
  res.status(200).json(new ApiResponse(200, summary(doc, null), `${doc.label} now uses the built-in layout`));
});

const sendPdf = (res, buffer, fileName, inline) => {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${fileName.replace(/[^\w.-]/g, '_')}"`);
  res.status(200).send(Buffer.from(buffer));
};

// @route GET /api/certificate-templates/:type/file (download the template in use)
const downloadTemplate = catchAsync(async (req, res) => {
  const doc = await findType(req.params.type);
  const file = await currentTemplateFile(doc.value);
  if (!file) throw ApiError.notFound(`${doc.label} uses the standard layout and has no template file yet.`);
  sendPdf(res, file.data, file.fileName);
});

// @route GET /api/certificate-templates/:type/preview (sample certificate to check the alignment)
const previewTemplate = catchAsync(async (req, res) => {
  const doc = await findType(req.params.type);
  const issuedAt = new Date();
  const name = 'JUAN DELA CRUZ';
  const purpose = 'Local Employment';
  const verifyUrl = `${process.env.CLIENT_URL || 'https://civi-care.vercel.app'}/verify-document/SAMPLE`;
  const title = doc.custom ? doc.label.toUpperCase() : DOCUMENT_TITLES[doc.value] || 'CERTIFICATION';
  const bodyText = doc.custom ? customCertificateText(doc, { name, purpose }) : (DOCUMENT_BODY[doc.value] || DOCUMENT_BODY.barangay_certificate)(name, purpose);

  const buffer = await renderCertificate(doc.value, {
    certificate: {
      controlNo: '0001',
      name,
      address: 'Blk 1 Lot 2, Purok 1, Magdiwang, Noveleta, Cavite',
      birthdate: 'January 15, 1990',
      age: 36,
      placeOfBirth: 'Noveleta, Cavite',
      purposeKey: 'local_employment',
      purposeText: purpose,
      issuedAt,
      issuance: { cedulaNo: '12345678', cedulaDateIssued: 'January 5, 2026', cedulaIssuedAt: 'Noveleta, Cavite', orNo: '0001234' },
      verifyUrl,
      referenceCode: 'DOC-SAMPLE',
    },
    title,
    bodyText,
    issuedDate: issuedAt.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' }),
    verifyUrl,
    referenceCode: 'DOC-SAMPLE',
    generic: { type: doc.value, title: doc.custom ? title : undefined, bodyText: doc.custom ? bodyText : undefined, referenceCode: 'DOC-SAMPLE', residentName: name, purpose, issuedDate: issuedAt.toDateString(), verifyUrl, barangayName: 'Barangay Magdiwang' },
  });

  // Marked so a preview can't pass as an issued document.
  const pdf = await PDFDocument.load(buffer);
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  pdf.getPages().forEach((page) => {
    const { width, height } = page.getSize();
    page.drawText('SAMPLE ONLY', { x: width * 0.2, y: height * 0.35, size: 64, font, color: rgb(0.85, 0.1, 0.1), opacity: 0.18, rotate: degrees(35) });
  });
  sendPdf(res, await pdf.save(), `${doc.value}-preview.pdf`, true);
});

module.exports = { listTemplates, uploadTemplate, updateLayout, removeTemplate, downloadTemplate, previewTemplate };
