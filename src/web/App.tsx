import { homeCards } from '../../shared/home-cards';
import khasraArt from '../../shared/art/khasra.png';
import mapArt from '../../shared/art/map.png';
import searchArt from '../../shared/art/search.png';
import ownerArt from '../../shared/art/owner.png';
import fieldsArt from '../../shared/art/fields.png';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  readSavedMapAt, type KhasraMatch, type KhasraMatches, type LiveParcel, type SavedVillageMap,
} from '../../shared/client-api';
import { searchSavedKhasra, findSavedParcelAt, type SavedMapFeature } from '../../shared/saved-map';
import type { KaramAvailability, VillageMap } from '../../shared/villages';
import { apiPath, errorMessage, readApi } from './api';
import { MapCanvas, type FitRequest } from './MapCanvas';
import { Action, dateOnly, ParcelDetails } from './ParcelDetails';
import { fieldKey, loadFields, makeSavedField, readSavedFieldAt, updateFields, type FieldVillage, type SavedField } from '../../shared/my-fields';
import { MyFields, fieldStorage } from './MyFields';
import { VillageOwnerSearch } from './VillageOwnerSearch';
import { VillagePicker } from './VillagePicker';

const cardIcons = { map: mapArt, search: searchArt, owner: ownerArt, fields: fieldsArt };

type Screen = 'home' | 'villages' | 'map' | 'search' | 'parcel' | 'owner' | 'owner-villages' | 'search-villages' | 'fields';
type MapLoad =
  | { phase: 'loading' | 'unavailable' }
  | { phase: 'error'; message: string }
  | { phase: 'live'; metadata: VillageMap }
  | { phase: 'saved'; metadata: VillageMap; saved: SavedVillageMap };
type Lookup = { status: 'idle' | 'loading' | 'ready' | 'no_hit' } | { status: 'error'; message: string };

export function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [selected, setSelected] = useState<FieldVillage | null>(null);
  const [ownerVillage, setOwnerVillage] = useState<FieldVillage | null>(null);
  const villageForOwner = ownerVillage ?? selected;
  const [attempt, setAttempt] = useState(0);
  const [mapLoad, setMapLoad] = useState<MapLoad>({ phase: 'loading' });
  const [rendered, setRendered] = useState(false);
  const [fit, setFit] = useState<FitRequest | null>(null);
  const [karamAvailable, setKaramAvailable] = useState(false);
  const [showKaram, setShowKaram] = useState(true);
  const [karamError, setKaramError] = useState('');
  const [savedSelection, setSavedSelection] = useState<SavedMapFeature['properties'] | null>(null);
  const [parcel, setParcel] = useState<LiveParcel | null>(null);
  const [parcelInitialTab, setParcelInitialTab] = useState<'details' | 'owners'>('details');
  const [lookup, setLookup] = useState<Lookup>({ status: 'idle' });
  const [khasra, setKhasra] = useState('');
  const [matches, setMatches] = useState<KhasraMatch[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [myFields, setMyFields] = useState(() => loadFields(fieldStorage));
  const savedField = parcel && myFields.fields.find(field =>
    fieldKey(field.village.id, field.plotId) === fieldKey(parcel.villageId, parcel.plotId));
  const lookupController = useRef<AbortController | null>(null);
  const savedController = useRef<AbortController | null>(null);
  const mapMetadata = mapLoad.phase === 'live' || mapLoad.phase === 'saved' ? mapLoad.metadata : null;
  const saved = mapLoad.phase === 'saved' ? mapLoad.saved : null;
  const mapReady = rendered && Boolean(mapMetadata?.bounds);
  const findingParcel = mapReady && !saved && lookup.status === 'loading';
  const parcelResult = mapReady && !saved && lookup.status === 'ready' ? parcel : null;
  const villageId = selected?.id;

  useEffect(() => {
    if (!villageId) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]);
    void readApi<VillageMap>(apiPath('/api/villages/map', { village: villageId }), signal)
      .then(metadata => {
        if (signal.aborted) return;
        if (metadata.village?.id !== villageId) throw new Error('The map response did not match the selected village.');
        const available = metadata.available && metadata.bounds && metadata.tilePath;
        setKaramAvailable(Boolean(available && metadata.measurementTilePath));
        setMapLoad(available ? { phase: 'live', metadata } : { phase: 'unavailable' });
      })
      .catch(error => {
        if (!controller.signal.aborted) setMapLoad({
          phase: 'error',
          message: signal.aborted ? 'The map request timed out.' : errorMessage(error, 'Unable to load the map.'),
        });
      });
    return () => controller.abort();
  }, [villageId, attempt]);

  useEffect(() => {
    if (!villageId || mapLoad.phase !== 'live' || !rendered || karamAvailable) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]);
    void readApi<KaramAvailability>(apiPath('/api/villages/karam', { village: villageId }), signal)
      .then(result => {
        if (!signal.aborted && result.available && result.measurementTilePath) setKaramAvailable(true);
      }).catch(() => { /* Optional source imagery never blocks the live map. */ });
    return () => controller.abort();
  }, [villageId, mapLoad.phase, rendered, karamAvailable]);

  useEffect(() => () => {
    lookupController.current?.abort();
    savedController.current?.abort();
  }, []);

  function navigate(next: Screen) {
    if (next === screen) return;
    lookupController.current?.abort();
    setLookup({ status: 'idle' });
    setScreen(next);
  }

  function startMap() {
    savedController.current?.abort();
    setMapLoad({ phase: 'loading' });
    setRendered(false);
    setKaramAvailable(false);
    setKaramError('');
    setSavedSelection(null);
    setFit(null);
    setAttempt(value => value + 1);
  }

  function selectVillage(village: FieldVillage, restored?: LiveParcel) {
    setSelected(village);
    setOwnerVillage(null);
    setParcel(restored ?? null);
    setMatches([]);
    setKhasra('');
    startMap();
    navigate('map');
    if (restored) {
      setLookup({ status: 'ready' });
      if (restored.bounds) setFit({ bounds: restored.bounds, parcel: true });
    }
  }

  function saveField(label: string) {
    if (!selected || !parcel) return false;
    try {
      const fields = updateFields(fieldStorage, makeSavedField(selected, parcel, label), 'save');
      setMyFields({ fields, error: '' });
      return true;
    } catch {
      return false;
    }
  }

  function removeField(field: SavedField) {
    setLookup({ status: 'idle' });
    try {
      setMyFields({ fields: updateFields(fieldStorage, field, 'remove'), error: '' });
    } catch {
      setMyFields(previous => ({ ...previous, error: 'This field could not be removed. Please retry.' }));
    }
  }

  function openField(field: SavedField) {
    if (lookup.status === 'loading') return;
    void lookupParcel(async signal => {
      const found = await readSavedFieldAt('', field, signal);
      if (!signal.aborted) selectVillage(field.village, found);
    });
  }

  function back() {
    if (screen === 'owner-villages') navigate('owner');
    else if (screen === 'parcel') navigate('map');
    else if (screen === 'villages' && selected) navigate('map');
    else navigate('home');
  }

  function showMap(centerParcel = false, karam = false) {
    if (centerParcel && parcel?.bounds) setFit({ bounds: parcel.bounds, parcel: true });
    if (karam && karamAvailable) setShowKaram(true);
    navigate(selected ? 'map' : 'villages');
  }

  function showSearch() {
    navigate(selected ? 'search' : 'search-villages');
  }

  function selectParcel(found: LiveParcel, details: boolean) {
    if (found.villageId !== villageId) throw new Error('The parcel response did not match the selected village.');
    setParcel(found);
    setLookup({ status: 'ready' });
    setRecent(previous => [found.khasra, ...previous.filter(item => item !== found.khasra)].slice(0, 8));
    if (found.bounds) setFit({ bounds: found.bounds, parcel: true });
    if (details) {
      setParcelInitialTab('details');
      setScreen('parcel');
    }
  }

  async function lookupParcel(task: (signal: AbortSignal) => Promise<void>) {
    lookupController.current?.abort();
    const controller = new AbortController();
    lookupController.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]);
    setLookup({ status: 'loading' });
    try {
      await task(signal);
    } catch (error) {
      if (!controller.signal.aborted) setLookup({
        status: 'error',
        message: signal.aborted ? 'The parcel request timed out. Please retry.' : errorMessage(error, 'Could not load parcel details.'),
      });
    }
  }

  function findAt(lon: number, lat: number) {
    if (!villageId || screen !== 'map') return;
    if (saved) {
      setSavedSelection(findSavedParcelAt(saved.features, lon, lat));
      return;
    }
    setParcel(null);
    const bounds = mapMetadata?.bounds;
    if (!bounds || lon < bounds[0] || lon > bounds[2] || lat < bounds[1] || lat > bounds[3]) {
      lookupController.current?.abort();
      setLookup({ status: 'no_hit' });
      return;
    }
    void lookupParcel(async signal => {
      const result = await readApi<LiveParcel | { status: 'no_parcel' }>(apiPath('/api/punjab/parcel-at', {
        village: villageId, lon: lon.toFixed(7), lat: lat.toFixed(7),
      }), signal);
      if (signal.aborted) return;
      if ('status' in result) setLookup({ status: 'no_hit' });
      else selectParcel(result, false);
    });
  }

  async function getDetails(match: KhasraMatch, signal: AbortSignal) {
    if (!villageId) return;
    if (saved) {
      const found = saved.features.find(feature => feature.properties.sourcePlotId === match.plotId);
      if (found) { setSavedSelection(found.properties); navigate('map'); }
      return;
    }
    const result = await readApi<LiveParcel>(apiPath('/api/punjab/parcel-detail', { village: villageId, ...match }), signal);
    if (!signal.aborted) selectParcel(result, true);
  }

  function searchKhasra(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!villageId || lookup.status === 'loading') return;
    const query = khasra.trim();
    setMatches([]);
    if (!query) {
      setLookup({ status: 'error', message: 'Enter a khasra number.' });
      return;
    }
    void lookupParcel(async signal => {
      if (saved) {
        const results = searchSavedKhasra(saved.features, query);
        setMatches(results);
        if (results.length === 1) await getDetails(results[0], signal);
        else setLookup({ status: results.length ? 'ready' : 'no_hit' });
        return;
      }
      const data = await readApi<KhasraMatches>(apiPath('/api/punjab/parcel-search', {
        village: villageId, khasra: query,
      }), signal);
      if (signal.aborted) return;
      setMatches(data.results);
      if (data.results.length === 1) await getDetails(data.results[0], signal);
      else setLookup({ status: data.results.length ? 'ready' : 'no_hit' });
    });
  }

  function onMapError() {
    if (mapLoad.phase !== 'live') return;
    setRendered(false);
    if (!mapLoad.metadata.backupMapPath) {
      setMapLoad({ phase: 'error', message: 'Could not render the cadastral map.' });
      return;
    }
    const metadata = mapLoad.metadata;
    const controller = new AbortController();
    savedController.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]);
    setMapLoad({ phase: 'loading' });
    void readSavedMapAt('', metadata, signal).then(data => {
      if (signal.aborted) return;
      setMapLoad({ phase: 'saved', metadata, saved: data });
    }).catch(() => {
      if (!controller.signal.aborted) setMapLoad({
        phase: 'error', message: 'Live map unavailable. The emergency copy could not be loaded.',
      });
    });
  }

  const ownerParcel = parcel?.villageId === villageForOwner?.id ? parcel : null;
  const villageContext = selected ? `${selected.tehsil.name} · ${selected.district.name}` : '';
  const title = {
    home: 'Khasra', villages: 'Select location', 'search-villages': 'Choose village', map: selected?.name ?? 'Village map',
    search: 'Search by khasra', parcel: `Khasra ${parcel?.khasra ?? ''}`, owner: 'Search by owner', 'owner-villages': 'Choose village', fields: 'My Fields · ਮੇਰੇ ਖੇਤ',
  }[screen];

  return <div className="app">
    {screen !== 'home' && <header className="page-header">
      <button type="button" className="back" aria-label="Go back" onClick={back}>‹</button>
      {screen === 'map' && <img className="map-brand" src={khasraArt} alt="Khasra" />}
      <div className="page-heading"><h1>{title}</h1>
        {(screen === 'map' || screen === 'parcel') && <p>{villageContext}</p>}
      </div>
      {(screen === 'map' || screen === 'search') &&
        <button type="button" className="village-change" onClick={() => navigate('villages')}>Village ▾</button>}
    </header>}

    {screen === 'home' && <main className="scroll-page home">
      <header className="brand-header"><img src={khasraArt} alt="Khasra" /></header>
      <section className="home-hero"><h1>Punjab land records</h1></section>
      <div className="home-actions">
        {homeCards.map(card => <button className="home-card" key={card.id} type="button"
          onClick={() => {
            if (card.id === 'map') navigate('villages');
            else if (card.id === 'search') showSearch();
            else navigate(card.id);
          }}>
          <img src={cardIcons[card.id]} alt="" />
          <span><strong>{card.title}</strong><small>{card.detail}</small></span>
          <span aria-hidden="true" className="chevron">›</span>
        </button>)}
        <p className="small-notice home-note">Live source: Punjab BhuNaksha. Information is provisional. Check official revenue records for legal purposes.</p>
      </div>
    </main>}

    {screen === 'fields' && <MyFields fields={myFields.fields}
      error={lookup.status === 'error' ? lookup.message : myFields.error}
      opening={lookup.status === 'loading'} open={openField} remove={removeField} find={() => navigate('villages')} />}

    {(screen === 'villages' || screen === 'search-villages' || screen === 'owner-villages') &&
      <VillagePicker onClose={back} onSelect={village => {
        if (screen === 'owner-villages') {
          setOwnerVillage(village);
          navigate('owner');
        } else {
          selectVillage(village);
          if (screen === 'search-villages') navigate('search');
        }
      }} />}

    {selected && <main className="map-page" hidden={screen !== 'map'}>
      <div className="map-tabs"><span>{saved ? 'Saved village map' : 'Cadastral map'}</span><span>Satellite · later</span></div>
      <div className="map-area">
        {mapMetadata?.bounds && <MapCanvas key={`${attempt}:${mapLoad.phase}`}
          id={selected.id} bounds={mapMetadata.bounds} ready={mapReady} saved={saved}
          showKaram={mapReady && (saved ? Boolean(saved.calculatedLabels) : karamAvailable) && showKaram} plot={parcel?.plotId ?? null} fit={screen === 'map' ? fit : null}
          onTap={findAt} onReady={() => setRendered(true)} onError={onMapError} onKaramError={setKaramError} />}
        {(mapLoad.phase === 'loading' || (mapMetadata && !mapReady)) &&
          <div className="map-overlay" role="status"><span className="spinner" aria-hidden="true" />
            <p>Loading {saved ? 'saved' : 'live BhuNaksha'} cadastral map…</p></div>}
        {mapLoad.phase === 'unavailable' && <div className="map-overlay">
          <h2>Live map unavailable</h2>
          <p className="muted">Punjab BhuNaksha did not provide a usable cadastral map for this village. The village remains in the directory.</p>
          <button type="button" className="main-button" onClick={() => navigate('villages')}>Choose village</button>
        </div>}
        {mapLoad.phase === 'error' && <div className="map-overlay">
          <p role="alert">{mapLoad.message}</p>
          <button type="button" className="main-button" onClick={startMap}>Retry live map</button>
        </div>}
        {mapReady && <>
          <div className="map-tools">
            {(saved ? saved.calculatedLabels : karamAvailable) && <button type="button" className="pill" aria-pressed={showKaram}
              onClick={() => setShowKaram(value => !value)}>{saved ? 'Calculated Karam' : showKaram ? '✓ Karam labels' : 'Show Karam labels'}</button>}
            <button type="button" className="pill fit-map" onClick={() => {
              if (mapMetadata?.bounds) setFit({ bounds: mapMetadata.bounds, parcel: false });
            }}>Fit map</button>
            {karamError && <p className="karam-error" role="status">{karamError}</p>}
          </div>
          {!findingParcel && !parcelResult && <div className="selection-panel">
            {saved ? <>
              <p className="backup-notice">{saved.calculatedLabels ? 'Calculated from saved parcel boundaries.' : 'Calculated Karam unavailable.'} Original Bhunaksha markings appear on the live map where available.</p>
              {savedSelection ? <>
                <h2>Khasra {savedSelection.khasra || 'Not recorded by source'}</h2>
                <p className="muted">Saved map area: {savedSelection.mapAreaRaw ?? 'Not available'} (source units unverified)</p>
              </> : <p className="muted">Tap a saved parcel to see its recorded khasra and map area.</p>}
              <p className="backup-notice">Source checks: {dateOnly(saved.metadata.oldestSourceCheck)}–{dateOnly(saved.metadata.latestSourceCheck)}. Saved copy may be outdated. Verify official records.</p>
            </> : <>
                <h2>Tap a parcel on the map</h2>
                <p className="muted" aria-live="polite">{lookup.status === 'no_hit' ? 'No parcel found at that point.'
                  : lookup.status === 'error' ? lookup.message : 'Tap inside a field to view its live information.'}</p>
                <button type="button" className="text-button inline-search" onClick={showSearch}>⌕ Search a khasra number</button>
              </>}
          </div>}
          {(findingParcel || parcelResult) && <div className="parcel-lookup-overlay">
            {parcelResult ? <section className="parcel-lookup-card parcel-result-card" aria-labelledby="parcel-result-title">
              <button type="button" className="parcel-result-close" aria-label="Close parcel summary"
                onClick={() => setLookup({ status: 'idle' })}>×</button>
              <h2 id="parcel-result-title" aria-live="polite">Khasra {parcelResult.khasra}</h2>
              <p className="muted">Area from BhuNaksha: {parcelResult.areaRaw ?? 'Not available'} (source units not confirmed)</p>
              <button type="button" className="main-button" onClick={() => {
                setParcelInitialTab('details');
                navigate('parcel');
              }}>View parcel details →</button>
            </section> : <div className="parcel-lookup-card" role="status">
              <span className="spinner" aria-hidden="true" />
              <p>Finding parcel from BhuNaksha…</p>
            </div>}
          </div>}
        </>}
      </div>
      <p className="map-source">{saved ? 'Kisaan saved source copy' : 'Live: Punjab BhuNaksha'} · Cadastral viewing only. Not a legal boundary survey.</p>
    </main>}

    {screen === 'search' && <main className="scroll-page">
      <div className="content-width search-content">
        <p className="section-label">Selected village</p>
        <button type="button" className="selection-box" onClick={() => navigate('search-villages')}>
          {selected ? `${selected.name} · ${selected.district.name}` : 'Choose district and village'} <span aria-hidden="true">⌄</span>
        </button>
        <form onSubmit={searchKhasra}>
          <label className="section-label" htmlFor="khasra">Khasra number</label>
          <input id="khasra" className="text-input" placeholder="For example 10//21" maxLength={100}
            value={khasra} onChange={event => setKhasra(event.target.value)} autoComplete="off" spellCheck={false} />
          <button type="submit" className="main-button" disabled={!selected || lookup.status === 'loading'}>
            {lookup.status === 'loading' ? 'Searching live source…' : '⌕ Search khasra'}</button>
        </form>
        {lookup.status === 'no_hit' && <p className="muted" role="status">No matching khasra found in the {saved ? 'saved' : 'live'} village map.</p>}
        {lookup.status === 'error' && <p className="error-text" role="alert">{lookup.message}</p>}
        {matches.length > 0 && <section className="results-group">
          <h2>{matches.length} matching parcel{matches.length === 1 ? '' : 's'}</h2>
          {matches.map(match => <Action key={match.plotId} icon="🗺️" title={`Khasra ${match.khasra}`}
            sub={`${selected?.name} · ${saved ? 'Saved parcel ' + match.plotId : 'BhuNaksha live record'}`} onClick={() => void lookupParcel(signal => getDetails(match, signal))} />)}
          <p className="small-notice">Repeated khasra labels are shown separately where the source supplies different parcel IDs.</p>
        </section>}
        {recent.length > 0 && <section className="results-group">
          <h2>Recent khasras this session</h2>
          <div className="chips recent-chips">{recent.map(item => <button key={item} type="button"
            onClick={() => { lookupController.current?.abort(); setKhasra(item); setMatches([]); setLookup({ status: 'idle' }); }}>{item}</button>)}</div>
        </section>}
      </div>
    </main>}

    {screen === 'parcel' && parcel && <ParcelDetails key={fieldKey(parcel.villageId, parcel.plotId)} parcel={parcel}
      initialTab={parcelInitialTab} hasKaram={karamAvailable} onMap={karam => showMap(true, karam)}
      savedField={savedField || undefined} saveField={saveField} openFields={() => navigate('fields')} />}

    {screen === 'owner' && <main className="scroll-page">
      <div className="content-width search-content">
        {villageForOwner ? <VillageOwnerSearch key={villageForOwner.id} village={villageForOwner}
          changeVillage={() => navigate('owner-villages')}
          onParcel={found => selectVillage(villageForOwner, found)} />
          : <button type="button" className="main-button" onClick={() => navigate('owner-villages')}>Choose a village</button>}
        {ownerParcel && <button type="button" className="secondary-button" onClick={() => {
          setParcelInitialTab('owners');
          navigate('parcel');
        }}>Open ownership for Khasra {ownerParcel.khasra}</button>}
      </div>
    </main>}

    {screen !== 'home' && screen !== 'villages' && screen !== 'search-villages' && screen !== 'owner-villages' && <nav className="nav-bar" aria-label="Main navigation">
      {([
        { id: 'home', label: 'Home', icon: '⌂' }, { id: 'map', label: 'Map', icon: '▱' },
        { id: 'search', label: 'Khasra', icon: '⌕' }, { id: 'owner', label: 'Owner', icon: '♙' },
      ] as const).map(tab => <button type="button" key={tab.id} aria-current={screen === tab.id ? 'page' : undefined}
        onClick={() => tab.id === 'map' ? showMap() : tab.id === 'search' ? showSearch() : navigate(tab.id)}>
        <span aria-hidden="true">{tab.icon}</span>{tab.label}
      </button>)}
    </nav>}
  </div>;
}
