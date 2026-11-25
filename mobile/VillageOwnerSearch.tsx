import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { LiveParcel } from '../shared/client-api';
import type { FieldVillage } from '../shared/my-fields';
import { createVillageOwnerSearch, ownerCoverageMessage, ownerNameLimit, type VillageOwnerSearchState } from '../shared/village-owner-search';
import { apiBase } from './api';

function OwnerButton({ text, disabled, primary, onPress }: {
  text: string;
  disabled?: boolean;
  primary?: boolean;
  onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" disabled={disabled}
    style={[styles.button, primary && styles.primary, disabled && styles.disabled]} onPress={onPress}>
    <Text style={[styles.label, primary && styles.primaryLabel]}>{text}</Text>
  </Pressable>;
}

export function VillageOwnerSearch({ village, changeVillage, onParcel }: {
  village: FieldVillage;
  changeVillage: () => void;
  onParcel: (parcel: LiveParcel) => void;
}) {
  const [name, setName] = useState('');
  const [state, setState] = useState<VillageOwnerSearchState>({ result: null, busy: false, error: '' });
  const [search] = useState(() => createVillageOwnerSearch(apiBase, village.id, setState));
  useEffect(() => () => search.cancel(), [search]);
  const result = state.result;
  const page = result?.page;

  return <>
    <OwnerButton text={village.name + ' · ' + village.tehsil.name + ' · ' + village.district.name + '\nChange village'}
      onPress={changeVillage}/>
    <View style={styles.card}>
      <Text style={styles.label}>Owner name</Text>
      <TextInput accessibilityLabel="Owner name" style={styles.input}
        value={name} onChangeText={setName} maxLength={ownerNameLimit} placeholder="ਮਾਲਕ ਦਾ ਨਾਮ"
        autoCapitalize="none" autoCorrect={false} returnKeyType="search" onSubmitEditing={() => search.search(name)}/>
      <Text style={styles.note}>Use the spelling shown in BhuNaksha.</Text>
      <OwnerButton text="Search owners" primary disabled={state.busy} onPress={() => search.search(name)}/>
    </View>
    {state.error !== '' && <Text accessibilityLiveRegion="polite" style={styles.error}>{state.error}</Text>}
    {state.busy && <Text accessibilityLiveRegion="polite" style={styles.note}>Loading owner search…</Text>}
    {page?.available === false && <Text accessibilityLiveRegion="polite" style={styles.note}>{ownerCoverageMessage}</Text>}
    {result?.mode === 'names' && result.page.available && <>
      <Text accessibilityRole="header" style={styles.heading}>Choose a recorded name</Text>
      {result.page.items.length === 0 && <Text accessibilityLiveRegion="polite" style={styles.note}>
        No matching name in the saved BhuNaksha records for this village.
      </Text>}
      {result.page.items.map(owner => <OwnerButton key={owner.key} text={owner.fullName} disabled={state.busy}
        onPress={() => search.select(owner)}/>)}
    </>}
    {result?.mode === 'plots' && result.page.available && <>
      <OwnerButton text="← Back to names" disabled={state.busy} onPress={search.back}/>
      <Text accessibilityRole="header" style={styles.heading}>{result.owner.fullName}</Text>
      <Text style={styles.note}>{village.name} · {village.district.name}</Text>
      <Text style={styles.note}>Saved BhuNaksha records. Dates vary by parcel{page?.available && page.checkedAt
        ? ' from ' + page.checkedAt.slice(0, 10) : ''}. Confirm current ownership with the Punjab Revenue Department.</Text>
      {result.page.items.length === 0 && <Text style={styles.note}>No matching parcels in the saved records.</Text>}
      {result.page.items.map(plot => <View style={styles.card} key={plot.plotId}>
        <Text style={styles.label}>{plot.khasra ? 'Khasra ' + plot.khasra : 'Khasra not supplied'}</Text>
        {plot.records.map((entry, index) => <Text key={index} style={styles.note}>
          Recorded share {entry.share ?? 'unavailable'}{entry.khewat && ' · Khewat ' + entry.khewat}
        </Text>)}
        {plot.khasra !== '' && <OwnerButton text="View on map" disabled={state.busy} onPress={() => search.open(plot, onParcel)}/>}
      </View>)}
    </>}
    {page?.available && page.nextOffset !== null && <OwnerButton text="Show more" disabled={state.busy} onPress={search.more}/>}
  </>;
}

const styles = StyleSheet.create({
  card: { padding: 14, gap: 8, borderRadius: 10, borderWidth: 1, borderColor: '#dce8df', backgroundColor: 'white' },
  input: { minHeight: 48, padding: 10, fontSize: 16, borderRadius: 8, borderWidth: 1, borderColor: '#8fa99a', color: '#173a2a' },
  button: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8, backgroundColor: '#e6f1e7' },
  primary: { backgroundColor: '#075a37' },
  primaryLabel: { color: 'white', textAlign: 'center' },
  disabled: { opacity: 0.6 },
  heading: { fontSize: 19, fontWeight: '700', color: '#173a2a' },
  label: { fontSize: 15, fontWeight: '700', color: '#075a37' },
  note: { fontSize: 14, color: '#385b49' },
  error: { fontSize: 14, color: '#a22d23' },
});
