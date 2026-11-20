import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, SafeAreaView, StatusBar as NativeStatusBar, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Camera, Map, type CameraRef, type LngLatBounds, type StyleSpecification } from '@maplibre/maplibre-react-native';
import type { Village, VillageMap } from '../shared/villages';
import { apiBase, readApi } from './api';
import { VillagePicker } from './VillagePicker';

type SavedVillageMap = {
  type: 'FeatureCollection';
  features: { type: 'Feature'; geometry: unknown; properties: { khasra: string | null; mapAreaRaw: string | null } }[];
  metadata: { villageId: string; oldestSourceCheck: string | null; latestSourceCheck: string | null; notice: string };
};
async function readSavedMap(map: VillageMap, signal: AbortSignal): Promise<SavedVillageMap> {
  if (!map.backupMapPath) throw new Error('No saved map is available for this village.');
  const data = await readApi<SavedVillageMap>(map.backupMapPath, signal);
  if (data?.type !== 'FeatureCollection' || !Array.isArray(data.features) ||
    !data.features.length || data.features.length > 2000 ||
    data.metadata?.villageId !== map.village.id) {
    throw new Error('The saved map could not be verified.');
  }
  return data;
}

function centerTile(map: VillageMap) {
  const bounds = map.bounds!;
  const lon = (bounds[0] + bounds[2]) / 2, lat = (bounds[1] + bounds[3]) / 2;
  const z = 16, n = 2 ** z;
  const x = Math.floor((lon + 180) / 360 * n);
  const y = Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n);
  return `${apiBase}${map.tilePath!.replace('{z}', `${z}`).replace('{x}', `${x}`).replace('{y}', `${y}`)}`;
}

export default function App() {
  const camera = useRef<CameraRef>(null);
  const selectedIdRef = useRef<string | null>(null);
  const [selected, setSelected] = useState<Village | null>(null);
  const [pickerOpen, setPickerOpen] = useState(true);
  const [metadata, setMetadata] = useState<VillageMap | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'unavailable' | 'error'>('idle');
  const [error, setError] = useState('');
  const [rendered, setRendered] = useState(false);
  const [showOriginalLengths, setShowOriginalLengths] = useState(false);
  const [mapMode, setMapMode] = useState<'live' | 'saved'>('live');
  const [savedMap, setSavedMap] = useState<SavedVillageMap | null>(null);
  const [position, setPosition] = useState<[number, number] | null>(null);
  selectedIdRef.current = selected?.id ?? null;
  const current = metadata?.village.id === selected?.id ? metadata : null;
  const showingSaved = mapMode === 'saved' && savedMap !== null;
  const bounds = current?.bounds as LngLatBounds | null;
  const lengthTiles = current?.available && showOriginalLengths && !showingSaved ? current.measurementTilePath : null;
  const mapStyle = useMemo<StyleSpecification>(() => ({
    version: 8, name: 'Khasra selected village map',
    sources: showingSaved ? ({
      savedParcels: { type: 'geojson', data: savedMap },
    } as StyleSpecification['sources']) : current?.available && bounds && current.tilePath ? { punjab: {
      type: 'raster', tiles: [`${apiBase}${current.tilePath}`], tileSize: 256, minzoom: 12, maxzoom: 19,
      bounds, attribution: current.attribution,
    }, ...(lengthTiles ? { originalLengths: {
      type: 'raster', tiles: [`${apiBase}${lengthTiles}`], tileSize: 256, minzoom: 12, maxzoom: 19,
      bounds, attribution: current.attribution,
    } } : {}) } : {} as StyleSpecification['sources'],
    layers: [
      { id: 'canvas', type: 'background', paint: { 'background-color': '#f7f4ec' } },
      ...(!showingSaved && current?.available ? [{ id: 'cadastral', type: 'raster' as const, source: 'punjab', paint: { 'raster-opacity': 1 } }] : []),
      ...(lengthTiles ? [{ id: 'original-krm', type: 'raster' as const, source: 'originalLengths', paint: { 'raster-opacity': 1 } }] : []),
      ...(showingSaved ? [
        { id: 'saved-fill', type: 'fill' as const, source: 'savedParcels',
          paint: { 'fill-color': '#bdd6a7', 'fill-opacity': 0.42 } },
        { id: 'saved-outline', type: 'line' as const, source: 'savedParcels',
          paint: { 'line-color': '#386646', 'line-width': 1.4 } },
        { id: 'saved-khasra', type: 'symbol' as const, source: 'savedParcels',
          layout: { 'text-field': '{khasra}', 'text-size': 11 },
          paint: { 'text-color': '#244f35' } },
      ] : []),
    ],
  }), [current, bounds, lengthTiles, showingSaved, savedMap]);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);
    setStatus('loading'); setRendered(false); setMetadata(null); setPosition(null); setError('');
    setMapMode('live'); setSavedMap(null);
    (async () => {
      try {
        const map = await readApi<VillageMap>(`/api/villages/map?village=${selected.id}`, controller.signal);
        if (!active) return;
        setMetadata(map);
        if (!map.available || !map.bounds || !map.tilePath) { setStatus('unavailable'); return; }
        try {
          const response = await fetch(centerTile(map), { signal: controller.signal });
          if (!response.ok || !response.headers.get('content-type')?.startsWith('image/png')) {
            throw new Error('The live village map could not load.');
          }
          await response.arrayBuffer();
          if (active) setMapMode('live');
        } catch (liveError) {
          if (!map.backupMapPath || controller.signal.aborted) throw liveError;
          const saved = await readSavedMap(map, controller.signal);
          if (active) { setSavedMap(saved); setMapMode('saved'); setShowOriginalLengths(false); }
        }
        if (active) { setPosition([(map.bounds[0] + map.bounds[2]) / 2, (map.bounds[1] + map.bounds[3]) / 2]); setStatus('ready'); }
      } catch (cause) {
        if (active) { setError(cause instanceof Error && !controller.signal.aborted ? cause.message : 'The request timed out.'); setStatus('error'); }
      } finally { clearTimeout(timer); }
    })();
    return () => { active = false; controller.abort(); clearTimeout(timer); };
  }, [selected, attempt]);

  return <SafeAreaView style={styles.screen}>
    <StatusBar style="dark" />
    <View style={styles.header}>
      <View style={styles.heading}><Text style={styles.title}>Khasra</Text>
        <Pressable accessibilityRole="button" style={styles.change} onPress={() => setPickerOpen(v => !v)}><Text style={styles.fitText}>Choose village</Text></Pressable></View>
      <Text style={styles.subtitle}>{selected ? `${selected.name} · ${selected.tehsil.name}` : 'Find your village cadastral map'}</Text>
    </View>
    {pickerOpen && <VillagePicker onClose={selected ? () => setPickerOpen(false) : undefined} onSelect={village => {
      setMetadata(null); setPosition(null); setRendered(false); setStatus('loading');
      setShowOriginalLengths(false); setSavedMap(null); setMapMode('live');
      setSelected(village); setAttempt(v => v + 1); setPickerOpen(false);
    }} />}
    <View style={styles.mapFrame}>
      {status === 'ready' && current?.available && bounds && <Map key={`${selected!.id}-${attempt}-${mapMode}`} testID="village-map"
        style={StyleSheet.absoluteFill} mapStyle={mapStyle} dragPan touchZoom doubleTapZoom touchRotate={false} touchPitch={false}
        onRegionDidChange={event => setPosition(event.nativeEvent.center)}
        onDidFinishRenderingMapFully={() => setRendered(true)} onDidFailLoadingMap={() => {
          if (mapMode === 'live' && current?.backupMapPath) {
            const activeId = selected?.id;
            setStatus('loading'); setRendered(false);
            const controller = new AbortController();
            readSavedMap(current, controller.signal).then(saved => {
              if (selectedIdRef.current !== activeId) return;
              setSavedMap(saved); setMapMode('saved'); setShowOriginalLengths(false); setStatus('ready');
            }).catch(() => {
              if (selectedIdRef.current !== activeId) return;
              setError('The live map is unavailable, and a saved copy could not be loaded.');
              setStatus('error');
            });
          } else {
            setError('The cadastral map could not be displayed. Please retry.');
            setStatus('error');
          }
        }}>
        <Camera ref={camera} initialViewState={{ bounds, padding: { top: 32, right: 32, bottom: 32, left: 32 } }} minZoom={12} maxZoom={19} />
      </Map>}
      {status === 'idle' && <View style={styles.overlay}><Text style={styles.message}>Search or browse, then choose a village to open its full map.</Text></View>}
      {(status === 'loading' || (status === 'ready' && !rendered)) && <View style={styles.overlay}><ActivityIndicator size="large" color="#1e5b43" /><Text style={styles.message}>Loading live village map…</Text></View>}
      {status === 'unavailable' && <View style={styles.overlay}><Text style={styles.message}>Map not yet verified for this village</Text><Text style={styles.detail}>Choose another village from the sample directory.</Text></View>}
      {status === 'error' && <View style={styles.overlay}><Text accessibilityRole="alert" style={styles.message}>{error || 'The village map could not load.'}</Text>
        <Pressable accessibilityRole="button" style={styles.primaryButton} onPress={() => setAttempt(v => v + 1)}><Text style={styles.primaryButtonText}>Retry</Text></Pressable></View>}
      {status === 'ready' && rendered && !showingSaved && current?.measurementTilePath && <Pressable
        accessibilityRole="button" accessibilityLabel={showOriginalLengths ? 'Hide original Karam map annotations' : 'Show original Karam map annotations'}
        accessibilityState={{ selected: showOriginalLengths }} style={styles.lengthButton}
        onPress={() => setShowOriginalLengths(v => !v)}>
        <Text style={styles.fitText}>{showOriginalLengths ? 'Hide Karam labels' : 'Show Karam labels'}</Text>
      </Pressable>}
      {status === 'ready' && rendered && bounds && <Pressable accessibilityRole="button" accessibilityLabel="Fit village map" style={styles.fitButton}
        onPress={() => camera.current?.fitBounds(bounds, { padding: { top: 32, right: 32, bottom: 32, left: 32 }, duration: 350 })}><Text style={styles.fitText}>Fit map</Text></Pressable>}
    </View>
    <View style={styles.footer}>
      {position && <Text style={styles.coordinates}>Map center · {position[1].toFixed(5)}° N, {position[0].toFixed(5)}° E</Text>}
      <Text style={styles.caution}>{current?.notice ?? 'Provisional viewing map · GPS and survey accuracy unverified'}</Text>
      {showingSaved && <Text style={styles.savedNotice}>Saved cadastral map · BhuNaksha is unavailable. Khasra outlines are from Kisaan's stored database. Original Karam annotations are not backed up. Source checks: {savedMap?.metadata.oldestSourceCheck?.slice(0, 10) ?? 'unknown'} to {savedMap?.metadata.latestSourceCheck?.slice(0, 10) ?? 'unknown'}. Records may be outdated.</Text>}
      {showOriginalLengths && !showingSaved && current?.measurementTilePath && <Text style={styles.caution}>
        Original BhuNaksha LENGTH_KRM overlay · rendered labels only · not verified numeric survey dimensions
      </Text>}
      {current && <Text style={styles.attribution}>{current.attribution}</Text>}
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f7f4ec', paddingTop: Platform.OS === 'android' ? NativeStatusBar.currentHeight ?? 0 : 0 },
  header: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12 }, heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 25, fontWeight: '700', color: '#153d2c' }, subtitle: { marginTop: 4, fontSize: 14, color: '#68786b' },
  change: { padding: 12, backgroundColor: '#e2ecdf', borderRadius: 8 }, mapFrame: { flex: 1, minHeight: 140, overflow: 'hidden' },
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: '#f7f4ec', alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  message: { color: '#153d2c', textAlign: 'center', fontSize: 16, lineHeight: 24 }, detail: { color: '#68786b', textAlign: 'center', fontSize: 13 },
  primaryButton: { paddingHorizontal: 24, paddingVertical: 12, borderRadius: 8, backgroundColor: '#1e5b43' }, primaryButtonText: { color: 'white', fontWeight: '600' },
  fitButton: { position: 'absolute', bottom: 16, right: 16, paddingVertical: 12, paddingHorizontal: 18, borderRadius: 8, backgroundColor: '#fffdf8', elevation: 3 },
  lengthButton: { position: 'absolute', top: 16, left: 16, paddingVertical: 12, paddingHorizontal: 15, borderRadius: 8, backgroundColor: '#fffdf8', elevation: 3 },
  fitText: { color: '#1e5b43', fontWeight: '600' }, footer: { paddingHorizontal: 16, paddingVertical: 10, gap: 4 },
  coordinates: { color: '#153d2c', fontSize: 12, fontVariant: ['tabular-nums'] },
  savedNotice: { color: '#6f4b17', fontSize: 12, lineHeight: 17, fontWeight: '600' }, caution: { color: '#6f5944', fontSize: 11, lineHeight: 16 }, attribution: { color: '#69786d', fontSize: 11 },
});
