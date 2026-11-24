const crypto = require('crypto');
const catchAsync = require('../utils/catchAsync');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const ApiFeatures = require('../utils/ApiFeatures');
const Event = require('../models/Event');
const EventRegistration = require('../models/EventRegistration');
const User = require('../models/User');
const { uploadBuffer } = require('../services/cloudinary.service');
const { generateQrDataUrl } = require('../services/qrcode.service');
const { notifyRole, notifyUser } = require('../services/notification.service');
const { archiveDocument, restoreDocument } = require('../services/archive.service');
const { NOTIFICATION_TYPE, ROLES, EVENT_STATUS } = require('../config/constants');

// Panel revision: joining an event gives the resident an attendance QR code that officials scan at the
// event. The QR carries the event id and a random per-registration code, e.g. "CIVICARE-EVENT:<event>:<code>".
const QR_PREFIX = 'CIVICARE-EVENT';
const newAttendanceCode = () => crypto.randomBytes(12).toString('hex');
const attendanceQrPayload = (eventId, code) => `${QR_PREFIX}:${eventId}:${code}`;

/** The resident's attendance QR for a registration (older registrations get their code on first view). */
const attendanceQrFor = async (registration) => {
  if (!registration.attendanceCode) {
    registration.attendanceCode = newAttendanceCode();
    await registration.save();
  }
  return {
    qrDataUrl: await generateQrDataUrl(attendanceQrPayload(registration.event, registration.attendanceCode)),
    isPresent: registration.attendance?.isPresent || false,
    checkedInAt: registration.attendance?.checkedInAt,
    registeredAt: registration.registeredAt,
  };
};

// @route POST /api/events
const createEvent = catchAsync(async (req, res) => {
  const coverImage = req.file ? await uploadBuffer(req.file.buffer, 'events') : undefined;

  const event = await Event.create({ ...req.body, coverImage, organizedBy: req.user._id });

  const residents = await User.find({ role: ROLES.RESIDENT, isArchived: false, isActive: true }).select('_id');
  await notifyRole({
    recipients: residents.map((r) => r._id),
    role: ROLES.RESIDENT,
    type: NOTIFICATION_TYPE.EVENT,
    title: 'New community event',
    message: event.title,
    link: `/events/${event._id}`,
    relatedId: event._id,
  });

  res.status(201).json(new ApiResponse(201, event, 'Event created successfully'));
});

// @route GET /api/events
const getAllEvents = catchAsync(async (req, res) => {
  const baseFilter = { isArchived: req.query.archived === 'true' };
  const features = new ApiFeatures(Event.find(baseFilter).populate('organizedBy', 'firstName lastName'), req.query)
    .search(['title', 'description', 'location'])
    .filter()
    .sort()
    .paginate();

  const [events, total] = await Promise.all([
    features.query,
    Event.countDocuments({ ...baseFilter, ...features.query.getFilter() }),
  ]);

  const counts = await EventRegistration.aggregate([
    { $match: { event: { $in: events.map((e) => e._id) } } },
    { $group: { _id: '$event', count: { $sum: 1 } } },
  ]);
  const countById = new Map(counts.map((c) => [String(c._id), c.count]));
  const items = events.map((e) => ({ ...e.toJSON(), participantCount: countById.get(String(e._id)) || 0 }));

  res.status(200).json(
    new ApiResponse(200, items, 'Fetched successfully', {
      ...features.pagination,
      total,
      totalPages: Math.ceil(total / features.pagination.limit),
    })
  );
});

// @route GET /api/events/:id
const getEvent = catchAsync(async (req, res) => {
  const event = await Event.findById(req.params.id).populate('organizedBy', 'firstName lastName position');
  if (!event) throw ApiError.notFound('Event not found');

  let isRegistered = false;
  let attendanceQr = null;
  if (req.user) {
    const registration = await EventRegistration.findOne({ event: event._id, resident: req.user._id });
    isRegistered = Boolean(registration);
    if (registration) attendanceQr = await attendanceQrFor(registration);
  }

  res.status(200).json(new ApiResponse(200, { ...event.toObject(), isRegistered, attendanceQr }));
});

// @route PATCH /api/events/:id
const updateEvent = catchAsync(async (req, res) => {
  const updates = { ...req.body };
  if (req.file) updates.coverImage = await uploadBuffer(req.file.buffer, 'events');

  const event = await Event.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
  if (!event) throw ApiError.notFound('Event not found');
  res.status(200).json(new ApiResponse(200, event, 'Event updated successfully'));
});

// @route PATCH /api/events/:id/gallery
const addGalleryImages = catchAsync(async (req, res) => {
  if (!req.files?.length) throw ApiError.badRequest('No images provided');
  const uploaded = await Promise.all(req.files.map((file) => uploadBuffer(file.buffer, 'events/gallery')));

  const event = await Event.findByIdAndUpdate(
    req.params.id,
    { $push: { gallery: { $each: uploaded } } },
    { new: true }
  );
  if (!event) throw ApiError.notFound('Event not found');
  res.status(200).json(new ApiResponse(200, event, 'Gallery updated successfully'));
});

// @route PATCH /api/events/:id/archive
const archiveEvent = catchAsync(async (req, res) => {
  const doc = await archiveDocument({
    Model: Event,
    moduleName: 'event',
    id: req.params.id,
    performedBy: req.user._id,
    reason: req.body.reason,
  });
  res.status(200).json(new ApiResponse(200, doc, 'Event archived'));
});

// @route PATCH /api/events/:id/restore
const restoreEvent = catchAsync(async (req, res) => {
  const doc = await restoreDocument({
    Model: Event,
    moduleName: 'event',
    id: req.params.id,
    performedBy: req.user._id,
  });
  res.status(200).json(new ApiResponse(200, doc, 'Event restored'));
});

// ---------- Registration / Attendance ----------

// @route POST /api/events/:id/join (resident)
const joinEvent = catchAsync(async (req, res) => {
  const event = await Event.findById(req.params.id);
  if (!event) throw ApiError.notFound('Event not found');
  if (event.status === EVENT_STATUS.CANCELLED) throw ApiError.badRequest('This event has been cancelled.');

  const existing = await EventRegistration.findOne({ event: event._id, resident: req.user._id });
  if (existing) throw ApiError.conflict('You are already registered for this event.');

  const registration = await EventRegistration.create({ event: event._id, resident: req.user._id, attendanceCode: newAttendanceCode() });
  const attendanceQr = await attendanceQrFor(registration);
  res.status(201).json(new ApiResponse(201, { ...registration.toObject(), attendanceQr }, 'Successfully joined the event. Your attendance QR code is ready.'));
});

// @route DELETE /api/events/:id/join (resident cancels registration)
const leaveEvent = catchAsync(async (req, res) => {
  const registration = await EventRegistration.findOneAndDelete({ event: req.params.id, resident: req.user._id });
  if (!registration) throw ApiError.notFound('Registration not found');
  res.status(200).json(new ApiResponse(200, null, 'Registration cancelled'));
});

// @route GET /api/events/:id/participants (official)
const getParticipants = catchAsync(async (req, res) => {
  const participants = await EventRegistration.find({ event: req.params.id }).populate(
    'resident',
    'firstName lastName email phone avatar residentId'
  );
  res.status(200).json(new ApiResponse(200, participants));
});

// @route POST /api/events/:id/checkin (official scans the resident's attendance QR code)
// The attendance QR is the main way in; Resident ID and the participant list's "Mark present" are fallbacks.
const checkInAttendance = catchAsync(async (req, res) => {
  const { qrCode, residentId, userId } = req.body;
  let registration = null;
  let resident = null;
  const scanned = String(qrCode || '').trim();
  if (scanned.startsWith(`${QR_PREFIX}:`)) {
    const [, eventId, code] = scanned.split(':');
    if (eventId !== String(req.params.id)) throw ApiError.badRequest('This QR code is for a different event.');
    registration = await EventRegistration.findOne({ event: req.params.id, attendanceCode: code });
    if (!registration) throw ApiError.notFound('This QR code is not valid for this event. The registration may have been cancelled.');
    resident = await User.findById(registration.resident);
    if (!resident) throw ApiError.notFound('Resident not found.');
  } else {
    if (userId) resident = await User.findById(userId);
    else if (residentId) resident = await User.findOne({ residentId: String(residentId).trim().toUpperCase() });
    else if (scanned) throw ApiError.badRequest('This is not a CiviCare event attendance QR code.');
    if (!resident) throw ApiError.notFound('Resident not found. Check the Resident ID.');
    registration = await EventRegistration.findOne({ event: req.params.id, resident: resident._id });
    if (!registration) throw ApiError.notFound('This resident is not registered for this event.');
  }
  if (registration.attendance.isPresent) throw ApiError.conflict(`Attendance already recorded for ${resident.fullName}.`);

  registration.attendance = { isPresent: true, checkedInAt: new Date(), checkedInBy: req.user._id };
  await registration.save();

  await notifyUser({
    recipient: resident._id,
    type: NOTIFICATION_TYPE.EVENT,
    title: 'Attendance recorded',
    message: 'Your event attendance has been successfully recorded.',
    relatedId: req.params.id,
  });

  res.status(200).json(new ApiResponse(200, registration, `Attendance recorded for ${resident.fullName}`));
});

module.exports = {
  createEvent,
  getAllEvents,
  getEvent,
  updateEvent,
  addGalleryImages,
  archiveEvent,
  restoreEvent,
  joinEvent,
  leaveEvent,
  getParticipants,
  checkInAttendance,
};
