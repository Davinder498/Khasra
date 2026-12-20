import { useEffect, useRef, useState } from 'react';
import { coverageNotice, type BrowseResults, type Village, type VillageResults } from '../../shared/villages';
import { apiPath, errorMessage, readApi } from './api';

type Region = BrowseResults['items'][number];
type Results =
  | { status: 'idle' | 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; villages: Village[]; browse?: BrowseResults };

export function VillagePicker({ onSelect, onClose }: { onSelect: (village: Village) => void; onClose: () => void }) {
  const [mode, setMode] = useState<'browse' | 'search'>('browse');
  const [text, setText] = useState('');
  const [district, setDistrict] = useState<Region | null>(null);
  const [tehsil, setTehsil] = useState<Region | null>(null);
  const [page, setPage] = useState(0);
  const [attempt, retry] = useState(0);
  const [results, setResults] = useState<Results>({ status: 'loading' });
  const resultsRef = useRef<HTMLDivElement>(null);
  const query = text.normalize('NFC').trim();

  useEffect(() => {
    if (mode === 'search' && query.length < 2) {
      setResults({ status: 'idle' });
      return;
    }
    setResults({ status: 'loading' });
    const controller = new AbortController();
    const deadline = AbortSignal.timeout(12_000);
    const signal = AbortSignal.any([controller.signal, deadline]);
    const timer = window.setTimeout(async () => {
      try {
        if (mode === 'search') {
          const data = await readApi<VillageResults>(apiPath('/api/villages', { q: query }), signal);
          if (!signal.aborted) setResults({ status: 'ready', villages: data.villages });
        } else {
          const params: Record<string, string> = district ? { district: district.code, page: String(page) } : {};
          const data = await readApi<BrowseResults>(apiPath('/api/villages/browse', {
            ...params, ...(tehsil && { tehsil: tehsil.code }),
          }), signal);
          if (!signal.aborted) setResults({ status: 'ready', villages: data.villages, browse: data });
        }
      } catch (error) {
        if (!controller.signal.aborted) setResults({
          status: 'error',
          message: deadline.aborted ? 'The request timed out. Please retry.' : errorMessage(error, 'Could not load villages.'),
        });
      }
    }, mode === 'search' ? 300 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [mode, query, district, tehsil, page, attempt]);

  function changePage(next: number) {
    setPage(next);
    resultsRef.current?.scrollTo({ top: 0 });
  }

  function chooseDistrict(region: Region | null) {
    setDistrict(region);
    setTehsil(null);
    changePage(0);
  }

  const browse = results.status === 'ready' ? results.browse : undefined;
  const items = browse?.items ?? [];
  const villages = results.status === 'ready' ? results.villages : [];

  return <main className="picker">
    <div className="picker-controls content-width">
      <div className="picker-tabs">
        <button type="button" aria-pressed={mode === 'browse'} onClick={() => setMode('browse')}>Choose district</button>
        <button type="button" aria-pressed={mode === 'search'} onClick={() => setMode('search')}>Search village</button>
        <button type="button" className="close-picker" onClick={onClose}>Close</button>
      </div>
      {mode === 'search'
        ? <input autoFocus className="text-input village-input" value={text} maxLength={80}
            aria-label="Search Bhunaksha village by Punjabi name, English spelling or code"
            placeholder="ਪਿੰਡ ਦਾ ਨਾਮ / village name or code" onChange={event => setText(event.target.value)} />
        : <div className="breadcrumb">
          <button type="button" className="text-button" onClick={() => chooseDistrict(null)}>Districts</button>
          {district && <span> / {district.name}</span>}
        </div>}
      {mode === 'browse' && district && <div className="tehsil-filter">
        <span>Tehsil (optional)</span>
        <div className="chips">
          <button type="button" aria-pressed={!tehsil} onClick={() => { setTehsil(null); changePage(0); }}>All tehsils</button>
          {items.map(item => <button key={item.code} type="button" aria-pressed={tehsil?.code === item.code}
            onClick={() => { setTehsil(item); changePage(0); }}>{item.name}</button>)}
        </div>
      </div>}
      <p className="small-notice">{coverageNotice}</p>
      {district && browse && <p className="result-count">
        {browse.total === 0 ? 'No Bhunaksha villages found.'
          : `Showing ${browse.page * browse.limit + 1}–${browse.page * browse.limit + villages.length} of ${browse.total} Bhunaksha village entries`}
      </p>}
    </div>
    <div ref={resultsRef} className="picker-results">
      <div className="content-width">
        {results.status === 'idle' && <p className="directory-message">Enter at least two characters to search a village.</p>}
        {results.status === 'loading' && <p className="directory-message" role="status">Loading villages…</p>}
        {results.status === 'error' && <>
          <p className="directory-message" role="alert">{results.message}</p>
          <button type="button" className="text-button" onClick={() => retry(value => value + 1)}>Retry</button>
        </>}
        {results.status === 'ready' && !villages.length && (!items.length || district) &&
          <p className="directory-message">No matching villages. Try a different district, tehsil or spelling.</p>}
        {!district && browse && items.map(item => <button className="directory-row" type="button" key={item.code} onClick={() => chooseDistrict(item)}>
          <strong>{item.name}</strong><span>See Bhunaksha villages ›</span>
        </button>)}
        {villages.map(village => {
          const reviewed = village.aliases.find(alias => alias.type === 'human_reviewed');
          const english = reviewed ?? village.aliases[0];
          return <button className="directory-row" type="button" key={village.id} onClick={() => onSelect(village)}>
            <strong>{village.name.trim()}</strong>
            {english && <span className="directory-alias">{english.name} · {reviewed ? 'English search spelling' : 'Approx. English spelling'}</span>}
            <span>{village.tehsil.name} · {village.district.name} · {village.code}</span>
          </button>;
        })}
        {browse && district && browse.total > 0 && <div className="pagination">
          <button type="button" className="text-button" disabled={!page} onClick={() => changePage(page - 1)}>‹ Previous</button>
          <span>Page {page + 1} of {Math.ceil(browse.total / browse.limit)}</span>
          <button type="button" className="text-button" disabled={!browse.hasMore} onClick={() => changePage(page + 1)}>Next ›</button>
        </div>}
        {mode === 'search' && villages.length === 20 &&
          <p className="directory-message">Showing the first 20 matches. Enter more letters to refine your search.</p>}
      </div>
    </div>
  </main>;
}
