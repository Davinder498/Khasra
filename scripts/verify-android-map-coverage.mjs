#!/usr/bin/env node
/** Visual regression for the Android cadastral map: project the village
 * footprint from the recorded camera state and require the rendered raster to
 * cover it at every settled gesture state. A tiny (postage-stamp) or clipped
 * raster, or one revealed outside its geographic extent, fails here even when
 * the camera trace itself looks stable. */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  baselineScreenshot, boundsFromScreenRect, clipRect, coverageOfExpected,
  decodePng, inkBounds, isSettledScreenshot, mapRegion, minimumCoverage,
  parseMapTrace, projectBoundsOnScreen, rectArea, stateForScreenshot,
} from './lib/android-map-coverage.mjs';

const minimumPixels = 400;
/** The village footprint must fill a usable share of the map, otherwise the
 * baseline screenshot itself is a broken (blank or tiny) raster. */
const baselineWidthShare = 0.5;
const baselineHeightShare = 0.15;

export function inspectCoverage(logText, readScreenshot) {
  const trace = parseMapTrace(logText);
  const errors = [];
  const region = mapRegion(trace);
  const baseline = stateForScreenshot(trace, baselineScreenshot);
  if (!region) errors.push('No map viewport measurement in the trace.');
  if (!baseline) errors.push('No ' + baselineScreenshot + ' baseline screenshot with camera state.');
  if (errors.length) return { passed: false, minimumCoverage, screenshots: [], errors };

  let baselineImage;
  try {
    baselineImage = decodePng(readScreenshot(baselineScreenshot));
  } catch {
    return { passed: false, minimumCoverage, screenshots: [],
      errors: [baselineScreenshot + ': baseline screenshot is missing from the evidence directory.'] };
  }
  const scale = baselineImage.width / baseline.window.width;
  const regionPx = scaleRect(region, scale);
  const baselineInk = inkBounds(baselineImage, regionPx);
  if (!baselineInk) {
    return { passed: false, minimumCoverage, screenshots: [],
      errors: ['The overview screenshot shows no rendered cadastral raster.'] };
  }
  const baselineShare = {
    width: (baselineInk.right - baselineInk.left) / (regionPx.right - regionPx.left),
    height: (baselineInk.bottom - baselineInk.top) / (regionPx.bottom - regionPx.top),
  };
  if (baselineShare.width < baselineWidthShare || baselineShare.height < baselineHeightShare) {
    errors.push(baselineScreenshot + ': the baseline overview raster is too small to be the '
      + 'whole village (width ' + (baselineShare.width * 100).toFixed(0) + '%, height '
      + (baselineShare.height * 100).toFixed(0) + '%).');
  }
  // The baseline ink box is the source's own drawn footprint: transparent WMS
  // margins, boundary shape and labels are all part of it. Later camera states
  // must show that same footprint, projected from their own camera.
  const contentBounds = boundsFromScreenRect(
    toMapPixels(baselineInk, baseline.viewport, scale),
    baseline.camera, baseline.viewport.width, baseline.viewport.height);

  const screenshots = [];
  const settled = trace.screenshots.filter(shot => isSettledScreenshot(shot.name));
  if (!settled.length) errors.push('No settled Android screenshot was captured.');
  for (const shot of settled) {
    const state = stateForScreenshot(trace, shot.name);
    if (!state) { errors.push(shot.name + ': no camera state before the screenshot.'); continue; }
    let image;
    try {
      image = decodePng(readScreenshot(shot.name));
    } catch {
      errors.push(shot.name + ': screenshot is missing from the evidence directory.');
      continue;
    }
    const expected = contentBounds
      ? clipRect(projectBoundsOnScreen(contentBounds, state.camera,
        state.viewport.width, state.viewport.height), {
        left: 0, top: 0, right: state.viewport.width, bottom: state.viewport.height,
      })
      : null;
    const expectedPx = expected ? scaleRect(clipRect({
      left: expected.left + state.viewport.x, top: expected.top + state.viewport.y,
      right: expected.right + state.viewport.x, bottom: expected.bottom + state.viewport.y,
    }, region), scale) : null;
    if (!expectedPx || rectArea(expectedPx) < minimumPixels) {
      errors.push(shot.name + ': the village footprint is outside the visible map.');
      continue;
    }
    const observedPx = inkBounds(image, regionPx);
    const result = coverageOfExpected(expectedPx, observedPx);
    if (!result) {
      errors.push(shot.name + ': the projected village rectangle has no area.');
      continue;
    }
    screenshots.push({ name: shot.name, zoom: state.zoom,
      coverage: Number(result.coverage.toFixed(3)) });
    if (result.coverage < minimumCoverage) {
      errors.push(shot.name + ': the rendered raster covers ' +
        (result.coverage * 100).toFixed(1) + '% of the projected village rectangle; at least ' +
        (minimumCoverage * 100).toFixed(0) + '% is required.');
    }
  }
  const worstCoverage = screenshots.length
    ? Math.min(...screenshots.map(item => item.coverage)) : 0;
  return {
    passed: errors.length === 0,
    minimumCoverage,
    worstCoverage,
    baselineShare,
    screenshots,
    errors,
    notes: [
      'The overview screenshot defines the source footprint, so transparent WMS margins are not counted as missing raster.',
      'A settled screenshot proves coverage at rest, not every intermediate frame.',
    ],
  };
}

function scaleRect(rect, scale) {
  return {
    left: rect.left * scale, top: rect.top * scale,
    right: rect.right * scale, bottom: rect.bottom * scale,
  };
}

/** Screenshot pixels back to map-area dp coordinates. */
function toMapPixels(rect, viewport, scale) {
  return {
    left: rect.left / scale - viewport.x, top: rect.top / scale - viewport.y,
    right: rect.right / scale - viewport.x, bottom: rect.bottom / scale - viewport.y,
  };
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
