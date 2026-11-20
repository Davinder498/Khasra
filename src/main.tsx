import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Map from 'ol/Map.js';
import View from 'ol/View.js';
import ImageLayer from 'ol/layer/Image.js';
import ImageWMS from 'ol/source/ImageWMS.js';
import GeoJSON from 'ol/format/GeoJSON.js';
import VectorLayer from 'ol/layer/Vector.js';
import VectorSource from 'ol/source/Vector.js';
import Style from 'ol/style/Style.js';
import Fill from 'ol/style/Fill.js';
import Stroke from 'ol/style/Stroke.js';
import Text from 'ol/style/Text.js';
import { villageExtent, villageWmsParams, wmsPath } from './punjab/config';
import 'ol/ol.css';
import './style.css';

function App() {
  const target = useRef<HTMLDivElement>(null);
  const sourceRef = useRef<ImageWMS | null>(null);
  const lengthsRef = useRef<ImageLayer<ImageWMS> | null>(null);
  const lengthSourceRef = useRef<ImageWMS | null>(null);
  const [showLengths, setShowLengths] = useState(false);
  const [showingSaved, setShowingSaved] = useState(false);
  const [savedLastChecked, setSavedLastChecked] = useState<string | null>(null);
  const [savedFirstChecked, setSavedFirstChecked] = useState<string | null>(null);
  const [lengthStatus, setLengthStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    if (!target.current) return;
    const source = new ImageWMS({
      url: wmsPath,
      params: { ...villageWmsParams },
      ratio: 1,
      hidpi: false,
    });
    sourceRef.current = source;
    source.on('imageloadstart', () => setStatus('loading'));
    source.on('imageloadend', () => setStatus('ready'));

    const originalLengths = new ImageWMS({
      url: `${wmsPath}?overlay=length-krm`,
      params: {
        ...villageWmsParams,
        LAYERS: 'OVERLAY_LAYER',
        STYLES: 'OVERLAY_LAYER',
        overlay_codes: 'c8JskKkQTvyWcMpKwtkg0Q,',
      },
      ratio: 1,
      hidpi: false,
    });
    lengthSourceRef.current = originalLengths;
    originalLengths.on('imageloadstart', () => setLengthStatus('loading'));
    originalLengths.on('imageloadend', () => setLengthStatus('ready'));
    originalLengths.on('imageloaderror', () => setLengthStatus('error'));
    const lengthsLayer = new ImageLayer({ source: originalLengths, visible: false });
    lengthsRef.current = lengthsLayer;
    const baseLayer = new ImageLayer({ source });
    const savedSource = new VectorSource();
    const savedLayer = new VectorLayer({
      source: savedSource,
      visible: false,
      style: feature => new Style({
        fill: new Fill({ color: 'rgba(170,210,149,.35)' }),
        stroke: new Stroke({ color: '#397047', width: 1.4 }),
        text: new Text({
          text: String(feature.get('khasra') ?? ''),
          font: '12px sans-serif',
          fill: new Fill({ color: '#244f35' }),
        }),
      }),
    });
    let disposed = false;
    let fallbackAttempted = false;
    const controller = new AbortController();
    const activateSavedMap = async () => {
      if (disposed || fallbackAttempted) return;
      fallbackAttempted = true;
      setStatus('loading');
      try {
        const response = await fetch('/api/punjab/village-backup?village=565eb9e2-e822-4a13-826a-fdac55f6a2d5&projection=native', {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('The saved map is not available.');
        const data = await response.json();
        if (data?.type !== 'FeatureCollection' || !Array.isArray(data.features) ||
          data.features.length !== data.metadata?.featureCount ||
          data.metadata?.villageId !== '565eb9e2-e822-4a13-826a-fdac55f6a2d5' ||
          data.metadata?.projection !== 'native') throw new Error('Invalid saved map.');
        const features = new GeoJSON().readFeatures(data, {
          dataProjection: 'EPSG:3857', featureProjection: 'EPSG:3857',
        });
        if (disposed || features.length !== data.features.length) throw new Error('Incomplete saved map.');
        savedSource.addFeatures(features);
        baseLayer.setVisible(false);
        lengthsLayer.setVisible(false);
        savedLayer.setVisible(true);
        setShowingSaved(true);
        setShowLengths(false);
        setSavedFirstChecked(data.metadata.oldestSourceCheck ?? null);
        setSavedLastChecked(data.metadata.latestSourceCheck ?? null);
        setStatus('ready');
      } catch {
        if (!disposed) setStatus('error');
      }
    };
    source.on('imageloaderror', () => { void activateSavedMap(); });
    const view = new View({ projection: 'EPSG:3857' });
    const map = new Map({
      target: target.current,
      layers: [baseLayer, lengthsLayer, savedLayer],
      view,
    });
    view.fit(villageExtent, { size: map.getSize(), padding: [24, 24, 24, 24] });
    const resize = new ResizeObserver(() => map.updateSize());
    resize.observe(target.current);
    return () => {
      disposed = true;
      controller.abort();
      resize.disconnect();
      sourceRef.current = null;
      lengthSourceRef.current = null;
      lengthsRef.current = null;
      map.dispose();
    };
  }, []);

  return (
    <div className="app">
      <header><h1>Kisaan</h1><span>Punjab village map</span></header>
      <main aria-label="Village cadastral map">
        <div ref={target} className="map" tabIndex={0} aria-label="Cadastral map. Drag to pan; use plus and minus to zoom." />
        {status === 'loading' && <div className="status" role="status">Loading village map…</div>}
        {status === 'error' && (
          <div className="status error" role="alert">
            <span>The live map is unavailable and a saved copy could not be displayed.</span>
            <button onClick={() => window.location.reload()}>Retry</button>
          </div>
        )}
        {showingSaved && <div className="saved-map-notice" role="status">
          Saved parcel map · Original Karam annotations are not backed up.
          Source checks: {savedFirstChecked?.slice(0, 10) ?? 'unknown'} to {savedLastChecked?.slice(0, 10) ?? 'unknown'}. Records may be outdated.
        </div>}
        <div className="map-tools">
          {!showingSaved && <button type="button" aria-pressed={showLengths} onClick={() => {
            const next = !showLengths;
            lengthsRef.current?.setVisible(next);
            setShowLengths(next);
            if (!next) setLengthStatus('idle');
          }}>
            {showLengths ? 'Hide Karam labels' : 'Show Karam labels'}
          </button>}
          {showLengths && <p>Original BhuNaksha LENGTH_KRM map labels · not verified survey measurements</p>}
          {showLengths && lengthStatus === 'loading' && <span role="status">Loading source labels…</span>}
          {showLengths && lengthStatus === 'error' && <div role="alert">
            Original labels unavailable. <button onClick={() => lengthSourceRef.current?.refresh()}>Retry</button>
          </div>}
        </div>
        <div className="credit">Map source: Punjab BhuNaksha</div>
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
