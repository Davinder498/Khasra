import { useEffect, useEffectEvent, useRef } from 'react';
import type { SavedVillageMap } from '../../shared/client-api';
import type { Bounds } from '../../shared/villages';
import { createCadastralMap } from './cadastral-map';

export type FitRequest = { bounds: Bounds; parcel: boolean };

type Props = {
  id: string;
  bounds: Bounds;
  ready: boolean;
  saved: SavedVillageMap | null;
  showKaram: boolean;
  plot: string | null;
  fit: FitRequest | null;
  onTap: (lon: number, lat: number) => void;
  onReady: () => void;
  onError: () => void;
  onKaramError: (message: string) => void;
};

export function MapCanvas({ id, bounds, ready, saved, showKaram, plot, fit, onTap, onReady, onError, onKaramError }: Props) {
  const target = useRef<HTMLDivElement>(null);
  const controller = useRef<ReturnType<typeof createCadastralMap> | null>(null);
  const reportTap = useEffectEvent(onTap);
  const reportReady = useEffectEvent(onReady);
  const reportError = useEffectEvent(onError);
  const reportKaramError = useEffectEvent(onKaramError);

  useEffect(() => {
    if (!target.current) return;
    const renderer = createCadastralMap({
      target: target.current, id, bounds, saved,
      onTap: reportTap, onReady: reportReady, onError: reportError, onKaramError: reportKaramError,
    });
    controller.current = renderer;
    return () => { renderer.dispose(); controller.current = null; };
  }, [id, bounds, saved]);

  useEffect(() => { controller.current?.setKaram(showKaram); }, [showKaram, id, bounds, saved]);
  useEffect(() => { controller.current?.setPlot(plot); }, [plot, id, bounds, saved]);
  useEffect(() => {
    if (ready && fit) controller.current?.fit(fit.bounds, fit.parcel);
  }, [ready, fit]);

  return <>
    <div ref={target} className="map-canvas" role="region" tabIndex={0}
      aria-label="Cadastral map. Drag to pan. Use plus and minus to zoom." />
    {ready && <div className="zoom-controls">
      <button type="button" aria-label="Zoom in" onClick={() => controller.current?.zoom(1)}>+</button>
      <button type="button" aria-label="Zoom out" onClick={() => controller.current?.zoom(-1)}>−</button>
    </div>}
  </>;
}
