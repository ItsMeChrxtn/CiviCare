import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import { FiPlus, FiTrash2, FiEdit2, FiMap, FiAlertTriangle } from 'react-icons/fi';
import usePaginatedFetch from '../../hooks/usePaginatedFetch';
import api from '../../utils/api';
import Modal from '../../components/common/Modal';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import HazardMap, { LAYER_META, HAZARD_LEVELS, BUILDING_TYPES, BUILDING_HAZARD_TYPES } from '../../components/map/HazardMap';
import ShapePicker, { toGeometry } from '../../components/map/ShapePicker';
import EmptyState from '../../components/common/EmptyState';
import { CardSkeleton } from '../../components/common/Skeleton';

const BUILDING = 'building_hazard';

// Default geometry per layer: facilities and buildings are points, routes are lines, zones are areas.
const DEFAULT_KIND = {
  evacuation_center: 'Point',
  health_center: 'Point',
  fire_station: 'Point',
  police_station: 'Point',
  safe_area: 'Point',
  evacuation_route: 'LineString',
  [BUILDING]: 'Point',
};
const KINDS = [
  { value: 'Point', label: 'Point (facility / marker)' },
  { value: 'LineString', label: 'Line (route / road)' },
  { value: 'Polygon', label: 'Area (zone)' },
];

const EMPTY_FORM = {
  layer: 'evacuation_center',
  name: '',
  description: '',
  contactPerson: '',
  contactNumber: '',
  buildingType: 'school',
  hazardTypes: [],
  hazardLevel: 'moderate',
  safetyNote: '',
  infoSource: '',
  assessedAt: '',
};

/** GeoJSON geometry ([lng, lat]) back into picker points ([lat, lng]) for editing. */
const toPoints = (geometry) => {
  if (!geometry) return [];
  const flip = ([lng, lat]) => [lat, lng];
  if (geometry.type === 'Point') return [flip(geometry.coordinates)];
  if (geometry.type === 'LineString') return geometry.coordinates.map(flip);
  return geometry.coordinates[0].slice(0, -1).map(flip); // drop the closing vertex of the ring
};

const Hazards = () => {
  const { rows, isLoading, refetch } = usePaginatedFetch('/hazards', { limit: 100 });
  const [editing, setEditing] = useState(null); // null = closed, {} = new, feature = edit
  const [confirming, setConfirming] = useState(null);
  const [points, setPoints] = useState([]);
  const [kind, setKind] = useState('Point');
  const [mapVersion, setMapVersion] = useState(0);
  const { register, handleSubmit, reset, watch, formState: { errors, isSubmitting } } = useForm({ defaultValues: EMPTY_FORM });
  const layer = watch('layer');
  const hazardLevel = watch('hazardLevel');
  const isBuilding = layer === BUILDING;

  const openCreate = () => {
    reset(EMPTY_FORM);
    setKind('Point');
    setPoints([]);
    setEditing({});
  };

  const openEdit = (h) => {
    reset({
      ...EMPTY_FORM,
      layer: h.layer,
      name: h.name || '',
      description: h.description || '',
      contactPerson: h.contactPerson || '',
      contactNumber: h.contactNumber || '',
      buildingType: h.buildingType || 'school',
      hazardTypes: h.hazardTypes || [],
      hazardLevel: h.hazardLevel || 'moderate',
      safetyNote: h.safetyNote || '',
      infoSource: h.infoSource || '',
      assessedAt: h.assessedAt ? format(new Date(h.assessedAt), 'yyyy-MM') : '',
    });
    setKind(h.geometry?.type || 'Point');
    setPoints(toPoints(h.geometry));
    setEditing(h);
  };

  const close = () => setEditing(null);

  const onSubmit = async (values) => {
    const geometry = toGeometry(isBuilding ? 'Point' : kind, points);
    if (!geometry) return toast.error('Please finish drawing the feature on the map');

    const { buildingType, hazardTypes, hazardLevel: level, safetyNote, infoSource, assessedAt, ...common } = values;
    const payload = { ...common, geometry };
    if (isBuilding) {
      const types = [].concat(hazardTypes || []).filter(Boolean);
      if (!types.length) return toast.error('Choose at least one hazard type');
      Object.assign(payload, {
        buildingType,
        hazardTypes: types,
        hazardLevel: level,
        safetyNote,
        infoSource,
        assessedAt: assessedAt ? `${assessedAt}-01` : '',
        contactPerson: '',
        contactNumber: '',
      });
    }

    try {
      if (editing?._id) {
        await api.patch(`/hazards/${editing._id}`, payload);
        toast.success('Map feature updated');
      } else {
        await api.post('/hazards', payload);
        toast.success('Map feature added');
      }
      close();
      refetch();
      setMapVersion((v) => v + 1);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save feature');
    }
    return null;
  };

  const handleArchive = async () => {
    try {
      await api.patch(`/hazards/${confirming._id}/archive`);
      toast.success('Map feature removed');
      setConfirming(null);
      refetch();
      setMapVersion((v) => v + 1);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to remove');
    }
  };

  const pickerColor = isBuilding ? HAZARD_LEVELS[hazardLevel]?.color : LAYER_META[layer]?.color;

  return (
    <div>
      <div className="page-header flex-row items-center justify-between gap-3">
        <div>
          <h1 className="page-title">Evacuation and Hazard Map</h1>
          <p className="page-subtitle">Manage evacuation centers, evacuation routes, safe areas, emergency facilities and building hazards.</p>
        </div>
        <button onClick={openCreate} className="btn-primary"><FiPlus /> Add Map Feature</button>
      </div>

      <div className="animate-fadeIn mb-6">
        <div className="mb-3 flex items-center gap-2">
          <FiMap className="h-4 w-4 text-primary-500" />
          <h2 className="font-display text-sm font-semibold text-gray-700 dark:text-gray-200">Live Evacuation and Hazard Map</h2>
        </div>
        <HazardMap key={mapVersion} />
      </div>

      {isLoading ? (
        <CardSkeleton />
      ) : !rows.length ? (
        <EmptyState icon={FiAlertTriangle} title="No map features yet" message="Evacuation centers, routes, facilities and building hazards you add will appear on the map and in this list." />
      ) : (
        <div className="card animate-fadeIn divide-y divide-gray-100 dark:divide-gray-800">
          {rows.map((h) => {
            const level = h.layer === BUILDING ? HAZARD_LEVELS[h.hazardLevel] : null;
            return (
              <div key={h._id} className="flex items-center justify-between gap-3 p-4 transition-colors duration-150 hover:bg-primary-50/40 dark:hover:bg-primary-500/[0.04]">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="badge bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300">{LAYER_META[h.layer]?.label || h.layer.replace(/_/g, ' ')}</span>
                    {level && (
                      <span className="badge text-white" style={{ backgroundColor: level.color }}>
                        {level.label} hazard
                      </span>
                    )}
                  </div>
                  <p className="mt-1 font-medium text-gray-800 dark:text-gray-100">{h.name}</p>
                  {h.layer === BUILDING ? (
                    <p className="text-xs text-gray-400">
                      {[BUILDING_TYPES[h.buildingType], (h.hazardTypes || []).map((t) => BUILDING_HAZARD_TYPES[t]).join(', ')].filter(Boolean).join(' · ')}
                    </p>
                  ) : (
                    <p className="text-xs text-gray-400">{h.description}</p>
                  )}
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    onClick={() => openEdit(h)}
                    title="Edit"
                    aria-label={`Edit ${h.name}`}
                    className="rounded-lg p-1.5 text-primary-600 transition hover:bg-primary-50 dark:text-primary-400 dark:hover:bg-primary-500/10"
                  >
                    <FiEdit2 className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setConfirming(h)}
                    title="Remove"
                    aria-label={`Remove ${h.name}`}
                    className="rounded-lg p-1.5 text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                  >
                    <FiTrash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal isOpen={!!editing} onClose={close} title={editing?._id ? 'Edit Map Feature' : 'Add Map Feature'} size="lg">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="hz-layer" className="mb-1 block text-sm font-medium">Layer</label>
              <select
                id="hz-layer"
                {...register('layer', {
                  required: true,
                  onChange: (e) => {
                    setKind(DEFAULT_KIND[e.target.value] || 'Point');
                    setPoints([]);
                  },
                })}
                className="input-field"
              >
                {Object.entries(LAYER_META).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
              </select>
            </div>
            {isBuilding ? (
              <div>
                <label htmlFor="hz-building-type" className="mb-1 block text-sm font-medium">Building type</label>
                <select id="hz-building-type" {...register('buildingType')} className="input-field">
                  {Object.entries(BUILDING_TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </div>
            ) : (
              <div>
                <label htmlFor="hz-shape" className="mb-1 block text-sm font-medium">Shape</label>
                <select
                  id="hz-shape"
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value);
                    setPoints([]);
                  }}
                  className="input-field"
                >
                  {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                </select>
              </div>
            )}
          </div>
          <div>
            <label htmlFor="hz-name" className="mb-1 block text-sm font-medium">{isBuilding ? 'Building name' : 'Name'}</label>
            <input
              id="hz-name"
              {...register('name', { required: true })}
              placeholder={isBuilding ? 'e.g. Magdiwang Elementary School' : undefined}
              className="input-field"
            />
            {errors.name && <p className="mt-1 text-xs text-red-500">Name is required</p>}
          </div>

          {isBuilding && (
            <>
              <fieldset>
                <legend className="mb-1 block text-sm font-medium">Hazard type</legend>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {Object.entries(BUILDING_HAZARD_TYPES).map(([key, label]) => (
                    <label key={key} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" value={key} {...register('hazardTypes')} className="h-4 w-4 accent-primary-600" />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend className="mb-1 block text-sm font-medium">Hazard level</legend>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(HAZARD_LEVELS).map(([key, meta]) => (
                    <label
                      key={key}
                      className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition ${
                        hazardLevel === key ? 'border-transparent font-semibold text-white' : 'border-gray-200 dark:border-gray-700'
                      }`}
                      style={hazardLevel === key ? { backgroundColor: meta.color } : {}}
                    >
                      <input type="radio" value={key} {...register('hazardLevel', { required: true })} className="sr-only" />
                      <span className="h-3 w-3 rounded-sm border border-white" style={{ backgroundColor: meta.color }} />
                      {meta.label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div>
                <label htmlFor="hz-note" className="mb-1 block text-sm font-medium">Safety note</label>
                <input
                  id="hz-note"
                  {...register('safetyNote', { maxLength: 300 })}
                  placeholder="e.g. Do not use as shelter during typhoons"
                  className="input-field"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="hz-source" className="mb-1 block text-sm font-medium">Source of information</label>
                  <input id="hz-source" {...register('infoSource', { maxLength: 150 })} placeholder="e.g. Barangay DRRM assessment" className="input-field" />
                </div>
                <div>
                  <label htmlFor="hz-date" className="mb-1 block text-sm font-medium">Date of information</label>
                  <input id="hz-date" type="month" {...register('assessedAt')} className="input-field" />
                </div>
              </div>
            </>
          )}

          <div>
            <label htmlFor="hz-desc" className="mb-1 block text-sm font-medium">{isBuilding ? 'Other details (optional)' : 'Description'}</label>
            <textarea id="hz-desc" rows={2} {...register('description')} className="input-field" />
          </div>
          {!isBuilding && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="hz-contact" className="mb-1 block text-sm font-medium">Contact Person</label>
                <input id="hz-contact" {...register('contactPerson')} className="input-field" />
              </div>
              <div>
                <label htmlFor="hz-number" className="mb-1 block text-sm font-medium">Contact Number</label>
                <input id="hz-number" {...register('contactNumber')} className="input-field" />
              </div>
            </div>
          )}
          <div>
            <label className="mb-1 block text-sm font-medium">Location</label>
            <ShapePicker kind={isBuilding ? 'Point' : kind} points={points} onChange={setPoints} color={pickerColor} />
          </div>
          <button type="submit" disabled={isSubmitting} className="btn-primary w-full">
            {isSubmitting ? 'Saving...' : editing?._id ? 'Save Changes' : 'Add Feature'}
          </button>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={!!confirming}
        onClose={() => setConfirming(null)}
        onConfirm={handleArchive}
        title="Remove Map Feature"
        message="This feature will be removed from the public map."
        confirmLabel="Remove"
        danger
      />
    </div>
  );
};

export default Hazards;
