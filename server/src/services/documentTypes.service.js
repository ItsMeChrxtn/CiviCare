const Setting = require('../models/Setting');
const ApiError = require('../utils/ApiError');
const { DOCUMENT_TYPE, REQUESTABLE_DOCUMENT_TYPES } = require('../config/constants');

/**
 * Panel revision: besides the Barangay Certificate and Certificate of Indigency, the barangay can add its own
 * document types in System Settings > Categories. They are stored under the "documentTypes" setting as
 * [{ value, label, body, active }] and printed on a standard certificate layout when approved.
 */
const SETTING_KEY = 'documentTypes';
const MAX_TYPES = 30;
const DEFAULT_BODY =
  'This is to certify that {name} is a bonafide resident of this Barangay. ' +
  'This {document} is being issued upon the request of the above-named person for {purpose}.';

const slugify = (text) =>
  String(text)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50);

const getCustomDocumentTypes = async () => {
  const setting = await Setting.findOne({ key: SETTING_KEY }).lean();
  return Array.isArray(setting?.value) ? setting.value : [];
};

/** Document types a resident can request right now. */
const getRequestableTypes = async () => [
  ...REQUESTABLE_DOCUMENT_TYPES,
  ...(await getCustomDocumentTypes()).filter((d) => d.active !== false).map((d) => d.value),
];

/** Checks and cleans the list the admin saves; keys of saved types never change so older requests keep their label. */
const sanitizeDocumentTypes = (list) => {
  if (!Array.isArray(list)) throw ApiError.badRequest('Invalid document list.');
  if (list.length > MAX_TYPES) throw ApiError.badRequest(`You can add up to ${MAX_TYPES} document types.`);
  const reserved = new Set(Object.values(DOCUMENT_TYPE));
  const seen = new Set();
  return list.map((item) => {
    const label = String(item?.label || '').trim().replace(/\s+/g, ' ');
    if (label.length < 3 || label.length > 60) throw ApiError.badRequest('Each document name must be 3 to 60 characters.');
    const value = /^[a-z0-9_]{2,50}$/.test(item.value || '') ? item.value : slugify(label);
    if (!value) throw ApiError.badRequest(`"${label}" needs at least one letter or number.`);
    if (reserved.has(value)) throw ApiError.badRequest(`"${label}" is already a built-in document.`);
    if (seen.has(value)) throw ApiError.badRequest(`"${label}" is listed more than once.`);
    seen.add(value);
    const body = String(item.body || '').trim().slice(0, 1200);
    return { value, label, body, active: item.active !== false };
  });
};

/** Certificate text for a custom document, with {name}, {purpose} and {document} filled in. */
const customCertificateText = (type, { name, purpose }) =>
  (type.body || DEFAULT_BODY).replace(/\{name\}/g, name).replace(/\{purpose\}/g, purpose).replace(/\{document\}/g, type.label);

module.exports = { SETTING_KEY, DEFAULT_BODY, getCustomDocumentTypes, getRequestableTypes, sanitizeDocumentTypes, customCertificateText };
