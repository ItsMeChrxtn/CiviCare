import { useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, Polygon, Popup, Tooltip, useMap } from 'react-leaflet';
import L from 'leaflet';
import { format } from 'date-fns';
import api from '../../utils/api';
import { DEFAULT_MAP_CENTER, MAP_LIMITS } from '../../utils/constants';
import { usePreferences } from '../../contexts/PreferencesContext';

// Evacuation and Hazard Map layers. Flood zones, fire hazard, danger zones and road closures
// were removed per panel revision; features on other layers are ignored by the map.
export const LAYER_META = {
  evacuation_center: { label: 'Evacuation Center', color: '#16a34a', symbol: '⛺' },
  evacuation_route: { label: 'Evacuation Route', color: '#0f766e', dashed: true },
  safe_area: { label: 'Safe Area', color: '#0ea5e9' },
  health_center: { label: 'Health Center', color: '#db2777', symbol: '✚' },
  fire_station: { label: 'Fire Station', color: '#dc2626', symbol: '🔥' },
  police_station: { label: 'Police Station', color: '#1d4ed8', symbol: '🛡' },
  // Each building's marker takes the color of its hazard level, not this layer color.
  building_hazard: { label: 'Building Hazards', color: '#ea580c', symbol: '!', building: true },
};

/** Building hazard levels, shown as the marker color. */
export const HAZARD_LEVELS = {
  low: { label: 'Low', color: '#eab308' },
  moderate: { label: 'Moderate', color: '#f97316' },
  high: { label: 'High', color: '#b91c1c' },
};

export const BUILDING_TYPES = {
  school: 'School',
  chapel: 'Chapel',
  barangay_hall: 'Barangay Hall',
  house_cluster: 'House Cluster',
  other: 'Other building',
};

export const BUILDING_HAZARD_TYPES = {
  flood_prone: 'Flood-prone',
  fire_risk: 'Fire risk',
  structurally_weak: 'Structurally weak',
  fault_line: 'Near a fault line',
  landslide_area: 'Landslide area',
};

// Avoids Leaflet's broken default marker image paths under bundlers: every point is a colored divIcon.
const pointIcon = (meta) =>
  L.divIcon({
    className: '',
    html: `<span style="display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:9999px;background:${meta.color};border:2px solid white;box-shadow:0 1px 4px rgba(0,0,0,.4);color:white;font-size:12px;line-height:1">${meta.symbol || ''}</span>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });

// Buildings get a square warning marker so they never read as an evacuation center or a station.
const buildingIcon = (level) => {
  const color = HAZARD_LEVELS[level]?.color || LAYER_META.building_hazard.color;
  return L.divIcon({
    className: '',
    html: `<span style="display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:6px;background:${color};border:2px solid white;box-shadow:0 1px 4px rgba(0,0,0,.45);color:white;font-size:14px;font-weight:800;line-height:1">!</span>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
};

// The map always opens centered on Barangay Magdiwang, Noveleta, Cavite (panel revision);
// re-centers when the configured center arrives after the first render.
const KeepCentered = ({ center, zoom }) => {
  const map = useMap();
  useEffect(() => {
    map.setView(center, zoom);
  }, [map, center[0], center[1], zoom]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
};

/** Color key of the Building Hazards layer (low / moderate / high). */
export const HazardLevelLegend = ({ className = '' }) => {
  const { t } = usePreferences();
  return (
    <div className={className}>
      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500">{t('map.buildingHazardLevel', null, 'Building hazard level')}</p>
      <ul className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs">
        {Object.entries(HAZARD_LEVELS).map(([key, meta]) => (
          <li key={key} className="flex items-center gap-1.5">
            <span className="flex h-4 w-4 items-center justify-center rounded text-[10px] font-extrabold text-white" style={{ backgroundColor: meta.color }}>
              !
            </span>
            {t(`hazardLevel.${key}`, null, meta.label)}
          </li>
        ))}
      </ul>
    </div>
  );
};

/** Legend list matching the map symbology; rendered separately in the hub layout. */
export const HazardLegend = ({ className = '' }) => {
  const { t } = usePreferences();
  return (
    <div className={className}>
      <ul className="space-y-1.5 text-xs">
        {Object.entries(LAYER_META)
          .filter(([, meta]) => !meta.building)
          .map(([key, meta]) => (
            <li key={key} className="flex items-center gap-2">
              {meta.dashed ? (
                <span className="h-0 w-4 border-t-2 border-dashed" style={{ borderColor: meta.color }} />
              ) : (
                <span className="flex h-4 w-4 items-center justify-center rounded-full text-[8px] text-white" style={{ backgroundColor: meta.color }}>
                  {meta.symbol}
                </span>
              )}
              {t(`layer.${key}`, null, meta.label)}
            </li>
          ))}
      </ul>
      <HazardLevelLegend className="mt-3 border-t border-gray-100 pt-3 dark:border-gray-800" />
    </div>
  );
};

/** Popup body of a building on the Building Hazards layer. */
const BuildingPopup = ({ hazard }) => {
  const { t } = usePreferences();
  const level = HAZARD_LEVELS[hazard.hazardLevel];
  const source = [hazard.infoSource, hazard.assessedAt ? format(new Date(hazard.assessedAt), 'MMM yyyy') : null].filter(Boolean).join(', ');
  return (
    <div className="min-w-[13rem] space-y-1">
      <p className="font-semibold">{hazard.name}</p>
      {hazard.buildingType && <p className="text-xs text-gray-500">{t(`buildingType.${hazard.buildingType}`, null, BUILDING_TYPES[hazard.buildingType])}</p>}
      {level && (
        <p className="text-xs">
          <span className="rounded px-1.5 py-0.5 font-semibold text-white" style={{ backgroundColor: level.color }}>
            {t('map.hazardLevel', null, 'Hazard level')}: {t(`hazardLevel.${hazard.hazardLevel}`, null, level.label)}
          </span>
        </p>
      )}
      {hazard.hazardTypes?.length > 0 && (
        <p className="text-xs">
          <span className="font-semibold">{t('map.hazardType', null, 'Hazard type')}:</span>{' '}
          {hazard.hazardTypes.map((h) => t(`hazardType.${h}`, null, BUILDING_HAZARD_TYPES[h])).join(', ')}
        </p>
      )}
      {hazard.safetyNote && <p className="rounded bg-amber-50 px-1.5 py-1 text-xs text-amber-800">⚠ {hazard.safetyNote}</p>}
      {hazard.description && <p className="text-xs">{hazard.description}</p>}
      {source && (
        <p className="text-[11px] text-gray-500">
          {t('map.source', null, 'Source')}: {source}
        </p>
      )}
    </div>
  );
};

/** Barangay evacuation and hazard map with toggleable GeoJSON-style layers (points, lines, polygons). */
const HazardMap = ({ height = '28rem', showLegend = true, center = DEFAULT_MAP_CENTER, zoom = 16, children }) => {
  const { t } = usePreferences();
  const [hazards, setHazards] = useState([]);
  const [activeLayers, setActiveLayers] = useState(Object.keys(LAYER_META));

  useEffect(() => {
    api.get('/hazards').then(({ data }) => setHazards(data.data)).catch(() => {});
  }, []);

  const toggleLayer = (layer) =>
    setActiveLayers((prev) => (prev.includes(layer) ? prev.filter((l) => l !== layer) : [...prev, layer]));

  const visible = useMemo(() => hazards.filter((h) => activeLayers.includes(h.layer) && LAYER_META[h.layer]), [hazards, activeLayers]);

  return (
    <div className="overflow-hidden rounded-2xl border border-gray-100 dark:border-gray-800">
      {showLegend && (
        <div className="border-b border-gray-100 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
          <div className="flex flex-wrap gap-2">
            {Object.entries(LAYER_META).map(([key, meta]) => (
              <button
                key={key}
                onClick={() => toggleLayer(key)}
                aria-pressed={activeLayers.includes(key)}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                  activeLayers.includes(key) ? 'border-transparent text-white' : 'border-gray-200 text-gray-400 dark:border-gray-700'
                }`}
                style={activeLayers.includes(key) ? { backgroundColor: meta.color } : {}}
              >
                <span className={`h-2 w-2 ${meta.building ? 'rounded-sm' : 'rounded-full'}`} style={{ backgroundColor: meta.color }} />
                {t(`layer.${key}`, null, meta.label)}
              </button>
            ))}
          </div>
          {activeLayers.includes('building_hazard') && <HazardLevelLegend className="mt-3" />}
        </div>
      )}

      <div style={{ height }} className="relative z-0">
        <MapContainer center={center} zoom={zoom} {...MAP_LIMITS} style={{ height: '100%', width: '100%' }} scrollWheelZoom>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <KeepCentered center={center} zoom={zoom} />

          {visible.map((hazard) => {
            const meta = LAYER_META[hazard.layer];
            const popup = (
              <Popup>
                {meta.building ? (
                  <BuildingPopup hazard={hazard} />
                ) : (
                  <>
                    <p className="font-semibold">{hazard.name}</p>
                    {hazard.description && <p className="text-xs">{hazard.description}</p>}
                    {hazard.capacity ? <p className="text-xs">{t('map.capacity')}: {hazard.capacity}</p> : null}
                    {hazard.contactNumber && <p className="text-xs">📞 {hazard.contactNumber}</p>}
                  </>
                )}
              </Popup>
            );
            if (hazard.geometry.type === 'Point') {
              const [lng, lat] = hazard.geometry.coordinates;
              return (
                <Marker key={hazard._id} position={[lat, lng]} icon={meta.building ? buildingIcon(hazard.hazardLevel) : pointIcon(meta)}>
                  {popup}
                  {hazard.layer === 'evacuation_center' && (
                    <Tooltip permanent direction="top" offset={[0, -14]}>
                      {hazard.name}
                    </Tooltip>
                  )}
                </Marker>
              );
            }
            if (hazard.geometry.type === 'LineString') {
              const positions = hazard.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
              return (
                <Polyline key={hazard._id} positions={positions} pathOptions={{ color: meta.color, weight: 5, dashArray: meta.dashed ? '8 8' : undefined }}>
                  {popup}
                </Polyline>
              );
            }
            if (hazard.geometry.type === 'Polygon') {
              const positions = hazard.geometry.coordinates[0].map(([lng, lat]) => [lat, lng]);
              return (
                <Polygon key={hazard._id} positions={positions} pathOptions={{ color: meta.color, fillOpacity: 0.3 }}>
                  {popup}
                </Polygon>
              );
            }
            return null;
          })}
          {children}
        </MapContainer>
      </div>
    </div>
  );
};

export default HazardMap;
