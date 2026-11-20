import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Map from 'ol/Map.js';
import View from 'ol/View.js';
import ImageLayer from 'ol/layer/Image.js';
import ImageWMS from 'ol/source/ImageWMS.js';
import { villageExtent, villageWmsParams, wmsPath } from './punjab/config';
import 'ol/ol.css';
import './style.css';

function App() {
  const target = useRef<HTMLDivElement>(null);
  const sourceRef = useRef<ImageWMS | null>(null);
  const lengthsRef = useRef<ImageLayer<ImageWMS> | null>(null);
  const lengthSourceRef = useRef<ImageWMS | null>(null);
  const [showLengths, setShowLengths] = useState(false);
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
    source.on('imageloaderror', () => setStatus('error'));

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
    const view = new View({ projection: 'EPSG:3857' });
    const map = new Map({
      target: target.current,
      layers: [new ImageLayer({ source }), lengthsLayer],
      view,
    });
    view.fit(villageExtent, { size: map.getSize(), padding: [24, 24, 24, 24] });
    const resize = new ResizeObserver(() => map.updateSize());
    resize.observe(target.current);
    return () => {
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
            <span>The Punjab map could not be loaded. Please try again.</span>
            <button onClick={() => sourceRef.current?.refresh()}>Retry</button>
          </div>
        )}
        <div className="map-tools">
          <button type="button" aria-pressed={showLengths} onClick={() => {
            const next = !showLengths;
            lengthsRef.current?.setVisible(next);
            setShowLengths(next);
            if (!next) setLengthStatus('idle');
          }}>
            {showLengths ? 'Hide Karam labels' : 'Show Karam labels'}
          </button>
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
