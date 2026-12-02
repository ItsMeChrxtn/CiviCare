const catchAsync = require('../utils/catchAsync');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const Hazard = require('../models/Hazard');
const { archiveDocument, restoreDocument } = require('../services/archive.service');
const { HAZARD_LAYER } = require('../config/constants');

// Fields an official may set; createdBy / isArchived are never taken from the request.
const EDITABLE = [
  'layer', 'name', 'description', 'geometry', 'capacity', 'contactPerson', 'contactNumber', 'isActive',
  'buildingType', 'hazardTypes', 'hazardLevel', 'safetyNote', 'infoSource', 'assessedAt',
];
const BUILDING_FIELDS = ['buildingType', 'hazardTypes', 'hazardLevel', 'safetyNote', 'infoSource', 'assessedAt'];

/** Picks the editable fields and checks what a building hazard needs. `current` is the saved feature on edit. */
const cleanHazard = (body, current = {}) => {
  const data = {};
  EDITABLE.forEach((key) => {
    if (body[key] !== undefined) data[key] = body[key] === '' ? undefined : body[key];
  });
  if (Array.isArray(data.hazardTypes)) data.hazardTypes = [...new Set(data.hazardTypes)];

  const layer = data.layer || current.layer;
  if (layer === HAZARD_LAYER.BUILDING_HAZARD) {
    const merged = { ...current, ...data };
    const type = (data.geometry || current.geometry)?.type;
    if (type && type !== 'Point') throw ApiError.badRequest('A building hazard is placed as a single point on the map.');
    if (!merged.hazardLevel) throw ApiError.badRequest('Choose the hazard level (low, moderate or high).');
    if (!merged.hazardTypes?.length) throw ApiError.badRequest('Choose at least one hazard type.');
  } else if (data.layer) {
    // Moving a feature off the building layer drops the building details.
    BUILDING_FIELDS.forEach((key) => {
      data[key] = undefined;
    });
  }
  return data;
};

// @route GET /api/hazards (public - powers the Hazard Map + Emergency Hub evacuation map)
const getAllHazards = catchAsync(async (req, res) => {
  const layers = Object.values(HAZARD_LAYER);
  const filter = { isArchived: false, isActive: true, layer: { $in: layers } };
  if (req.query.layer && layers.includes(req.query.layer)) filter.layer = req.query.layer;
  const hazards = await Hazard.find(filter).populate('createdBy', 'firstName lastName');
  res.status(200).json(new ApiResponse(200, hazards));
});

// @route GET /api/hazards/:id
const getHazard = catchAsync(async (req, res) => {
  const hazard = await Hazard.findById(req.params.id);
  if (!hazard) throw ApiError.notFound('Hazard feature not found');
  res.status(200).json(new ApiResponse(200, hazard));
});

// @route POST /api/hazards (official/admin)
const createHazard = catchAsync(async (req, res) => {
  const hazard = await Hazard.create({ ...cleanHazard(req.body), createdBy: req.user._id });
  res.status(201).json(new ApiResponse(201, hazard, 'Hazard map feature added successfully'));
});

// @route PATCH /api/hazards/:id
const updateHazard = catchAsync(async (req, res) => {
  const current = await Hazard.findById(req.params.id).lean();
  if (!current || current.isArchived) throw ApiError.notFound('Hazard feature not found');
  const data = cleanHazard(req.body, current);
  const unset = Object.keys(data).filter((key) => data[key] === undefined);
  unset.forEach((key) => delete data[key]);
  const update = unset.length ? { $set: data, $unset: Object.fromEntries(unset.map((key) => [key, 1])) } : { $set: data };
  const hazard = await Hazard.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true });
  res.status(200).json(new ApiResponse(200, hazard, 'Hazard map feature updated'));
});

// @route PATCH /api/hazards/:id/archive
const archiveHazard = catchAsync(async (req, res) => {
  const doc = await archiveDocument({
    Model: Hazard,
    moduleName: 'hazard',
    id: req.params.id,
    performedBy: req.user._id,
    reason: req.body.reason,
  });
  res.status(200).json(new ApiResponse(200, doc, 'Hazard feature archived'));
});

// @route PATCH /api/hazards/:id/restore
const restoreHazard = catchAsync(async (req, res) => {
  const doc = await restoreDocument({
    Model: Hazard,
    moduleName: 'hazard',
    id: req.params.id,
    performedBy: req.user._id,
  });
  res.status(200).json(new ApiResponse(200, doc, 'Hazard feature restored'));
});

module.exports = { getAllHazards, getHazard, createHazard, updateHazard, archiveHazard, restoreHazard };
