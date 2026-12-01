const ApiError = require('./ApiError');

// Panel revision: residents must be at least 13. Those under 18 prove residency with a
// school ID or a parent's/guardian's ID, since most of them have no government ID yet.
const MIN_AGE = 13;
const ADULT_AGE = 18;
const MINOR_PROOF_KINDS = ['school_id', 'parent_id'];

/** "0917 123 4567", "+63917-123-4567" and "639171234567" all become "09171234567". */
const normalizePhone = (value) => {
  if (value === undefined || value === null) return value;
  const digits = String(value).replace(/\D/g, '');
  if (/^639\d{9}$/.test(digits)) return `0${digits.slice(2)}`;
  if (/^9\d{9}$/.test(digits)) return `0${digits}`;
  return digits || String(value).trim();
};

/** The ways an older record may have stored the same mobile number. */
const phoneVariants = (phone) => {
  const local = normalizePhone(phone);
  if (!/^09\d{9}$/.test(local)) return [local];
  const rest = local.slice(1);
  return [local, `+63${rest}`, `63${rest}`, rest];
};

/** Whole years from a birth date to now (Philippine calendar day). */
const ageFrom = (birthdate, now = new Date()) => {
  const born = new Date(birthdate);
  if (Number.isNaN(born.getTime())) return null;
  const today = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Manila' }));
  let age = today.getFullYear() - born.getUTCFullYear();
  const beforeBirthday =
    today.getMonth() < born.getUTCMonth() || (today.getMonth() === born.getUTCMonth() && today.getDate() < born.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
};

/**
 * One person, one account: no two accounts may share an email or a mobile number.
 * `excludeId` skips the account being edited.
 */
const assertUniqueContact = async ({ email, phone, excludeId }) => {
  const User = require('../models/User');
  const notSelf = excludeId ? { _id: { $ne: excludeId } } : {};
  if (email && (await User.exists({ email: String(email).toLowerCase().trim(), ...notSelf }))) {
    throw ApiError.conflict('An account with this email already exists. Each person may only have one account.');
  }
  if (phone && (await User.exists({ phone: { $in: phoneVariants(phone) }, ...notSelf }))) {
    throw ApiError.conflict('An account with this mobile number already exists. Each person may only have one account.');
  }
};

module.exports = { MIN_AGE, ADULT_AGE, MINOR_PROOF_KINDS, normalizePhone, phoneVariants, ageFrom, assertUniqueContact };
