import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { BrowseResults, Village, VillageResults } from '../shared/villages';
import { coverageNotice } from '../shared/villages';
import { readApi } from './api';

export function VillagePicker({ onSelect, onClose }: { onSelect: (v: Village) => void; onClose?: () => void }) {
  const [mode, setMode] = useState<'search' | 'browse'>('search');
  const [text, setText] = useState('');
  const [district, setDistrict] = useState<{ code: string; name: string } | null>(null);
  const [tehsil, setTehsil] = useState<{ code: string; name: string } | null>(null);
  const [villages, setVillages] = useState<Village[]>([]);
  const [items, setItems] = useState<BrowseResults['items']>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const q = text.normalize('NFC').trim();

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setVillages([]); setItems([]); setError('');
    if (mode === 'search' && q.length < 2) { setStatus('idle'); return () => controller.abort(); }
    setStatus('loading');
    let deadline: ReturnType<typeof setTimeout> | undefined;
    const debounce = setTimeout(async () => {
      deadline = setTimeout(() => controller.abort(), 12_000);
      try {
        if (mode === 'search') {
          const result = await readApi<VillageResults>(`/api/villages?q=${encodeURIComponent(q)}`, controller.signal);
          if (active) { setVillages(result.villages); setStatus('ready'); }
        } else {
          const params = new URLSearchParams();
          if (district) params.set('district', district.code);
          if (tehsil) params.set('tehsil', tehsil.code);
          const result = await readApi<BrowseResults>(`/api/villages/browse?${params}`, controller.signal);
          if (active) { setVillages(result.villages); setItems(result.items); setStatus('ready'); }
        }
      } catch (cause) {
        if (active) { setError(controller.signal.aborted ? 'The request timed out. Please retry.' : cause instanceof Error ? cause.message : 'Could not load villages.'); setStatus('error'); }
      } finally { clearTimeout(deadline); }
    }, mode === 'search' ? 300 : 0);
    return () => { active = false; clearTimeout(debounce); clearTimeout(deadline); controller.abort(); };
  }, [mode, q, district, tehsil, attempt]);

  return <View style={styles.panel}>
    <View style={styles.tabs}>
      {(['search', 'browse'] as const).map(tab => <Pressable key={tab} accessibilityRole="button"
        accessibilityState={{ selected: mode === tab }} style={[styles.tab, mode === tab && styles.active]}
        onPress={() => setMode(tab)}><Text style={styles.tabText}>{tab === 'search' ? 'Search villages' : 'Select location'}</Text></Pressable>)}
      {onClose && <Pressable accessibilityRole="button" accessibilityLabel="Close village picker" style={styles.close} onPress={onClose}><Text>Close</Text></Pressable>}
    </View>
    {mode === 'search' ? <TextInput accessibilityLabel="Search village by Punjabi name, English alias or code"
      style={styles.input} value={text} onChangeText={setText} maxLength={80} autoCorrect={false}
      placeholder="ਪਿੰਡ ਦਾ ਨਾਮ / village name or code" placeholderTextColor="#687369" /> :
      <View style={styles.breadcrumb}>
        <Pressable accessibilityRole="button" onPress={() => { setDistrict(null); setTehsil(null); }}><Text style={styles.link}>Districts</Text></Pressable>
        {district && <Pressable accessibilityRole="button" onPress={() => setTehsil(null)}><Text style={styles.link}> / {district.name}</Text></Pressable>}
        {tehsil && <Text style={styles.context}> / {tehsil.name}</Text>}
      </View>}
    <Text style={styles.coverage}>{coverageNotice}</Text>
    <ScrollView style={styles.results} keyboardShouldPersistTaps="handled">
      {status === 'idle' && <Text style={styles.message}>Enter at least two characters to search, or choose Select location to browse districts.</Text>}
      {status === 'loading' && <View style={styles.loading}><ActivityIndicator color="#1e5b43" /><Text style={styles.message}>Loading villages…</Text></View>}
      {status === 'error' && <View><Text accessibilityRole="alert" style={styles.message}>{error}</Text>
        <Pressable accessibilityRole="button" style={styles.retry} onPress={() => setAttempt(v => v + 1)}><Text style={styles.link}>Retry</Text></Pressable></View>}
      {status === 'ready' && items.length === 0 && villages.length === 0 && <Text style={styles.message}>No matching village found. Try the original Punjabi spelling, village code or district.</Text>}
      {status === 'ready' && items.map(item => <Pressable key={item.code} accessibilityRole="button" style={styles.row}
        onPress={() => district ? setTehsil(item) : setDistrict(item)}><Text style={styles.name}>{item.name}</Text><Text style={styles.context}>{item.code} · {district ? 'Tehsil' : 'District'} →</Text></Pressable>)}
      {status === 'ready' && villages.map(village => <Pressable key={village.id} accessibilityRole="button"
        accessibilityLabel={`${village.name}, ${village.district.name}, ${village.tehsil.name}, ${village.code}`}
        style={styles.row} onPress={() => onSelect(village)}>
        <Text style={styles.name}>{village.name}</Text>
        {village.aliases.length > 0 && <Text style={styles.alias}>{village.aliases.map(a => a.name).join(' · ')} · search alias</Text>}
        <Text style={styles.context}>{village.district.name} ({village.district.code}) · {village.tehsil.name} ({village.tehsil.code})</Text>
        <Text style={styles.context}>{village.kanungo.name} / {village.patwar.name} · {village.code}</Text>
        {village.mapStatus !== 'raster_verified' && <Text style={styles.unavailable}>Village found · Live map not yet verified</Text>}
      </Pressable>)}
      {villages.length === 20 && <Text style={styles.message}>Showing the first 20 matches. Refine your search.</Text>}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  panel: { flex: 1, backgroundColor: '#fffdf8', padding: 14, borderBottomWidth: 1, borderColor: '#d6ded2' },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  tab: { paddingHorizontal: 10, paddingVertical: 12, borderRadius: 8 }, active: { backgroundColor: '#e2ecdf' },
  tabText: { color: '#194c37', fontWeight: '600' }, close: { marginLeft: 'auto', paddingVertical: 12, paddingHorizontal: 6 },
  input: { minHeight: 48, borderWidth: 1, borderColor: '#a5b6a4', borderRadius: 8, paddingHorizontal: 12, marginTop: 10, color: '#153d2c', fontSize: 16 },
  breadcrumb: { flexDirection: 'row', flexWrap: 'wrap', paddingVertical: 12, alignItems: 'center' },
  link: { color: '#1e5b43', fontWeight: '600' }, coverage: { fontSize: 11, lineHeight: 16, color: '#687369', marginVertical: 8 },
  results: { flex: 1 }, loading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  message: { color: '#526353', paddingVertical: 12, lineHeight: 20 }, retry: { paddingVertical: 12 },
  row: { paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#d6ded2', gap: 4 },
  name: { color: '#153d2c', fontSize: 18, fontWeight: '600' }, alias: { fontSize: 12, color: '#435a47' },
  context: { color: '#687369', fontSize: 12, lineHeight: 18 }, unavailable: { fontSize: 12, color: '#8a5b26' },
});
