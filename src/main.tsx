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

    const view = new View({ projection: 'EPSG:3857' });
    const map = new Map({
      target: target.current,
      layers: [new ImageLayer({ source })],
      view,
    });
    view.fit(villageExtent, { size: map.getSize(), padding: [24, 24, 24, 24] });
    const resize = new ResizeObserver(() => map.updateSize());
    resize.observe(target.current);
    return () => {
      resize.disconnect();
      sourceRef.current = null;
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
        <div className="credit">Map source: Punjab BhuNaksha</div>
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
