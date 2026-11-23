#!/usr/bin/env node
/** Parse actual Android camera events surrounding UIAutomator two-pointer
 * gestures. Compilation alone is NEVER a passing pinch-zoom test.
 * No village/ownership data, device IDs or API tokens are required. */
import { readFileSync, writeFileSync } from 'node:fs';

const baseNames = ['in01','in02','out01','out02','in03','out03','pan01'];
const zoomTypes = new Set(['camera']);

export function inspectZoomLog(lines) {
  let latestZoom = null;
  let latestUserZoom = null;
  let lastCameraIndex = -1;
  let lastUserIndex = -1;
  let baselineSeen = false;
  let complete = false;
  let starts = new Map();
  let steps = [];
  const errors = [];
  const imageRequests=[];
  const imageRendered=[];
  let index = 0;
  for (const line of lines.split(/\r?\n/)) {
    index++;
    const eventMatch = line.match(/KHASRA_ZOOM_EVENT\s+(\{[^}]*\})/);
    if (eventMatch) {
      try {
        const value = JSON.parse(eventMatch[1]);
        if (value.type === 'image_requested' && typeof value.window === 'string') {
          imageRequests.push({window:value.window,delayMs:value.delay_ms,index});
        }
        if (value.type === 'detail_native_rendered' &&
            typeof value.window === 'string' && Number.isFinite(value.elapsed_ms)) {
          imageRendered.push({window:value.window,elapsedMs:value.elapsed_ms,index});
        }
        if (zoomTypes.has(value.type) && Number.isFinite(value.zoom)) {
          latestZoom = value.zoom;
          lastCameraIndex = index;
          if (value.userInteraction === true) {
            latestUserZoom = value.zoom;
            lastUserIndex = index;
          }
        }
      } catch { /* Malformed telemetry will never count as a passed gesture. */ }
    }
    const marker = line.match(/KhasraZoomUITest\s*:\s*(BASELINE|BEFORE|AFTER|SETTLED|COMPLETE|KARAM_UNAVAILABLE)(?:\s+([^\s]+))?/);
    if (!marker) continue;
    const [, kind, name] = marker;
    if (kind === 'BASELINE') {
      baselineSeen = true;
      if (latestZoom === null) errors.push('No initial native camera zoom telemetry.');
    } else if (kind === 'COMPLETE') {
      complete = true;
    } else if (kind === 'BEFORE') {
      if (starts.has(name)) errors.push('Repeated gesture start: ' + name);
      starts.set(name, {before:latestZoom,index});
    } else if (kind === 'AFTER') {
      const state = starts.get(name);
      if (!state) { errors.push('Gesture AFTER has no BEFORE: ' + name); continue; }
      state.after = latestZoom;
      state.afterUser = lastUserIndex > state.index ? latestUserZoom : null;
      state.afterIndex = index;
    } else if (kind === 'SETTLED') {
      const state = starts.get(name);
      if (!state || state.after === undefined) {
        errors.push('Incomplete before/after markers: ' + name);
        continue;
      }
      const after = state.afterUser;
      const row = {name,before:state.before,after,settled:latestZoom,
        delta: after === null || state.before === null ? null : after-state.before,
        drift: after === null || latestZoom === null ? null : latestZoom-after,
        observedGesture: after !== null};
      steps.push(row);
      if (state.before === null || after === null) {
        errors.push(name + ': no native user-triggered camera zoom event; gesture unverified.');
      } else if (row.drift !== null && Math.abs(row.drift) > .4) {
        errors.push(name + ': camera zoom changed after fingers lifted (possible snap-back): '
          + row.drift.toFixed(2));
      }
      starts.delete(name);
    }
  }
  if (!baselineSeen) errors.push('Missing BASELINE marker.');
  if (!complete) errors.push('Android UI test did not reach COMPLETE.');
  for (const key of baseNames) {
    if (!steps.some(step=>step.name===key)) errors.push('Missing physical gesture: ' + key);
  }
  const zoomIn = steps.filter(r=>r.name.startsWith('in') && r.delta !== null && r.delta > .1);
  const zoomOut = steps.filter(r=>r.name.startsWith('out') && r.delta !== null && r.delta < -.1);
  if (!zoomIn.length) errors.push('Two-finger zoom IN did not increase camera zoom.');
  if (!zoomOut.length) errors.push('Two-finger zoom OUT did not decrease camera zoom.');
  // Camera gestures passing while no sharper native image has ever rendered
  // would leave the original UX complaint undetected.
  if (!imageRequests.length) errors.push('No sharper native map image was requested.');
  if (!imageRendered.length) errors.push('No sharper native map image finished rendering.');
  const durations=imageRendered.map(x=>x.elapsedMs).sort((a,b)=>a-b);
  const medianMs=durations.length?durations[Math.floor(durations.length/2)]:null;
  return {passed:errors.length===0,steps,errors,
    imageRefresh:{requested:imageRequests.length,rendered:imageRendered.length,
      samples:imageRendered,medianMs},
    notes:[
    'Screenshots require a separate visual review for clipped maps, duplicates and Karam alignment.',
    'A passing camera trace does not independently prove raster image quality.'
  ]};
}

function selfTest() {
  let lines = ['ReactNativeJS: KHASRA_ZOOM_EVENT {"type":"camera","zoom":15,"userInteraction":false}',
    'KhasraZoomUITest: BASELINE'];
  let zoom = 15;
  for (const name of baseNames) {
    lines.push('KhasraZoomUITest: BEFORE ' + name);
    if (name.startsWith('in')) zoom += .4;
    else if (name.startsWith('out')) zoom -= .4;
    lines.push('ReactNativeJS: KHASRA_ZOOM_EVENT {"type":"camera","zoom":'
      + zoom + ',"userInteraction":true}');
    lines.push('KhasraZoomUITest: AFTER ' + name);
    lines.push('KhasraZoomUITest: SETTLED ' + name);
  }
  lines.push('ReactNativeJS: KHASRA_ZOOM_EVENT {"type":"image_requested","window":"aabb","delay_ms":180}');
  lines.push('ReactNativeJS: KHASRA_ZOOM_EVENT {"type":"detail_native_rendered","window":"aabb","elapsed_ms":650}');
  lines.push('KhasraZoomUITest: COMPLETE');
  const valid = inspectZoomLog(lines.join('\n'));
  if (!valid.passed) throw new Error('Synthetic valid trace failed: ' + valid.errors.join('; '));
  const snapped = [...lines];
  const settledIndex = snapped.findIndex(line=>line==='KhasraZoomUITest: SETTLED in01');
  snapped.splice(settledIndex,0,
    'ReactNativeJS: KHASRA_ZOOM_EVENT {"type":"camera","zoom":13,"userInteraction":false}');
  const bad = inspectZoomLog(snapped.join('\n'));
  if (bad.passed || !bad.errors.some(x=>x.includes('snap-back'))) {
    throw new Error('Synthetic snap-back was not rejected.');
  }
  if (inspectZoomLog('KhasraZoomUITest: COMPLETE').passed) {
    throw new Error('Missing actual gestures were incorrectly accepted.');
  }
  const missingRendered=inspectZoomLog(lines.filter(x=>!x.includes('detail_native_rendered')).join('\n'));
  if (missingRendered.passed || !missingRendered.errors.some(x=>x.includes('finished rendering'))) {
    throw new Error('Missing native image render was incorrectly accepted.');
  }
  console.log('Camera trace parser self-test passed (valid, snap-back, missing gestures).');
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g,'/'))) {
  if (process.argv.includes('--self-test')) {
    selfTest();
  } else {
    const path = process.argv[2];
    if (!path) throw new Error('Usage: node scripts/verify-android-zoom-trace.mjs <logcat.txt> [report.json]');
    const result = inspectZoomLog(readFileSync(path,'utf8'));
    const output = process.argv[3];
    if (output) writeFileSync(output,JSON.stringify(result,null,2)+'\n','utf8');
    console.log(JSON.stringify(result,null,2));
    if (!result.passed) process.exitCode = 1;
  }
}
