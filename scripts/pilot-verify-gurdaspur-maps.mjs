// One-off, human-reviewed pilot. Never changes Supabase or public map status.
// Intentionally requires an explicit flag and a fixed 20-village manifest.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { probeVillage, pause, SourcePause } from './lib/probe-bhunaksha-map.mjs';

if (process.argv.length!==3 || process.argv[2]!=='--run') {
  console.error('Usage: node scripts/pilot-verify-gurdaspur-maps.mjs --run');
  process.exitCode=1;
} else {
  const manifest=JSON.parse(await readFile(new URL('./data/gurdaspur-map-pilot-20.json',import.meta.url),'utf8'));
  const entries=manifest.entries;
  if(manifest.districtCode!=='08' || !Array.isArray(entries) || entries.length!==20 ||
    new Set(entries.map(e=>e.gisCode)).size!==20 ||
    entries.some(e=>!/^08\d{13,15}$/.test(e.gisCode)||!/^\d{3}$/.test(e.tehsilCode)||
      !/^\d{1,12}$/.test(e.villageCode)||typeof e.label!=='string'||e.label.length>80))
    throw new Error('Invalid 20-entry, Gurdaspur-only test manifest');

  const directory=resolve(process.env.PILOT_OUTPUT_DIR || 'map-pilot-output');
  await mkdir(directory,{recursive:true});
  const output={purpose:'read-only map diagnostics, not an approved raster publication',
    startedAt:new Date().toISOString(),source:'Punjab BhuNaksha',districtCode:'08',
    expected:20,completed:0,stoppedEarly:false,results:[]};
  for (const entry of entries) {
    let probe;
    try{probe=await probeVillage(entry)}
    catch(e){
      if(!(e instanceof SourcePause))throw e;
      output.stoppedEarly=true;
      output.stopReason='Bhunkasha returned access/rate-limit status '+e.status;
      console.error('Stopping without retries after source HTTP '+e.status);
      break;
    }
    const result=probe.result;
    for(const [suffix,key] of [['full','fullBytes'],['center','tileBytes']]) {
      if(!probe[key])continue;
      const filename=`${entry.gisCode}-${suffix}.png`;
      await writeFile(resolve(directory,filename),probe[key]);
      result[suffix+'Png']=filename;
      result[suffix+'Sha256']=createHash('sha256').update(probe[key]).digest('hex');
    }
    output.completed++;
    output.results.push(result);
    output.lastUpdatedAt=new Date().toISOString();
    await writeFile(resolve(directory,'audit.json'),JSON.stringify(output,null,2)+'\n');
    console.log(`[${output.completed}/20] ${entry.gisCode} ${entry.label} — ${result.status}`);
    await pause(1800); // Additional spacing above individual 1.7-second request gaps.
  }
  output.finishedAt=new Date().toISOString();
  await writeFile(resolve(directory,'audit.json'),JSON.stringify(output,null,2)+'\n');
  console.log('Pilot summary:',JSON.stringify({
    checked:output.completed,expected:output.expected,stoppedEarly:output.stoppedEarly,
    statuses:output.results.reduce((out,row)=>(out[row.status]=(out[row.status]||0)+1,out),{}),
  }));
  if(output.stoppedEarly||output.completed!==20)process.exitCode=2;
}
