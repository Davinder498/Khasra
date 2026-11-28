#!/usr/bin/env node
/** Visual regression for the Android cadastral map. Camera telemetry alone
 * accepted the postage-stamp/blank-canvas screenshots in issue #31, so every
 * settled screenshot must also show a rendered raster that keeps a usable share
 * of the map area. */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  baselineHeightShare, baselineScreenshot, baselineWidthShare, decodePng,
  footprintShares, inkBounds, isSettledScreenshot, mapRegion, minimumAreaShare,
  minimumHeightShare, minimumWidthShare, parseMapTrace, satisfies,
} from './lib/android-map-coverage.mjs';

const minimums = { width: minimumWidthShare, height: minimumHeightShare,
  area: minimumAreaShare };
const baselineMinimums = { width: baselineWidthShare, height: baselineHeightShare,
  area: baselineWidthShare * baselineHeightShare };

export function inspectCoverage(logText, readScreenshot) {
  const trace = parseMapTrace(logText);
  const errors = [];
  const region = mapRegion(trace);
  if (!region) errors.push('No map viewport measurement in the trace.');
  if (!trace.screenshots.some(shot => shot.name === baselineScreenshot)) {
    errors.push('No ' + baselineScreenshot + ' baseline screenshot.');
  }
  if (errors.length) {
    return { passed: false, minimums, screenshots: [], errors };
  }
  const windowSize = trace.window;
  if (!windowSize || !(windowSize.width > 0)) {
    return { passed: false, minimums, screenshots: [],
      errors: ['No window size to scale screenshots to the map area.'] };
  }

  const screen = readScreenshot(baselineScreenshot);
  if (!screen) {
    return { passed: false, minimums, screenshots: [],
      errors: [baselineScreenshot + ': baseline screenshot is missing from the evidence directory.'] };
  }
  let baselineImage;
  try {
    baselineImage = decodePng(screen);
  } catch {
    return { passed: false, minimums, screenshots: [],
      errors: [baselineScreenshot + ': baseline screenshot could not be decoded.'] };
  }
  const scale = baselineImage.width / windowSize.width;
  const regionPx = {
    left: region.left * scale, top: region.top * scale,
    right: region.right * scale, bottom: region.bottom * scale,
  };
  const baselineShares = footprintShares(inkBounds(baselineImage, regionPx), regionPx);
  if (!baselineShares) {
    return { passed: false, minimums, screenshots: [],
      errors: ['The overview screenshot shows no rendered cadastral raster.'] };
  }
  if (!satisfies(baselineShares, baselineMinimums)) {
    errors.push(baselineScreenshot + ': the baseline overview is not a whole-village raster ('
      + percent(baselineShares.width) + ' of the map width, ' + percent(baselineShares.height)
      + ' of its height).');
  }

  const screenshots = [];
  const settled = trace.screenshots.filter(shot => isSettledScreenshot(shot.name));
  if (!settled.length) errors.push('No settled Android screenshot was captured.');
  for (const shot of settled) {
    let image;
    try {
      image = decodePng(readScreenshot(shot.name));
    } catch {
      errors.push(shot.name + ': screenshot is missing from the evidence directory.');
      continue;
    }
    const shares = footprintShares(inkBounds(image, regionPx), regionPx);
    if (!shares) {
      errors.push(shot.name + ': the map area shows no rendered cadastral raster.');
      continue;
    }
    screenshots.push({ name: shot.name,
      widthShare: round(shares.width), heightShare: round(shares.height),
      areaShare: round(shares.area) });
    if (!satisfies(shares, minimums)) {
      errors.push(shot.name + ': the rendered raster covers only '
        + percent(shares.width) + ' of the map width, ' + percent(shares.height)
        + ' of its height (' + percent(shares.area) + ' of the map area); at least '
        + percent(minimums.width) + ' / ' + percent(minimums.height) + ' / '
        + percent(minimums.area) + ' is required.');
    }
  }
  const worst = screenshots.length
    ? Math.min(...screenshots.map(item => item.areaShare)) : 0;
  return {
    passed: errors.length === 0,
    minimums,
    baselineShares: { width: round(baselineShares.width),
      height: round(baselineShares.height), area: round(baselineShares.area) },
    worstAreaShare: worst,
    screenshots,
    errors,
    notes: [
      'Coverage is measured against the map area, not against MapLibre camera bounds: the reported bounds include camera padding and did not match the rendered scale on the emulator.',
      'A settled screenshot proves the raster footprint at rest, not every intermediate gesture frame.',
      'A raster that fills the map but is drawn outside the village extent is rejected by the camera trace check instead (detail_shown outside detail_window).',
    ],
  };
}

function percent(value) {
  return (value * 100).toFixed(1) + '%';
}

function round(value) {
  return Number(value.toFixed(3));
}

function main() {
  const [, , logPath, screenshotDirectory, reportPath] = process.argv;
  if (!logPath || !screenshotDirectory) {
    throw new Error('Usage: node scripts/verify-android-map-coverage.mjs <logcat.txt> <screenshots-dir> [report.json]');
  }
  const result = inspectCoverage(readFileSync(logPath, 'utf8'),
    name => readFileSync(join(screenshotDirectory, name + '.png')));
  if (reportPath) writeFileSync(reportPath, JSON.stringify(result, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(result, null, 2));
  if (!result.passed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'))) {
  main();
}
