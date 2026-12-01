import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  completeDetailImage, downloadDetailImage, type DetailImageFile,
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

function completed(file: FakeFile, size: number): FakeFile {
  file.exists = true;
  file.size = size;
  return file;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const flush = () => new Promise<void>(resolve => setTimeout(resolve, 0));

function harness(options: {
  base: FakeFile;
  karam: FakeFile | null;
  downloadBase: () => Promise<FakeFile>;
  downloadKaram?: () => Promise<FakeFile>;
  isCurrent?: () => boolean;
  isKaramWanted?: () => boolean;
}) {
  const events: string[] = [];
  const run = downloadDetailImage({
    baseFile: options.base,
    karamFile: options.karam,
    downloadBase: options.downloadBase,
    downloadKaram: options.downloadKaram ?? null,
    isCurrent: options.isCurrent ?? (() => true),
    isKaramWanted: options.isKaramWanted ?? (() => true),
    onBase: file => events.push('base:' + file.uri),
    onKaram: file => events.push('karam:' + file.uri),
  });
  return { events, run };
}

describe('base cadastral detail image is independent of optional Karam labels', () => {
  it('shows a downloaded base image before a slow Karam label download finishes', async () => {
    const base = new FakeFile('base');
    const karam = new FakeFile('karam');
    const baseDone = deferred<FakeFile>();
    const karamDone = deferred<FakeFile>();
    const karamStarted = vi.fn();
    const { events, run } = harness({
      base,
      karam,
      downloadBase: () => baseDone.promise,
      downloadKaram: () => { karamStarted(); return karamDone.promise; },
    });

    baseDone.resolve(completed(base, 512));
    await flush();
    // The valid base must be usable even though the optional layer is pending.
    expect(events).toEqual(['base:base']);
    expect(karamStarted).toHaveBeenCalledTimes(1);

    karamDone.resolve(completed(karam, 256));
    await expect(run).resolves.toBe('base-and-karam');
    expect(events).toEqual(['base:base', 'karam:karam']);
    expect(base.deleted).toBe(false);
    expect(karam.deleted).toBe(false);
  });

  it('keeps the valid base image when the Karam label download fails', async () => {
    const base = new FakeFile('base');
    const karam = new FakeFile('karam');
    const { events, run } = harness({
      base,
      karam,
      downloadBase: async () => completed(base, 512),
      downloadKaram: async () => { karam.exists = true; throw new Error('labels unavailable'); },
    });

    await expect(run).resolves.toBe('base');
    expect(events).toEqual(['base:base']);
    expect(base.deleted).toBe(false);
    expect(base.exists).toBe(true);
    expect(karam.deleted).toBe(true);
  });

  it('keeps the village overview when the base download fails', async () => {
    const base = new FakeFile('base');
    const karam = new FakeFile('karam');
    const onError = vi.fn();
    const events: string[] = [];
    const run = downloadDetailImage({
      baseFile: base,
      karamFile: karam,
      downloadBase: async () => { base.exists = true; throw new Error('source down'); },
      downloadKaram: async () => completed(karam, 256),
      isCurrent: () => true,
      isKaramWanted: () => true,
      onBase: file => events.push('base:' + file.uri),
      onKaram: file => events.push('karam:' + file.uri),
      onError,
    });

    await expect(run).resolves.toBe('failed');
    expect(events).toEqual([]);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(base.deleted).toBe(true);
    expect(karam.deleted).toBe(false);
  });

  it('rejects an incomplete base download and never reveals it', async () => {
    const base = new FakeFile('base');
    const { events, run } = harness({
      base,
      karam: null,
      downloadBase: async () => completed(base, 8),
    });

    await expect(run).resolves.toBe('failed');
    expect(events).toEqual([]);
    expect(base.deleted).toBe(true);
  });

  it('discards a base that finishes after the village or generation changed', async () => {
    const base = new FakeFile('base');
    let current = true;
    const { events, run } = harness({
      base,
      karam: null,
      downloadBase: async () => { current = false; return completed(base, 512); },
      isCurrent: () => current,
    });

    await expect(run).resolves.toBe('stale');
    expect(events).toEqual([]);
    expect(base.deleted).toBe(true);
  });

  it('ignores a stale Karam result after moving or changing village', async () => {
    const base = new FakeFile('base');
    const karam = new FakeFile('karam');
    const karamDone = deferred<FakeFile>();
    let current = true;
    const { events, run } = harness({
      base,
      karam,
      downloadBase: async () => completed(base, 512),
      downloadKaram: () => karamDone.promise,
      isCurrent: () => current,
    });

    await flush();
    expect(events).toEqual(['base:base']);
    current = false;
    karamDone.resolve(completed(karam, 256));
    await expect(run).resolves.toBe('base');
    expect(events).toEqual(['base:base']);
    expect(karam.deleted).toBe(true);
    expect(base.deleted).toBe(false);
  });

  it('ignores a stale Karam result after labels are toggled off', async () => {
    const base = new FakeFile('base');
    const karam = new FakeFile('karam');
    const karamDone = deferred<FakeFile>();
    let labelsOn = true;
    const { events, run } = harness({
      base,
      karam,
      downloadBase: async () => completed(base, 512),
      downloadKaram: () => karamDone.promise,
      isKaramWanted: () => labelsOn,
    });

    await flush();
    expect(events).toEqual(['base:base']);
    labelsOn = false;
    karamDone.resolve(completed(karam, 256));
    await expect(run).resolves.toBe('base');
    expect(events).toEqual(['base:base']);
    expect(karam.deleted).toBe(true);
    expect(base.deleted).toBe(false);
  });

  it('does not start an optional download when labels are off', async () => {
    const base = new FakeFile('base');
    const karam = new FakeFile('karam');
    const downloadKaram = vi.fn(async () => completed(karam, 256));
    const { events, run } = harness({
      base,
      karam,
      downloadBase: async () => completed(base, 512),
      downloadKaram,
      isKaramWanted: () => false,
    });

    await expect(run).resolves.toBe('base');
    expect(downloadKaram).not.toHaveBeenCalled();
    expect(events).toEqual(['base:base']);
    expect(karam.deleted).toBe(false);
  });

  it('validates the existing image byte bounds', () => {
    const file = new FakeFile('image');
    file.exists = true;
    file.size = 24;
    expect(completeDetailImage(file)).toBe(true);
    file.size = 2_000_000;
    expect(completeDetailImage(file)).toBe(true);
    file.size = 23;
    expect(completeDetailImage(file)).toBe(false);
    file.size = 2_000_001;
    expect(completeDetailImage(file)).toBe(false);
    file.size = null;
    expect(completeDetailImage(file)).toBe(false);
    file.exists = false;
    file.size = 512;
    expect(completeDetailImage(file)).toBe(false);
  });
});

describe('Android detail layer wiring', () => {
  const source = readFileSync(new URL('../mobile/App.tsx', import.meta.url), 'utf8');

  it('uses the base-first loader instead of a combined all-or-nothing download', () => {
    expect(source).toContain('downloadDetailImage(');
    expect(source).not.toContain('Promise.all([');
  });

  it('mounts the detail Karam layer only from a completed local file', () => {
    // A missing or failed label download must not fall back to a second
    // remote WMS request for the same detail extent.
    expect(source).toContain('selectedDetailEntry!.karamUri');
    expect(source).not.toContain('selectedDetailEntry?.karamUri ??');
  });
});
