import { parcelFill, parcelInk } from '../../shared/map-palette';
import Map from 'ol/Map.js';
import View from 'ol/View.js';
import GeoJSON from 'ol/format/GeoJSON.js';
import { defaults } from 'ol/interaction/defaults.js';
import ImageLayer from 'ol/layer/Image.js';
import TileLayer from 'ol/layer/Tile.js';
import VectorLayer from 'ol/layer/Vector.js';
import ImageSource from 'ol/source/Image.js';
import XYZ from 'ol/source/XYZ.js';
import VectorSource from 'ol/source/Vector.js';
import { toLonLat, transformExtent } from 'ol/proj.js';
import { Fill, Stroke, Style, Text } from 'ol/style.js';
import { parcelHighlightPath, type SavedVillageMap } from '../../shared/client-api';
import {
  detailImageAllowed, imageWindowCoversBounds, imageWindowForBounds, imageWindowUrl,
  needsDetailImage, sensibleBounds, windowContainsEnough, type LiveImageWindow,
} from '../../shared/map-image';
import type { Bounds } from '../../shared/villages';

const geographic = 'EPSG:4326';
const display = 'EPSG:3857';

async function loadImage(path: string, signal: AbortSignal) {
  const response = await fetch(path, { signal });
  if (!response.ok) throw new Error('Punjab BhuNaksha image unavailable.');
  const blob = await response.blob();
  if (blob.type !== 'image/png' || blob.size < 24 || blob.size > 2_000_000) {
    throw new Error('Punjab BhuNaksha returned an invalid map image.');
  }
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function rasterSource(image: HTMLImageElement, window: LiveImageWindow) {
  const bounds = window.bounds;
  return new ImageSource({
    projection: geographic,
    loader: () => ({
      image, extent: bounds, pixelRatio: 1,
      resolution: [(bounds[2] - bounds[0]) / image.naturalWidth, (bounds[3] - bounds[1]) / image.naturalHeight],
    }),
  });
}

type MapOptions = {
  target: HTMLDivElement;
  id: string;
  bounds: Bounds;
  saved: SavedVillageMap | null;
  onReady: () => void;
  onError: () => void;
  onKaramError: (message: string) => void;
  onTap: (lon: number, lat: number) => void;
};

export function createCadastralMap(options: MapOptions) {
  const { target, id, bounds, saved } = options;
  const overview = new ImageLayer<ImageSource>();
  const overviewKaram = new ImageLayer<ImageSource>();
  const detail = new ImageLayer<ImageSource>();
  const detailKaram = new ImageLayer<ImageSource>();
  const highlight = new TileLayer<XYZ>({ opacity: 0.9 });
  const savedLayer = new VectorLayer({
    visible: Boolean(saved),
    source: new VectorSource({
      features: saved ? new GeoJSON().readFeatures(saved, { dataProjection: geographic, featureProjection: display }) : [],
    }),
    style: feature => new Style({
      fill: new Fill({ color: parcelFill }),
      stroke: new Stroke({ color: parcelInk, width: 1.4 }),
      text: new Text({ text: feature.get('khasra') ?? '', fill: new Fill({ color: parcelInk }), overflow: false }),
    }),
  });
  const calculatedLayer = new VectorLayer({
    visible: false, declutter: true,
    source: new VectorSource({
      features: saved?.calculatedLabels ? new GeoJSON().readFeatures(saved.calculatedLabels, {
        dataProjection: geographic, featureProjection: display,
      }) : [],
    }),
    style: feature => new Style({ text: new Text({
      text: feature.get('label'), font: '12px sans-serif', offsetY: -7,
      fill: new Fill({ color: parcelInk }), stroke: new Stroke({ color: '#fff', width: 3 }),
    }) }),
  });
  const view = new View({ projection: display, minZoom: 12, maxZoom: 19, enableRotation: false });
  const map = new Map({
    target, view, layers: [overview, overviewKaram, detail, detailKaram, highlight, savedLayer, calculatedLayer],
    controls: [], interactions: defaults({ altShiftDragRotate: false, pinchRotate: false }),
  });
  const lifetime = new AbortController();
  let detailRequest: AbortController | undefined;
  let detailTimer: ReturnType<typeof setTimeout>;
  let currentDetail: LiveImageWindow | null = null;
  let showKaram = false;
  let karamRequest: AbortController | undefined;
  let fitted = false;
  let firstImageLoaded = Boolean(saved);
  let ready = false;
  const overviewWindow = imageWindowForBounds(bounds);
  const requestImage = (window: LiveImageWindow, signal: AbortSignal, karam = false) =>
    loadImage(imageWindowUrl(id, window, karam), AbortSignal.any([signal, AbortSignal.timeout(30_000)]));

  function fit(box = bounds, parcel = false) {
    const height = target.clientHeight;
    if (!target.clientWidth || !height) return;
    map.updateSize();
    view.fit(transformExtent(box, geographic, display), {
      padding: [parcel ? 60 : 50, 24, Math.min(130, Math.floor(height / 3)), 24],
      maxZoom: 19, duration: ready ? 350 : 0,
    });
  }

  function viewport() {
    const size = map.getSize();
    return size && size[0] && size[1] && view.isDef() ?
      sensibleBounds(transformExtent(view.calculateExtent(size), display, geographic)) : null;
  }

  function applyLayers() {
    const visible = viewport();
    const useDetail = Boolean(currentDetail && visible && imageWindowCoversBounds(currentDetail, visible) &&
      (!showKaram || detailKaram.getSource()));
    overview.setVisible(!useDetail);
    overviewKaram.setVisible(showKaram && !useDetail);
    detail.setVisible(useDetail);
    detailKaram.setVisible(showKaram && useDetail);
  }

  async function refreshDetail() {
    const visible = viewport();
    if (!visible || !needsDetailImage(bounds, visible) ||
        (currentDetail && windowContainsEnough(currentDetail, visible) && (!showKaram || detailKaram.getSource()))) return;
    const next = imageWindowForBounds(visible, 0.25);
    if (!next || !detailImageAllowed(next, bounds)) return;
    const controller = new AbortController();
    detailRequest = controller;
    try {
      const [base, karam] = await Promise.all([
        requestImage(next, controller.signal),
        showKaram ? requestImage(next, controller.signal, true) : Promise.resolve(null),
      ]);
      if (controller.signal.aborted) return;
      currentDetail = next;
      detail.setSource(rasterSource(base, next));
      detailKaram.setSource(karam ? rasterSource(karam, next) : null);
      applyLayers();
    } catch {
      // The permanent overview stays available when a detail request fails.
    } finally {
      if (detailRequest === controller) detailRequest = undefined;
    }
  }

  function scheduleDetail() {
    clearTimeout(detailTimer);
    detailRequest?.abort();
    if (!saved && ready) detailTimer = setTimeout(() => void refreshDetail(), 180);
  }

  map.on('singleclick', event => {
    if (!ready) return;
    const [lon, lat] = toLonLat(event.coordinate);
    options.onTap(lon, lat);
  });
  map.on('movestart', () => {
    clearTimeout(detailTimer);
    detailRequest?.abort();
  });
  map.on('moveend', scheduleDetail);
  view.on(['change:center', 'change:resolution'], applyLayers);
  map.on('rendercomplete', () => {
    if (!ready && firstImageLoaded && fitted) {
      ready = true;
      options.onReady();
    }
  });

  function resize() {
    map.updateSize();
    if (!fitted && target.clientWidth && target.clientHeight) {
      fitted = true;
      fit();
    }
    applyLayers();
    scheduleDetail();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(target);
  resize();

  if (!saved && overviewWindow) {
    void requestImage(overviewWindow, lifetime.signal).then(image => {
      if (lifetime.signal.aborted) return;
      const source = rasterSource(image, overviewWindow);
      source.once('imageloadend', () => { firstImageLoaded = true; });
      overview.setSource(source);
    }).catch(() => { if (!lifetime.signal.aborted) options.onError(); });
  } else if (!saved) {
    queueMicrotask(() => { if (!lifetime.signal.aborted) options.onError(); });
  }

  return {
    fit,
    zoom(delta: number) {
      view.animate({ zoom: Math.max(12, Math.min(19, (view.getZoom() ?? 12) + delta)), duration: 180 });
    },
    setPlot(plotId: string | null) {
      highlight.setSource(plotId && !saved ? new XYZ({
        url: parcelHighlightPath(id, plotId), minZoom: 12, maxZoom: 19, transition: 0, wrapX: false,
      }) : null);
    },
    setKaram(visible: boolean) {
      calculatedLayer.setVisible(Boolean(saved) && visible);
      showKaram = visible && !saved;
      karamRequest?.abort();
      options.onKaramError('');
      applyLayers();
      if (showKaram && overviewWindow && !overviewKaram.getSource()) {
        const controller = new AbortController();
        karamRequest = controller;
        void requestImage(overviewWindow, controller.signal, true).then(image => {
          if (!controller.signal.aborted) overviewKaram.setSource(rasterSource(image, overviewWindow));
        }).catch(() => {
          if (!controller.signal.aborted) options.onKaramError('Karam labels are temporarily unavailable. Turn them off and on to retry.');
        });
      }
      scheduleDetail();
    },
    dispose() {
      lifetime.abort();
      karamRequest?.abort();
      detailRequest?.abort();
      clearTimeout(detailTimer);
      observer.disconnect();
      map.dispose();
    },
  };
}
