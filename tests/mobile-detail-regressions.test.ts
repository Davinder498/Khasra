import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { imageWindowForBounds, imageWindowKey } from '../shared/map-image';
import {
  detailKaramRequestKey, detailRevealMatches, detailReuseDecision,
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

function completed(file: FakeFile, size = 512): FakeFile {
  file.exists = true;
  file.size = size;
  return file;
}

const viewA = [75.419, 31.212, 75.425, 31.219] as const;
const viewB = [75.4215, 31.213, 75.4275, 31.220] as const;
const detailA = imageWindowForBounds([...viewA], 0.35)!;
const detailB = imageWindowForBounds([...viewB], 0.35)!;
const keyA = imageWindowKey(detailA);
const keyB = imageWindowKey(detailB);
const pose = 15.4;

function karamView(overrides: Partial<Parameters<typeof detailKaramRequestKey>[0]> = {}) {
  return {
    showKaram: true,
    overlayAvailable: true,
    savedMap: false,
    rendered: true,
    detailId: 'village-a',
    detailKey: keyB,
    karamUri: null,
    attemptedKey: null,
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
    expect(detailKaramRequestKey(karamView())).toBe(`village-a|${keyB}`);
  });

  it('does not request labels for saved maps or without a mounted detail', () => {
    expect(detailKaramRequestKey(karamView({ savedMap: true }))).toBeNull();
    expect(detailKaramRequestKey(karamView({ detailId: null }))).toBeNull();
    expect(detailKaramRequestKey(karamView({ detailKey: null }))).toBeNull();
    expect(detailKaramRequestKey(karamView({ rendered: false }))).toBeNull();
    expect(detailKaramRequestKey(karamView({ karamUri: 'file:///local-karam.png' }))).toBeNull();
  });

  it('makes one request per window and never auto-retries after a failure', () => {
    const first = detailKaramRequestKey(karamView());
    expect(first).toBe(`village-a|${keyB}`);
    // The effect records the attempt before downloading. A failure leaves the
    // record in place, so repeated effect evaluations cannot start a loop.
    const attempted = first!;
    for (let i = 0; i < 5; i += 1) {
      expect(detailKaramRequestKey(karamView({ attemptedKey: attempted }))).toBeNull();
    }
  });

  it('allows an explicit retry after Karam is turned off and on again', () => {
    const attempted = `village-a|${keyB}`;
    // The production reset effect clears the attempt when showKaram is false.
    const resetAttempt = null;
    expect(detailKaramRequestKey(karamView({ showKaram: false, attemptedKey: attempted }))).toBeNull();
    expect(detailKaramRequestKey(karamView({ attemptedKey: resetAttempt }))).toBe(`village-a|${keyB}`);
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
    expect(source).toContain('karam-reenable.png');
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

  it('uses the production camera reuse decision and re-arms the reveal', () => {
    expect(source).toContain('detailReuseDecision(');
    expect(source).toContain("if(reuse==='rearm'){armDetailReveal();return;}");
    expect(source).toContain('detailRevealMatches(');
  });

  it('keeps the detail Karam layer on the local file only', () => {
    expect(source).toContain('selectedDetailEntry!.karamUri');
    expect(source).not.toContain('selectedDetailEntry?.karamUri ??');
  });
});
