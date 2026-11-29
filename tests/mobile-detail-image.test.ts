import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  detailRequestIsCurrent, stageDetailImages, usableDetailImage,
  type DetailImageFile, type StageDetailOptions,
} from '../shared/detail-image';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const image = (uri: string, size = 1024): DetailImageFile => ({ uri, exists: true, size });

function options(overrides: Partial<StageDetailOptions<DetailImageFile>> = {}) {
  let publish!: () => void;
  const published = new Promise<void>(resolve => { publish = resolve; });
  const onBase = vi.fn(() => publish());
  return {
    published,
    onBase,
    value: { isCurrent: () => true, attachKaram: () => true, onBase, ...overrides },
  };
}

describe('Android detail image handover', () => {
  it('publishes the base image before a slow Karam overlay finishes', async () => {
    const base = deferred<DetailImageFile>();
    const karam = deferred<DetailImageFile>();
    const { published, onBase, value } = options();
    const run = stageDetailImages(base.promise, karam.promise, value);

    base.resolve(image('base.png'));
    await published;

    // The Karam download is still pending, but the base is already published.
    expect(onBase).toHaveBeenCalledTimes(1);
    expect(onBase).toHaveBeenCalledWith(image('base.png'));

    karam.resolve(image('karam.png'));
    await expect(run).resolves.toEqual({
      base: image('base.png'),
      karam: image('karam.png'),
    });
  });

  it('keeps the base image when the Karam overlay fails after the base succeeds', async () => {
    const base = deferred<DetailImageFile>();
    const karam = deferred<DetailImageFile>();
    const { published, onBase, value } = options();
    const run = stageDetailImages(base.promise, karam.promise, value);

    base.resolve(image('base.png'));
    await published;
    karam.reject(new Error('Karam WMS 502'));

    await expect(run).resolves.toEqual({
      base: image('base.png'),
      karam: null,
    });
    expect(onBase).toHaveBeenCalledTimes(1);
  });

  it('publishes nothing when the base image fails', async () => {
    const base = deferred<DetailImageFile>();
    const karam = deferred<DetailImageFile>();
    const { onBase, value } = options();
    const run = stageDetailImages(base.promise, karam.promise, value);

    base.reject(new Error('base WMS 502'));
    await expect(run).rejects.toThrow('base WMS 502');
    expect(onBase).not.toHaveBeenCalled();

    // A rejected base must not leave the optional download unhandled.
    karam.reject(new Error('Karam WMS 502'));
    await Promise.resolve();
  });

  it('rejects an incomplete base instead of publishing it', async () => {
    const base = deferred<DetailImageFile>();
    const { onBase, value } = options();
    const run = stageDetailImages(base.promise, null, value);

    base.resolve(image('base.png', 23));
    await expect(run).rejects.toThrow('Incomplete cadastral image.');
    expect(onBase).not.toHaveBeenCalled();
  });

  it('drops a Karam result that arrives after the camera or village changed', async () => {
    const base = deferred<DetailImageFile>();
    const karam = deferred<DetailImageFile>();
    let current = true;
    const { published, onBase, value } = options({ isCurrent: () => current });
    const run = stageDetailImages(base.promise, karam.promise, value);

    base.resolve(image('base.png'));
    await published;
    current = false;
    karam.resolve(image('karam.png'));

    await expect(run).resolves.toEqual({
      base: image('base.png'),
      karam: null,
    });
    expect(onBase).toHaveBeenCalledTimes(1);
  });

  it('drops a Karam result when labels are switched off while it downloads', async () => {
    const base = deferred<DetailImageFile>();
    const karam = deferred<DetailImageFile>();
    let attach = true;
    const { published, onBase, value } = options({ attachKaram: () => attach });
    const run = stageDetailImages(base.promise, karam.promise, value);

    base.resolve(image('base.png'));
    await published;
    attach = false;
    karam.resolve(image('karam.png'));

    await expect(run).resolves.toEqual({
      base: image('base.png'),
      karam: null,
    });
    expect(onBase).toHaveBeenCalledTimes(1);
  });

  it('recognizes stale requests after abort, village change or camera generation change', () => {
    const current = {
      aborted: false, chosenVillageId: 'village-1', villageId: 'village-1',
      generation: 2, currentGeneration: 2,
    };
    expect(detailRequestIsCurrent(current)).toBe(true);
    expect(detailRequestIsCurrent({ ...current, aborted: true })).toBe(false);
    expect(detailRequestIsCurrent({ ...current, chosenVillageId: 'village-2' })).toBe(false);
    expect(detailRequestIsCurrent({ ...current, currentGeneration: 3 })).toBe(false);
  });

  it('uses the existing bounded PNG validation', () => {
    expect(usableDetailImage(image('ok.png'))).toBe(true);
    expect(usableDetailImage(image('small.png', 23))).toBe(false);
    expect(usableDetailImage(image('large.png', 2_000_001))).toBe(false);
    expect(usableDetailImage({ ...image('missing.png'), exists: false })).toBe(false);
    expect(usableDetailImage({ ...image('unknown.png'), size: null })).toBe(false);
  });
});

describe('Android detail image wiring', () => {
  const source = readFileSync(new URL('../mobile/App.tsx', import.meta.url), 'utf8');

  it('stages the base and optional Karam downloads without Promise.all coupling', () => {
    expect(source).toContain('stageDetailImages(');
    expect(source).not.toMatch(/Promise\.all\(\[\s*File\.downloadFileAsync/);
  });

  it('never falls back to a remote Karam fetch while a local file is pending', () => {
    expect(source).toMatch(/selectedDetailEntry\?\.karamUri&&/);
    expect(source).not.toContain('selectedDetailEntry?.karamUri ??');
  });
});
