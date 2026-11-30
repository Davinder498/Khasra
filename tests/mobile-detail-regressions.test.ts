import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { imageWindowForBounds, imageWindowKey } from '../shared/map-image';
import {
  detailKaramRequestKey, detailKaramReenableFileName, detailRevealMatches,
  detailRevealReady, detailRegionAction, detailReuseDecision,
  downloadDetailKaram, type DetailImageFile,
} from '../shared/detail-image';

class FakeFile implements DetailImageFile {
  exists = false;
  size: number | null = null;
  deleted = false;
  constructor(readonly uri: string) {}
  delete() {
    this.deleted = true;
    this.exists = false;
    this.size = null;
  }
}

function completed<F extends DetailImageFile>(file: F, size = 512): F {
  file.exists = true;
  file.size = size;
  return file;
}

type PathState = { exists: boolean; size: number | null };

/** Two handles for the same URI share one path state, like the real cache. */
class SharedFakeFile implements DetailImageFile {
  constructor(readonly uri: string, private readonly paths: Map<string, PathState>) {
    if (!paths.has(uri)) paths.set(uri, { exists: false, size: null });
  }
  private get state() { return this.paths.get(this.uri)!; }
  get exists() { return this.state.exists; }
  set exists(value: boolean) { this.state.exists = value; }
  get size() { return this.state.size; }
  set size(value: number | null) { this.state.size = value; }
  delete() {
    this.state.exists = false;
    this.state.size = null;
  }
}

const viewA = [75.419, 31.212, 75.425, 31.219] as const;
const viewB = [75.4215, 31.213, 75.4275, 31.220] as const;
const detailA = imageWindowForBounds([...viewA], 0.35)!;
const detailB = imageWindowForBounds([...viewB], 0.35)!;
const keyA = imageWindowKey(detailA);
const keyB = imageWindowKey(detailB);
const pose = 15.4;
const baseB = 'file:///base-b.png';

function karamView(overrides: Partial<Parameters<typeof detailKaramRequestKey>[0]> = {}) {
  return {
    showKaram: true,
    overlayAvailable: true,
    savedMap: false,
    rendered: true,
    detailId: 'village-a',
    detailKey: keyB,
    baseUri: baseB,
    karamUri: null,
    attemptedKey: null,
    ...overrides,
  };
}

const karamKey = `village-a|${keyB}|${baseB}`;

function revealRequest(overrides: Record<string, unknown> = {}) {
  return {
    villageId: 'village-a', key: keyB, baseUri: baseB, frameConfirmed: false,
    ...overrides,
  };
}

function revealMounted(overrides: Record<string, unknown> = {}) {
  return { villageId: 'village-a', key: keyB, baseUri: baseB, ...overrides };
}

function regionView(overrides: Record<string, unknown> = {}) {
  return {
    detail: detailB, view: viewB, detailRendered: false,
    detailZoom: pose, cameraZoom: pose, pendingRevealKey: keyB,
    ...overrides,
  };
}

describe('Karam re-enable at a stationary detail view', () => {
  it('requests one local label image only after the toggle and overlay are both ready', () => {
    // Karam was off while the detail base downloaded.
    expect(detailKaramRequestKey(karamView({ showKaram: false }))).toBeNull();
    // Overlay availability is not known yet.
    expect(detailKaramRequestKey(karamView({ overlayAvailable: false }))).toBeNull();
    // Now the user enables Karam with availability known.
    expect(detailKaramRequestKey(karamView())).toBe(karamKey);
  });

  it('does not request labels for saved maps or without a mounted detail', () => {
    expect(detailKaramRequestKey(karamView({ savedMap: true }))).toBeNull();
    expect(detailKaramRequestKey(karamView({ detailId: null }))).toBeNull();
    expect(detailKaramRequestKey(karamView({ detailKey: null }))).toBeNull();
    expect(detailKaramRequestKey(karamView({ baseUri: null }))).toBeNull();
    expect(detailKaramRequestKey(karamView({ rendered: false }))).toBeNull();
    expect(detailKaramRequestKey(karamView({ karamUri: 'file:///local-karam.png' }))).toBeNull();
  });

  it('makes one request per window and never auto-retries after a failure', () => {
    const first = detailKaramRequestKey(karamView());
    expect(first).toBe(karamKey);
    // The effect records the attempt before downloading. A failure leaves the
    // record in place, so repeated effect evaluations cannot start a loop.
    const attempted = first!;
    for (let i = 0; i < 5; i += 1) {
      expect(detailKaramRequestKey(karamView({ attemptedKey: attempted }))).toBeNull();
    }
  });

  it('allows an explicit retry after Karam is turned off and on again', () => {
    const attempted = karamKey;
    // The production reset effect clears the attempt when showKaram is false.
    const resetAttempt = null;
    expect(detailKaramRequestKey(karamView({ showKaram: false, attemptedKey: attempted }))).toBeNull();
    expect(detailKaramRequestKey(karamView({ attemptedKey: resetAttempt }))).toBe(karamKey);
  });

  it('treats a newer base with the same bounds as a new label attempt', () => {
    const newer = 'file:///base-b-new.png';
    expect(detailKaramRequestKey(karamView({ baseUri: newer })))
      .toBe(`village-a|${keyB}|${newer}`);
  });

  it('attaches a downloaded local label file and leaves the base untouched', async () => {
    const karam = new FakeFile('file:///local-karam.png');
    const onKaram = vi.fn();
    const result = await downloadDetailKaram({
      karamFile: karam,
      downloadKaram: async () => completed(karam, 256),
      isCurrent: () => true,
      isKaramWanted: () => true,
      onKaram,
    });
    expect(result).toBe('karam');
    expect(onKaram).toHaveBeenCalledWith(karam);
    expect(karam.deleted).toBe(false);
  });

  it('keeps the base visible and deletes only the failed label file', async () => {
    const karam = new FakeFile('file:///local-karam.png');
    const onKaram = vi.fn();
    const result = await downloadDetailKaram({
      karamFile: karam,
      downloadKaram: async () => { karam.exists = true; throw new Error('labels unavailable'); },
      isCurrent: () => true,
      isKaramWanted: () => true,
      onKaram,
    });
    expect(result).toBe('failed');
    expect(onKaram).not.toHaveBeenCalled();
    expect(karam.deleted).toBe(true);
  });

  it('ignores and cleans a label result that became stale for the window', async () => {
    const karam = new FakeFile('file:///local-karam.png');
    const onKaram = vi.fn();
    let current = true;
    const result = await downloadDetailKaram({
      karamFile: karam,
      downloadKaram: async () => { current = false; return completed(karam, 256); },
      isCurrent: () => current,
      isKaramWanted: () => true,
      onKaram,
    });
    expect(result).toBe('stale');
    expect(onKaram).not.toHaveBeenCalled();
    expect(karam.deleted).toBe(true);
  });

  it('ignores and cleans a label result after Karam is toggled off', async () => {
    const karam = new FakeFile('file:///local-karam.png');
    const onKaram = vi.fn();
    const result = await downloadDetailKaram({
      karamFile: karam,
      downloadKaram: async () => completed(karam, 256),
      isCurrent: () => true,
      isKaramWanted: () => false,
      onKaram,
    });
    expect(result).toBe('stale');
    expect(onKaram).not.toHaveBeenCalled();
    expect(karam.deleted).toBe(true);
  });

  it('rejects an incomplete label file', async () => {
    const karam = new FakeFile('file:///local-karam.png');
    const onKaram = vi.fn();
    const result = await downloadDetailKaram({
      karamFile: karam,
      downloadKaram: async () => completed(karam, 8),
      isCurrent: () => true,
      isKaramWanted: () => true,
      onKaram,
    });
    expect(result).toBe('failed');
    expect(onKaram).not.toHaveBeenCalled();
    expect(karam.deleted).toBe(true);
  });

  it('gives every label-only attempt its own local destination', () => {
    const first = detailKaramReenableFileName('village-a', keyB, 1);
    const second = detailKaramReenableFileName('village-a', keyB, 2);
    expect(first).not.toBe(second);
  });

  it('keeps the current overlay when an older attempt fails after toggle off/on', async () => {
    const paths = new Map<string, PathState>();
    const fileA = new SharedFakeFile(detailKaramReenableFileName('village-a', keyB, 1), paths);
    const fileB = new SharedFakeFile(detailKaramReenableFileName('village-a', keyB, 2), paths);
    fileA.exists = true; // partial bytes from the aborted attempt
    const onKaram = vi.fn();
    let rejectA!: (error: Error) => void;
    const pendingA = new Promise<SharedFakeFile>((_, reject) => { rejectA = reject; });
    let wanted = true;

    // Request A starts.
    const runA = downloadDetailKaram({
      karamFile: fileA,
      downloadKaram: () => pendingA,
      isCurrent: () => wanted,
      isKaramWanted: () => wanted,
      onKaram,
    });

    // Karam is toggled off, then on again at the same view. B starts.
    wanted = false;
    const runB = downloadDetailKaram({
      karamFile: fileB,
      downloadKaram: async () => completed(fileB, 256),
      isCurrent: () => true,
      isKaramWanted: () => true,
      onKaram,
    });
    await expect(runB).resolves.toBe('karam');
    expect(onKaram).toHaveBeenCalledWith(fileB);

    // A's late rejection only owns and deletes fileA.
    rejectA(new Error('aborted'));
    await expect(runA).resolves.toBe('failed');
    expect(paths.get(fileA.uri)?.exists).toBe(false);
    expect(paths.get(fileB.uri)?.exists).toBe(true);
    expect(onKaram).toHaveBeenCalledTimes(1);
  });

  it('does not let an older successful attempt replace the current overlay', async () => {
    const paths = new Map<string, PathState>();
    const fileA = new SharedFakeFile(detailKaramReenableFileName('village-a', keyB, 1), paths);
    const fileB = new SharedFakeFile(detailKaramReenableFileName('village-a', keyB, 2), paths);
    const onKaram = vi.fn();
    let resolveA!: (file: SharedFakeFile) => void;
    const pendingA = new Promise<SharedFakeFile>((resolve) => { resolveA = resolve; });
    let currentA = true;

    const runA = downloadDetailKaram({
      karamFile: fileA,
      downloadKaram: () => pendingA,
      isCurrent: () => currentA,
      isKaramWanted: () => true,
      onKaram,
    });
    currentA = false;

    const runB = downloadDetailKaram({
      karamFile: fileB,
      downloadKaram: async () => completed(fileB, 256),
      isCurrent: () => true,
      isKaramWanted: () => true,
      onKaram,
    });
    await expect(runB).resolves.toBe('karam');

    resolveA(completed(fileA, 256));
    await expect(runA).resolves.toBe('stale');
    expect(paths.get(fileA.uri)?.exists).toBe(false);
    expect(paths.get(fileB.uri)?.exists).toBe(true);
    expect(onKaram).toHaveBeenCalledTimes(1);
  });
});

describe('same-zoom second pan before the new detail reveals', () => {
  it('reuses a rendered detail that still covers the camera at its own zoom', () => {
    expect(detailReuseDecision({
      detail: detailA, view: viewA, detailRendered: true,
      detailZoom: pose, cameraZoom: pose, pendingRevealKey: null,
    })).toBe('rendered');
  });

  it('requests a new detail when the camera leaves the mounted window', () => {
    expect(detailReuseDecision({
      detail: detailA, view: viewB, detailRendered: true,
      detailZoom: pose, cameraZoom: pose, pendingRevealKey: null,
    })).toBe('new');
  });

  it('re-arms a valid pending reveal after a second same-zoom pan inside B', () => {
    // Detail B is staged but its native frame has not landed. The gesture
    // preserved B's request, so the camera decision must re-arm that reveal.
    expect(detailReuseDecision({
      detail: detailB, view: viewB, detailRendered: false,
      detailZoom: pose, cameraZoom: pose, pendingRevealKey: keyB,
    })).toBe('rearm');
  });

  it('waits for the native frame before rescheduling an interrupted reveal', () => {
    // The download may be older than the 250 ms delay, but onRegionDidChange
    // alone must never stand in for a full-frame event.
    const base = regionView();
    expect(detailRegionAction({
      ...base, request: revealRequest(), mounted: revealMounted(),
    })).toBe('wait-for-frame');
    expect(detailRevealReady(revealRequest(), revealMounted())).toBe(false);

    // A matching native frame confirms this exact base and permits reschedule.
    expect(detailRegionAction({
      ...base, request: revealRequest({ frameConfirmed: true }), mounted: revealMounted(),
    })).toBe('reschedule');
    expect(detailRevealReady(revealRequest({ frameConfirmed: true }), revealMounted())).toBe(true);
  });

  it('never reuses a confirmed frame from an older base with the same bounds', () => {
    const old = revealRequest({ frameConfirmed: true, baseUri: 'file:///base-b-old.png' });
    expect(detailRegionAction({
      ...regionView(), request: old, mounted: revealMounted(),
    })).toBe('request');
    expect(detailRevealReady(old, revealMounted())).toBe(false);
  });

  it('does not treat an unrendered detail as ready when no reveal is pending', () => {
    // This is the stuck state: reusing it without a reveal would leave the
    // overview on screen forever. Choose a valid new request instead.
    expect(detailReuseDecision({
      detail: detailB, view: viewB, detailRendered: false,
      detailZoom: pose, cameraZoom: pose, pendingRevealKey: null,
    })).toBe('new');
  });

  it('does not re-arm a reveal that belongs to another window', () => {
    expect(detailReuseDecision({
      detail: detailB, view: viewB, detailRendered: false,
      detailZoom: pose, cameraZoom: pose, pendingRevealKey: keyA,
    })).toBe('new');
  });

  it('rejects reuse when coverage or zoom no longer matches', () => {
    expect(detailReuseDecision({
      detail: detailB, view: [75.44, 31.23, 75.45, 31.24], detailRendered: true,
      detailZoom: pose, cameraZoom: pose, pendingRevealKey: null,
    })).toBe('new');
    expect(detailReuseDecision({
      detail: detailB, view: viewB, detailRendered: true,
      detailZoom: pose, cameraZoom: pose + 0.4, pendingRevealKey: null,
    })).toBe('new');
    expect(detailReuseDecision({
      detail: null, view: viewB, detailRendered: true,
      detailZoom: pose, cameraZoom: pose, pendingRevealKey: null,
    })).toBe('new');
  });

  it('walks the A -> B -> second-pan sequence without leaving the overview stuck', () => {
    // Detail A is fully rendered.
    let state = { detail: detailA, view: viewA as readonly number[], rendered: true, pending: null as string | null };
    expect(detailReuseDecision({
      detail: state.detail, view: state.view, detailRendered: state.rendered,
      detailZoom: pose, cameraZoom: pose, pendingRevealKey: state.pending,
    })).toBe('rendered');

    // Pan to B: A no longer covers, so a new detail is requested.
    expect(detailReuseDecision({
      detail: state.detail, view: viewB, detailRendered: state.rendered,
      detailZoom: pose, cameraZoom: pose, pendingRevealKey: state.pending,
    })).toBe('new');

    // B is staged and not revealed yet.
    state = { detail: detailB, view: viewB, rendered: false, pending: keyB };
    const reuse = detailReuseDecision({
      detail: state.detail, view: state.view, detailRendered: state.rendered,
      detailZoom: pose, cameraZoom: pose, pendingRevealKey: state.pending,
    });
    expect(reuse).toBe('rearm');

    // Re-arming completes the reveal, after which the same window is reusable.
    state = { ...state, rendered: true, pending: null };
    expect(detailReuseDecision({
      detail: state.detail, view: state.view, detailRendered: state.rendered,
      detailZoom: pose, cameraZoom: pose, pendingRevealKey: state.pending,
    })).toBe('rendered');
  });

  it('never reveals a pending frame for a stale village or window', () => {
    expect(detailRevealMatches(
      { villageId: 'village-a', key: keyB },
      { villageId: 'village-a', key: keyB },
    )).toBe(true);
    expect(detailRevealMatches(
      { villageId: 'village-a', key: keyB },
      { villageId: 'village-b', key: keyB },
    )).toBe(false);
    expect(detailRevealMatches(
      { villageId: 'village-a', key: keyA },
      { villageId: 'village-a', key: keyB },
    )).toBe(false);
    expect(detailRevealMatches(null, { villageId: 'village-a', key: keyB })).toBe(false);
  });
});

describe('production wiring', () => {
  const source = readFileSync(new URL('../mobile/App.tsx', import.meta.url), 'utf8');

  it('uses the production Karam re-enable decision and label-only loader', () => {
    expect(source).toContain('detailKaramRequestKey(');
    expect(source).toContain('downloadDetailKaram(');
    expect(source).toContain('detailKaramReenableFileName(');
    expect(source).toContain('karamAttemptSeq');
    expect(source).toContain('detailKaramActive.current===controller');
    expect(source).toContain('detailEntryRef.current?.baseUri===baseUri');
    expect(source).toContain('reused_detail:true');
    expect(source).toContain('savedMap:showingSaved');
  });

  it('does not re-download the base in the Karam re-enable effect', () => {
    const start = source.indexOf('// Enabling Karam while a detail window is already mounted');
    const end = source.indexOf('// Opt-in gesture evidence only', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const effect = source.slice(start, end);
    expect(effect).toContain('downloadDetailKaram({');
    expect(effect).not.toContain('downloadDetailImage(');
    expect(effect).toContain('imageWindowUrl(villageId,window,true)');
    expect(effect).not.toContain('imageWindowUrl(villageId,next');
  });

  it('uses the production camera decision and native-frame confirmation', () => {
    expect(source).toContain('detailRegionAction(');
    expect(source).toContain('confirmDetailFrame()');
    expect(source).toContain('detailRevealReady(');
    expect(source).toContain("if(action==='reuse'||action==='wait-for-frame')return;");
    expect(source).toContain("if(action==='reschedule'){armDetailReveal();return;}");
    expect(source).toContain('detailRevealMatches(');
  });

  it('keeps the detail Karam layer on the local file only', () => {
    expect(source).toContain('selectedDetailEntry!.karamUri');
    expect(source).not.toContain('selectedDetailEntry?.karamUri ??');
  });
});
