const catchAsync = require('../utils/catchAsync');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const ApiFeatures = require('../utils/ApiFeatures');
const User = require('../models/User');
const { uploadBuffer, deleteAsset } = require('../services/cloudinary.service');
const { archiveDocument, restoreDocument } = require('../services/archive.service');
const { writeLog } = require('../services/log.service');
const { ROLES } = require('../config/constants');
const { sendAccountApprovedEmail, sendAccountRejectedEmail } = require('../services/email.service');
const { normalizePhone, assertUniqueContact } = require('../utils/account');

/**
 * Panel revision: only the super admin can add admins or manage admin accounts. Admins and officials
 * manage resident and official accounts; nobody else can change the super admin's account.
 */
const assertCanManage = async (req, targetId) => {
  if (req.body) delete req.body.isSuperAdmin; // never settable through the API
  const isSuper = Boolean(req.user.isSuperAdmin);
  if (req.body?.role === ROLES.ADMIN && !isSuper) throw ApiError.forbidden('Only the super admin can add or assign admin accounts.');
  if (!targetId) return;
  const target = await User.findById(targetId).select('role isSuperAdmin');
  if (target?.isSuperAdmin && String(target._id) !== String(req.user._id)) {
    throw ApiError.forbidden('The super admin account cannot be changed by other users.');
  }
  if (target?.role === ROLES.ADMIN && !isSuper) throw ApiError.forbidden('Only the super admin can manage admin accounts.');
};

const SELF_UPDATABLE_FIELDS = [
  'firstName',
  'middleName',
  'lastName',
  'suffix',
  'phone',
  'birthdate',
  'gender',
  'civilStatus',
  'occupation',
  'address',
];

const pick = (source, keys) =>
  keys.reduce((acc, key) => {
    if (source[key] !== undefined) acc[key] = source[key];
    return acc;
  }, {});

// ---------- Self-service (any authenticated user) ----------

// @route PATCH /api/users/me
const updateMe = catchAsync(async (req, res) => {
  const updates = pick(req.body, SELF_UPDATABLE_FIELDS);
  if (updates.phone !== undefined) {
    updates.phone = normalizePhone(updates.phone);
    if (req.user.role === ROLES.RESIDENT && !/^09\d{9}$/.test(updates.phone)) {
      throw ApiError.badRequest('Please enter a valid mobile number (e.g. 09171234567).');
    }
    // One person, one account: the number may not belong to another account.
    await assertUniqueContact({ phone: updates.phone, excludeId: req.user._id });
  }
  if (updates.address !== undefined) {
    // Merge into the saved address so a partial edit keeps the barangay, city and province.
    const current = req.user.address?.toObject ? req.user.address.toObject() : req.user.address || {};
    const incoming = updates.address && typeof updates.address === 'object' ? updates.address : {};
    updates.address = { ...current, ...incoming };
  }
  // Panel revision: a resident's profile must keep a home address.
  if (req.user.role === ROLES.RESIDENT) {
    const address = updates.address || req.user.address || {};
    if (!String(address.street || '').trim()) throw ApiError.badRequest('Please enter your home address (house no., blk/lot, street).');
    if (!String(address.city || '').trim()) throw ApiError.badRequest('Please enter your city or municipality.');
  }
  const user = await User.findByIdAndUpdate(req.user._id, updates, {
    new: true,
    runValidators: true,
  });
  res.status(200).json(new ApiResponse(200, user, 'Profile updated successfully'));
});

// @route PATCH /api/users/me/avatar
const uploadAvatar = catchAsync(async (req, res) => {
  if (!req.file) throw ApiError.badRequest('No image file provided.');

  const user = await User.findById(req.user._id);
  if (user.avatar?.publicId) await deleteAsset(user.avatar.publicId);

  const uploaded = await uploadBuffer(req.file.buffer, 'avatars');
  user.avatar = uploaded;
  await user.save({ validateBeforeSave: false });

  res.status(200).json(new ApiResponse(200, user, 'Avatar updated successfully'));
});

// @route PATCH /api/users/me/valid-id
const uploadValidId = catchAsync(async (req, res) => {
  if (!req.file) throw ApiError.badRequest('No image file provided.');

  const user = await User.findById(req.user._id);
  if (user.validIdImage?.publicId) await deleteAsset(user.validIdImage.publicId);

  const uploaded = await uploadBuffer(req.file.buffer, 'valid-ids');
  user.validIdImage = uploaded;
  await user.save({ validateBeforeSave: false });

  res.status(200).json(new ApiResponse(200, user, 'Valid ID uploaded successfully'));
});

// ---------- Admin / Official user management ----------

// @route GET /api/users
const getAllUsers = catchAsync(async (req, res) => {
  const baseFilter = { isArchived: req.query.archived === 'true' };
  const features = new ApiFeatures(User.find(baseFilter), req.query)
    .search(['firstName', 'lastName', 'email', 'phone', 'residentId', 'address.purok'])
    .filter()
    .sort()
    .limitFields()
    .paginate();

  const [users, total] = await Promise.all([
    features.query,
    User.countDocuments(features.query.getFilter()),
  ]);

  res.status(200).json(
    new ApiResponse(200, users, 'Fetched successfully', {
      ...features.pagination,
      total,
      totalPages: Math.ceil(total / features.pagination.limit),
    })
  );
});

// @route GET /api/users/:id
const getUser = catchAsync(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw ApiError.notFound('User not found');
  res.status(200).json(new ApiResponse(200, user));
});

// @route POST /api/users (admin creates official/admin accounts)
const createUser = catchAsync(async (req, res) => {
  const { generateCode } = require('../services/qrcode.service');
  await assertCanManage(req);
  if (req.body.phone !== undefined) req.body.phone = normalizePhone(req.body.phone);
  await assertUniqueContact({ email: req.body.email, phone: req.body.phone });

  const user = await User.create({ ...req.body, qrCode: generateCode(), isVerified: true });

  await writeLog({
    req,
    action: 'USER_CREATE',
    module: 'users',
    description: `Created ${user.role} account: ${user.email}`,
  });

  res.status(201).json(new ApiResponse(201, user, 'User created successfully'));
});

// @route PATCH /api/users/:id (admin edits role, status, etc.)
const updateUser = catchAsync(async (req, res) => {
  const forbidden = ['password', 'email', 'qrCode', 'residentId'];
  forbidden.forEach((field) => delete req.body[field]);
  await assertCanManage(req, req.params.id);
  if (req.body.phone !== undefined) {
    req.body.phone = normalizePhone(req.body.phone);
    await assertUniqueContact({ phone: req.body.phone, excludeId: req.params.id });
  }

  const user = await User.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true,
  });
  if (!user) throw ApiError.notFound('User not found');

  await writeLog({ req, action: 'USER_UPDATE', module: 'users', description: `Updated user: ${user.email}` });

  res.status(200).json(new ApiResponse(200, user, 'User updated successfully'));
});

// @route PATCH /api/users/:id/account (panel revision: admin edits a user's name, email and password)
const updateAccount = catchAsync(async (req, res) => {
  await assertCanManage(req, req.params.id);
  const user = await User.findById(req.params.id);
  if (!user) throw ApiError.notFound('User not found');

  const { firstName, lastName, email, password } = req.body;
  if (firstName !== undefined) user.firstName = firstName.trim();
  if (lastName !== undefined) user.lastName = lastName.trim();
  if (email && email.toLowerCase().trim() !== user.email) {
    const next = email.toLowerCase().trim();
    if (await User.exists({ email: next, _id: { $ne: user._id } })) throw ApiError.conflict('An account with this email already exists.');
    user.email = next;
  }
  // The save hook hashes the password and signs the user out of existing sessions.
  if (password) {
    user.password = password;
    // A new password set by an admin also lifts a temporary lock.
    user.failedLoginAttempts = 0;
    user.lockUntil = undefined;
  }
  await user.save({ validateModifiedOnly: true });

  await writeLog({
    req,
    action: 'USER_UPDATE',
    module: 'users',
    description: `Edited account of ${user.email}${password ? ' (password reset)' : ''}`,
  });

  res.status(200).json(new ApiResponse(200, user, 'Account updated successfully'));
});

// @route PATCH /api/users/:id/toggle-active
const toggleActive = catchAsync(async (req, res) => {
  if (String(req.params.id) === String(req.user._id)) {
    throw ApiError.badRequest('You cannot deactivate your own account.');
  }
  await assertCanManage(req, req.params.id);

  const user = await User.findById(req.params.id);
  if (!user) throw ApiError.notFound('User not found');

  user.isActive = !user.isActive;
  await user.save({ validateBeforeSave: false });

  await writeLog({
    req,
    action: 'USER_TOGGLE_ACTIVE',
    module: 'users',
    description: `${user.email} is now ${user.isActive ? 'active' : 'deactivated'}`,
  });

  res.status(200).json(new ApiResponse(200, user, `User ${user.isActive ? 'activated' : 'deactivated'}`));
});

// @route PATCH /api/users/:id/verify (official/admin - confirm the resident against the RBI records)
const verifyResident = catchAsync(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw ApiError.notFound('User not found');

  const verified = req.body.verified !== undefined ? Boolean(req.body.verified) : !user.isRbiVerified;
  user.isRbiVerified = verified;
  user.rbiVerifiedAt = verified ? new Date() : undefined;
  await user.save({ validateBeforeSave: false });

  await writeLog({
    req,
    action: 'USER_RBI_VERIFY',
    module: 'users',
    description: `${user.residentId || user.email} ${verified ? 'verified against' : 'removed from'} RBI records`,
  });

  res.status(200).json(new ApiResponse(200, user, verified ? 'Resident verified' : 'Verification removed'));
});

// @route PATCH /api/users/:id/approval (official/admin approves or rejects a new registration)
const reviewRegistration = catchAsync(async (req, res) => {
  const approve = req.body.approve === true || req.body.approve === 'true';
  const note = req.body.note?.trim();
  if (!approve && !note) throw ApiError.badRequest('Please give a reason for rejecting the registration.');

  const user = await User.findById(req.params.id);
  if (!user) throw ApiError.notFound('User not found');
  if (user.role !== ROLES.RESIDENT) throw ApiError.badRequest('Only resident registrations need approval.');

  user.approvalStatus = approve ? 'approved' : 'rejected';
  user.approvalNote = note;
  user.reviewedBy = req.user._id;
  user.reviewedAt = new Date();
  if (approve) {
    // The proof of residency was checked, so the resident counts as verified against the RBI.
    user.isRbiVerified = true;
    user.rbiVerifiedAt = new Date();
  }
  await user.save({ validateBeforeSave: false });

  const send = approve
    ? sendAccountApprovedEmail(user.email, user.firstName, `${process.env.CLIENT_URL}/login`)
    : sendAccountRejectedEmail(user.email, user.firstName, note);
  send.catch((err) => console.error('[Email] Account review email failed:', err.message));

  await writeLog({
    req,
    action: approve ? 'USER_APPROVE' : 'USER_REJECT',
    module: 'users',
    description: `${approve ? 'Approved' : 'Rejected'} registration of ${user.email}${note ? ` (${note})` : ''}`,
  });

  res.status(200).json(new ApiResponse(200, user, approve ? 'Account approved. The resident was notified by email.' : 'Registration rejected.'));
});

// @route PATCH /api/users/:id/archive
const archiveUser = catchAsync(async (req, res) => {
  if (String(req.params.id) === String(req.user._id)) {
    throw ApiError.badRequest('You cannot archive your own account.');
  }
  await assertCanManage(req, req.params.id);

  const doc = await archiveDocument({
    Model: User,
    moduleName: 'user',
    id: req.params.id,
    performedBy: req.user._id,
    reason: req.body.reason,
  });
  res.status(200).json(new ApiResponse(200, doc, 'User archived successfully'));
});

// @route PATCH /api/users/:id/restore
const restoreUser = catchAsync(async (req, res) => {
  await assertCanManage(req, req.params.id);
  const doc = await restoreDocument({
    Model: User,
    moduleName: 'user',
    id: req.params.id,
    performedBy: req.user._id,
  });
  res.status(200).json(new ApiResponse(200, doc, 'User restored successfully'));
});

// @route DELETE /api/users/:id (hard delete - admin only, irreversible)
const deleteUser = catchAsync(async (req, res) => {
  if (String(req.params.id) === String(req.user._id)) {
    throw ApiError.badRequest('You cannot delete your own account.');
  }
  await assertCanManage(req, req.params.id);

  const user = await User.findByIdAndDelete(req.params.id);
  if (!user) throw ApiError.notFound('User not found');

  await writeLog({
    req,
    action: 'USER_DELETE',
    module: 'users',
    description: `Permanently deleted user: ${user.email}`,
    level: 'warning',
  });

  res.status(200).json(new ApiResponse(200, null, 'User permanently deleted'));
});

// @route GET /api/users/stats/overview (admin dashboard widget)
const getUserStats = catchAsync(async (_req, res) => {
  const [total, residents, officials, admins, verified, active] = await Promise.all([
    User.countDocuments({ isArchived: false }),
    User.countDocuments({ role: 'resident', isArchived: false }),
    User.countDocuments({ role: 'official', isArchived: false }),
    User.countDocuments({ role: 'admin', isArchived: false }),
    User.countDocuments({ isVerified: true, isArchived: false }),
    User.countDocuments({ isActive: true, isArchived: false }),
  ]);

  res.status(200).json(new ApiResponse(200, { total, residents, officials, admins, verified, active }));
});

module.exports = {
  updateAccount,
  verifyResident,
  reviewRegistration,
  updateMe,
  uploadAvatar,
  uploadValidId,
  getAllUsers,
  getUser,
  createUser,
  updateUser,
  toggleActive,
  archiveUser,
  restoreUser,
  deleteUser,
  getUserStats,
};
