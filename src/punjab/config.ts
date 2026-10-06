// These native cadastral coordinates intentionally retain Punjab's EPSG:3857 label.
// Do not transform them to longitude/latitude or add a geographic basemap.
export const villageExtent = [
  515556.3083554006, 3534902.1358199352,
  518440.611844599, 3537919.009780065,
];

export const wmsPath = '/api/punjab/wms';

export const villageWmsParams = {
  SERVICE: 'WMS',
  VERSION: '1.3.0',
  REQUEST: 'GetMap',
  FORMAT: 'image/png',
  TRANSPARENT: 'true',
  LAYERS: 'VILLAGE_MAP',
  state: '03',
  gis_code: '0808904533628011',
  overlay_codes: '',
  CRS: 'EPSG:3857',
  STYLES: 'VILLAGE_MAP',
} as const;
