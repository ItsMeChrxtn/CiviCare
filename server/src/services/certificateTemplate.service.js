const fs = require('fs');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const CertificateTemplate = require('../models/CertificateTemplate');
const ApiError = require('../utils/ApiError');
const { generateQrDataUrl } = require('./qrcode.service');
const { generateBarangayCertificatePdf, TEMPLATE } = require('./certificate.service');
const { generateDocumentPdf } = require('./pdf.service');

/**
 * Panel revision: certificate templates uploaded by the barangay.
 * - Barangay Certificate: the uploaded file replaces the built-in form and must keep its layout,
 *   because the details are written into the same blanks.
 * - Other documents: the uploaded file is the letterhead (logo, header, officials, footer); the title,
 *   wording, date and QR code are written inside the text area set by the admin.
 */
const MAX_SIZE = 5 * 1024 * 1024;
const INK = rgb(0.08, 0.08, 0.2);

const getTemplate = async (type) => {
  const template = await CertificateTemplate.findOne({ type }).select('+data').lean();
  if (!template) return null;
  // Lean reads return the file as a MongoDB Binary; pdf-lib needs plain bytes.
  const raw = template.data;
  return { ...template, data: Buffer.isBuffer(raw) ? raw : Buffer.from(raw.buffer ?? raw) };
};

/** Checks an uploaded file really is a usable PDF and returns its first page size. */
const inspectPdf = async (buffer) => {
  if (!buffer?.length) throw ApiError.badRequest('Please choose a PDF file.');
  if (buffer.length > MAX_SIZE) throw ApiError.badRequest('The template must be 5 MB or smaller.');
  if (buffer.subarray(0, 5).toString() !== '%PDF-') throw ApiError.badRequest('Only PDF files can be used as a certificate template.');
  try {
    const pdf = await PDFDocument.load(buffer);
    const { width, height } = pdf.getPage(0).getSize();
    return { pageWidth: Math.round(width), pageHeight: Math.round(height) };
  } catch {
    throw ApiError.badRequest('This PDF could not be read. It may be password-protected or damaged.');
  }
};

/** Splits text into lines that fit the given width. */
const wrap = (font, text, size, maxWidth) => {
  const lines = [];
  String(text)
    .split(/\n/)
    .forEach((paragraph) => {
      let line = '';
      paragraph.split(/\s+/).filter(Boolean).forEach((word) => {
        const next = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(next, size) > maxWidth && line) {
          lines.push(line);
          line = word;
        } else {
          line = next;
        }
      });
      lines.push(line);
    });
  return lines;
};

/** Writes the certificate onto the first page of the barangay's letterhead. */
const generateOnLetterhead = async ({ templateBytes, layout = {}, title, bodyText, issuedDate, verifyUrl, referenceCode }) => {
  const pdf = await PDFDocument.load(templateBytes);
  const page = pdf.getPage(0);
  const { width, height } = page.getSize();
  const bold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const regular = await pdf.embedFont(StandardFonts.TimesRoman);

  const left = (width * (Number(layout.left) || 12)) / 100;
  const right = width - (width * (Number(layout.right) || 12)) / 100;
  const textWidth = Math.max(120, right - left);
  let y = height - (height * (Number(layout.top) || 30)) / 100;

  const titleSize = 16;
  const titleText = String(title || 'CERTIFICATION');
  const ts = Math.min(titleSize, (textWidth / bold.widthOfTextAtSize(titleText, titleSize)) * titleSize);
  page.drawText(titleText, { x: left + (textWidth - bold.widthOfTextAtSize(titleText, ts)) / 2, y, size: ts, font: bold, color: INK });
  y -= 36;

  page.drawText('TO WHOM IT MAY CONCERN:', { x: left, y, size: 11.5, font: bold, color: INK });
  y -= 24;

  const size = 11.5;
  const lineGap = 17;
  wrap(regular, bodyText, size, textWidth - 28).forEach((line, i) => {
    page.drawText(line, { x: left + (i === 0 ? 28 : 0), y, size, font: regular, color: INK });
    y -= lineGap;
  });
  y -= 10;
  wrap(regular, `Issued this ${issuedDate} at the Barangay Hall.`, size, textWidth - 28).forEach((line, i) => {
    page.drawText(line, { x: left + (i === 0 ? 28 : 0), y, size, font: regular, color: INK });
    y -= lineGap;
  });

  if (verifyUrl) {
    const qrDataUrl = await generateQrDataUrl(verifyUrl);
    const qr = await pdf.embedPng(Buffer.from(qrDataUrl.split(',')[1], 'base64'));
    const qrSize = 64;
    const qrY = Math.max(40, y - qrSize - 20);
    page.drawImage(qr, { x: right - qrSize, y: qrY, width: qrSize, height: qrSize });
    const caption = 'Scan to verify';
    page.drawText(caption, { x: right - qrSize / 2 - regular.widthOfTextAtSize(caption, 7) / 2, y: qrY - 9, size: 7, font: regular });
    if (referenceCode) page.drawText(referenceCode, { x: right - qrSize / 2 - regular.widthOfTextAtSize(referenceCode, 6.5) / 2, y: qrY - 17, size: 6.5, font: regular });
  }

  return Buffer.from(await pdf.save());
};

/**
 * Builds the PDF for one document type, on the uploaded template when there is one.
 * `fields` are the same values used for the built-in layouts.
 */
const renderCertificate = async (type, fields) => {
  const template = await getTemplate(type);
  if (type === 'barangay_certificate') {
    return generateBarangayCertificatePdf({ ...fields.certificate, templateBytes: template?.data });
  }
  if (template) {
    return generateOnLetterhead({
      templateBytes: template.data,
      layout: template.layout,
      title: fields.title,
      bodyText: fields.bodyText,
      issuedDate: fields.issuedDate,
      verifyUrl: fields.verifyUrl,
      referenceCode: fields.referenceCode,
    });
  }
  return generateDocumentPdf(fields.generic);
};

/** The file the barangay would download as a starting point: their upload, or the built-in form. */
const currentTemplateFile = async (type) => {
  const template = await getTemplate(type);
  if (template) return { data: template.data, fileName: template.fileName || `${type}-template.pdf` };
  if (type === 'barangay_certificate') return { data: fs.readFileSync(TEMPLATE), fileName: 'barangay-certificate-template.pdf' };
  return null;
};

module.exports = { MAX_SIZE, getTemplate, inspectPdf, generateOnLetterhead, renderCertificate, currentTemplateFile };
