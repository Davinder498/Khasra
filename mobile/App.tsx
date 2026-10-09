import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, SafeAreaView, StatusBar as NativeStatusBar, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Camera, Map, type CameraRef, type LngLatBounds, type StyleSpecification } from '@maplibre/maplibre-react-native';

// Android emulator traffic reaches local Netlify Dev through 10.0.2.2.
// Release builds use the fixed Khasra host. No Punjab URL or WMS option comes from the device.
const apiBase = __DEV__
  ? Platform.OS === 'android' ? 'http://10.0.2.2:8888' : 'http://localhost:8888'
  : 'https://khasra.netlify.app';
const bounds: LngLatBounds = [75.17184189347017, 31.956417233638447, 75.18793049251077, 31.97068918680263];
const center: [number, number] = [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2];
const sourceAttribution = 'Punjab BhuNaksha · Provisional viewing map';

function centerTile() {
  const z = 16;
  const x = Math.floor((center[0] + 180) / 360 * 2 ** z);
  const latitude = center[1] * Math.PI / 180;
  const y = Math.floor((1 - Math.asinh(Math.tan(latitude)) / Math.PI) / 2 * 2 ** z);
  return `${apiBase}/api/punjab/mobile-tiles?z=${z}&x=${x}&y=${y}`;
}

export default function App() {
  const camera = useRef<CameraRef>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [rendered, setRendered] = useState(false);
  const [position, setPosition] = useState<[number, number]>(center);
  const mapStyle = useMemo<StyleSpecification>(() => ({
    version: 8,
    name: 'Khasra village map',
    sources: { punjab: {
      type: 'raster', tiles: [`${apiBase}/api/punjab/mobile-tiles?z={z}&x={x}&y={y}`],
      tileSize: 256, minzoom: 12, maxzoom: 19, bounds, attribution: sourceAttribution,
    } },
    layers: [
      { id: 'canvas', type: 'background', paint: { 'background-color': '#f7f4ec' } },
      { id: 'cadastral', type: 'raster', source: 'punjab', paint: { 'raster-opacity': 1 } },
    ],
  }), [attempt]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    setStatus('loading');
    setRendered(false);
    fetch(centerTile(), { signal: controller.signal })
      .then(response => {
        if (!response.ok || !response.headers.get('content-type')?.startsWith('image/png')) throw new Error('Map unavailable');
        if (active) setStatus('ready');
      })
      .catch(() => { if (active) setStatus('error'); })
      .finally(() => clearTimeout(timer));
    return () => { active = false; controller.abort(); clearTimeout(timer); };
  }, [attempt]);

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <Text style={styles.title}>Khasra</Text>
        <Text style={styles.subtitle}>Punjab cadastral village map</Text>
      </View>
      <View style={styles.mapFrame}>
        {status === 'ready' && (
          <Map key={attempt} testID="village-map" style={StyleSheet.absoluteFill} mapStyle={mapStyle}
            dragPan touchZoom doubleTapZoom touchRotate={false} touchPitch={false}
            onRegionDidChange={event => setPosition(event.nativeEvent.center)}
            onDidFinishRenderingMapFully={() => setRendered(true)}
            onDidFailLoadingMap={() => setStatus('error')}>
            <Camera ref={camera} initialViewState={{ bounds, padding: { top: 32, right: 32, bottom: 32, left: 32 } }} minZoom={12} maxZoom={19} />
          </Map>
        )}
        {(status === 'loading' || (status === 'ready' && !rendered)) && (
          <View style={styles.overlay}><ActivityIndicator size="large" color="#1e5b43" /><Text style={styles.message}>Loading live village map…</Text></View>
        )}
        {status === 'error' && (
          <View style={styles.overlay}>
            <Text style={styles.message}>The village map could not load.</Text>
            <Pressable accessibilityRole="button" style={styles.primaryButton} onPress={() => setAttempt(value => value + 1)}><Text style={styles.primaryButtonText}>Retry</Text></Pressable>
          </View>
        )}
        {status === 'ready' && rendered && (
          <Pressable accessibilityRole="button" accessibilityLabel="Fit village map" style={styles.fitButton}
            onPress={() => camera.current?.fitBounds(bounds, { padding: { top: 32, right: 32, bottom: 32, left: 32 }, duration: 350 })}>
            <Text style={styles.fitText}>Fit map</Text>
          </Pressable>
        )}
      </View>
      <View style={styles.footer}>
        <Text style={styles.coordinates}>Map center · {position[1].toFixed(5)}° N, {position[0].toFixed(5)}° E</Text>
        <Text style={styles.caution}>Geographic display only · location accuracy unverified</Text>
        <Text style={styles.attribution}>{sourceAttribution}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f7f4ec', paddingTop: Platform.OS === 'android' ? NativeStatusBar.currentHeight ?? 0 : 0 },
  header: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 14 },
  title: { color: '#153d2c', fontSize: 29, fontWeight: '700' },
  subtitle: { color: '#55685d', marginTop: 2, fontSize: 14 },
  mapFrame: { flex: 1, marginHorizontal: 12, borderRadius: 12, overflow: 'hidden', backgroundColor: '#eee6d6' },
  overlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f7f4ec' },
  message: { color: '#153d2c', fontSize: 16, marginTop: 14, textAlign: 'center' },
  primaryButton: { backgroundColor: '#1e5b43', borderRadius: 8, paddingHorizontal: 26, paddingVertical: 12, marginTop: 20 },
  primaryButtonText: { color: 'white', fontSize: 16, fontWeight: '600' },
  fitButton: { position: 'absolute', right: 14, bottom: 14, backgroundColor: '#fff', paddingHorizontal: 15, paddingVertical: 12, borderRadius: 8, elevation: 3 },
  fitText: { color: '#153d2c', fontSize: 15, fontWeight: '600' },
  footer: { paddingHorizontal: 20, paddingVertical: 12, gap: 3 },
  coordinates: { color: '#153d2c', fontSize: 13, fontVariant: ['tabular-nums'] },
  caution: { color: '#6f5944', fontSize: 12 },
  attribution: { color: '#69786d', fontSize: 11 },
});
