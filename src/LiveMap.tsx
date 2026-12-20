import { useEffect, useRef, useState } from 'react';
import Map from 'ol/Map.js';
import View from 'ol/View.js';
import ImageLayer from 'ol/layer/Image.js';
import ImageStatic from 'ol/source/ImageStatic.js';
import { fromLonLat, get as getProjection, transformExtent, toLonLat } from 'ol/proj.js';
import type { VillageMap } from '../shared/villages';
import { detailImageAllowed, imageWindowForBounds, imageWindowUrl, needsDetailImage, sensibleBounds } from '../shared/map-image';
import { getKaramAvailability, parcelAt, type LiveParcel } from './api';

export function LiveMap({ data, onParcel }: { data: VillageMap; onParcel: (parcel: LiveParcel | null, message?: string) => void }) {
  const host = useRef<HTMLDivElement>(null), mapRef = useRef<Map | null>(null), baseRef = useRef<ImageLayer<ImageStatic> | null>(null), overlayRef = useRef<ImageLayer<ImageStatic> | null>(null), karamRef = useRef(false);
  const [status, setStatus] = useState('Loading live map…'); const [karam, setKaram] = useState(false); const [karamAvailable, setKaramAvailable] = useState<boolean | null>(null);
  useEffect(() => {
    if (!host.current || !data.available || !data.bounds) return;
    let cancelled = false, requestId = 0, timer = 0, baseUrl = '', overlayUrl = '';
    const overview = imageWindowForBounds(data.bounds, .035);
    if (!overview) { setStatus('Live map unavailable'); return; }
    const project = getProjection('EPSG:3857')!;
    const mercator = (b: typeof overview.bounds) => transformExtent(b, 'EPSG:4326', project);
    const overviewSource = new ImageStatic({ url: imageWindowUrl(data.village.id, overview), imageExtent: mercator(overview.bounds) });
    const base = new ImageLayer<ImageStatic>({ source: overviewSource });
    const overlay = new ImageLayer<ImageStatic>({ visible: false, source: new ImageStatic({ url: imageWindowUrl(data.village.id, overview, true), imageExtent: mercator(overview.bounds) }) });
    const map = new Map({ layers: [base, overlay], view: new View({ center: fromLonLat([(data.bounds[0] + data.bounds[2]) / 2, (data.bounds[1] + data.bounds[3]) / 2]), zoom: 13, minZoom: 11, maxZoom: 20 }) });
    mapRef.current = map; baseRef.current = base; overlayRef.current = overlay;
    const loaded = () => {
      if (cancelled) return; setStatus('Live map loaded');
      // Source capability sampling is intentionally deferred until the base raster has displayed.
      getKaramAvailability(data.village.id).then(v => { if (!cancelled) setKaramAvailable(v.available); }).catch(() => { if (!cancelled) setKaramAvailable(null); });
    };
    overviewSource.on('imageloadend', () => { if (!cancelled) map.once('rendercomplete', loaded); });
    overviewSource.on('imageloaderror', () => { if (!cancelled) setStatus('Live map unavailable'); });
    map.setTarget(host.current);
    map.updateSize();
    map.getView().fit(mercator(data.bounds), { padding: [32, 32, 32, 32], duration: 0, maxZoom: 17 });
    const refresh = () => {
      window.clearTimeout(timer); timer = window.setTimeout(() => {
        const extent = map.getView().calculateExtent(map.getSize());
        const geo = transformExtent(extent, project, 'EPSG:4326');
        const viewBounds = sensibleBounds(geo); if (!viewBounds) return;
        if (!needsDetailImage(data.bounds, viewBounds)) { if (!karamRef.current) { base.setSource(overviewSource); baseUrl = ''; } return; }
        const image = imageWindowForBounds(viewBounds, .2); if (!image || !detailImageAllowed(image, data.bounds)) return;
        const useKaram = karamRef.current;
        const url = imageWindowUrl(data.village.id, image, useKaram); if (url === (useKaram ? overlayUrl : baseUrl)) return;
        const current = ++requestId, source = new ImageStatic({ url, imageExtent: mercator(image.bounds) });
        source.on('imageloadend', () => {
          if (cancelled || current !== requestId) return;
          if (useKaram) { overlay.setSource(source); overlay.setVisible(true); overlayUrl = url; }
          else { base.setSource(source); baseUrl = url; setStatus('Live map loaded'); }
        });
        source.on('imageloaderror', () => { if (!cancelled && current === requestId && !useKaram) setStatus('Live map loaded'); });
        source.getImage(mercator(image.bounds), 1, 1, project);
      }, 220);
    };
    map.on('moveend', refresh);
    map.getView().on('change:resolution', refresh);
    map.on('singleclick', async event => {
      const [lon, lat] = toLonLat(event.coordinate); onParcel(null, 'Checking the live parcel…');
      try { const found = await parcelAt(data.village.id, lon, lat); if (!cancelled) 'status' in found ? onParcel(null, found.message) : onParcel(found); }
      catch { if (!cancelled) onParcel(null, 'Parcel details are temporarily unavailable. Please retry.'); }
    });
    return () => { cancelled = true; window.clearTimeout(timer); map.setTarget(undefined); map.dispose(); mapRef.current = null; };
  }, [data]);
  useEffect(() => { karamRef.current = karam; if (overlayRef.current) overlayRef.current.setVisible(karam && karamAvailable === true); mapRef.current?.dispatchEvent('moveend'); }, [karam, karamAvailable]);
  return <div className="map-frame"><div className="map-canvas" ref={host} /><div className="map-status" role="status">{status}</div>{karamAvailable && <button className={'map-toggle' + (karam ? ' active' : '')} onClick={() => setKaram(v => !v)} aria-pressed={karam}>Karam markings {karam ? 'on' : 'off'}</button>}</div>;
}
