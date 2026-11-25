// Exercise the Android test renderer and web app against deterministic, same-origin fixtures.
import {createServer} from 'node:http';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,extname} from 'node:path';
import {spawn} from 'node:child_process';
import {PNG} from 'pngjs';
import assert from 'node:assert/strict';

const village='565eb9e2-e822-4a13-826a-fdac55f6a2d5';
const bounds=[75.1718418934702,31.9564172336384,75.1879304925108,31.9706891868026];
const district={code:'04',name:'Jalandhar'};
const tehsil={code:'005',name:'Nakodar'};
const uggi={id:village,name:'ਉੱਗੀ-1',code:'0808904533628011',district,tehsil,aliases:[{name:'Uggi-1',type:'human_reviewed'}]};
const other={...uggi,id:'565eb9e2-e822-4a13-826a-fdac55f6a2d6',name:'ਉੱਗੀ-2',aliases:[]};
const parcel={villageId:village,plotId:'plot-1',khasra:'10//21',bounds,areaRaw:'5',mapAreaRaw:'4046.856422321362',estimatedMapAreaSqFt:43559.99,checkedAt:'2026-11-24',
  ownershipAvailable:true,owners:[
    {fullName:'ਟੈਸਟ ਸਿੰਘ ਪੁੱਤਰ ਕਰਤਾਰ ਸਿੰਘ ਪੋਤਰਾ ਸੇਵਾ ਸਿੰਘ',share:'1/7',khewat:'57',fieldArea:'2 ਕਨਾਲ',landType:'Agricultural'},
    {fullName:'ਟੈਸਟ ਸਿੰਘ ਪੁੱਤਰ ਮੋਹਨ ਸਿੰਘ ਪੋਤਰਾ ਬਾਵਾ ਸਿੰਘ',share:'1/3',khewat:'89'},
  ],notice:'Fixture source notice'};
let requested=0, metadata=0, overlayRequests=0, detailRequests=0, failImage=false;
let finishParcelLookup;
let failParcelDetail=false;
const parcelDetailRequests=[];
const dist=resolve('dist');
const server=createServer(async(req,res)=>{
 try{
  const u=new URL(req.url,'http://localhost');
  const json=(data,status=200)=>{
   res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));
  };
  if(u.pathname==='/api/villages/browse'){
   return json(u.searchParams.has('district')
    ? {items:[tehsil],villages:[uggi,other],total:2,limit:50,page:0}
    : {items:[district],villages:[],total:0,limit:0,page:0});
  }
  if(u.pathname==='/api/villages')return json({villages:[uggi,other]});
  if(u.pathname==='/api/villages/map'){
   if(u.searchParams.get('village')===other.id)return json({village:other,available:false,bounds:null});
   assert.equal(u.searchParams.get('village'),village);metadata++;
   return json({village:uggi,available:true,bounds,tilePath:'/api/punjab/village-tiles'});
  }
  if(u.pathname==='/api/villages/karam')return json({available:true,measurementTilePath:'/api/punjab/village-tiles?overlay=length-krm'});
  if(u.pathname==='/api/punjab/parcel-at'){
   await new Promise(resolve=>{finishParcelLookup=resolve;});
   return json(parcel);
  }
  if(u.pathname==='/api/punjab/parcel-search')return json({
   results:[{khasra:parcel.khasra,plotId:parcel.plotId},{khasra:parcel.khasra,plotId:'plot-2'}],
  });
  if(u.pathname==='/api/punjab/village-owners'){
   assert.equal(req.method,'POST');
   const chunks=[];
   for await (const chunk of req) chunks.push(chunk);
   const input=JSON.parse(Buffer.concat(chunks).toString());
   if(input.village===other.id)return json({available:false});
   assert.equal(input.village,village);
   const checkedAt=parcel.checkedAt;
   if(input.name==='ਟੈਸਟ') return json({available:true,checkedAt,nextOffset:null,
    items:parcel.owners.map((owner,i)=>({key:String(i).repeat(64),fullName:owner.fullName}))});
   assert.equal(input.ownerKey,'0'.repeat(64));
   return json({available:true,checkedAt,nextOffset:null,items:[
    {khasra:parcel.khasra,plotId:'plot-2',records:[{share:'1/7',khewat:'57'}]},
   ]});
  }
  if(u.pathname==='/api/punjab/parcel-detail'){
   assert.equal(u.searchParams.get('village'),village);
   assert.equal(u.searchParams.get('khasra'),parcel.khasra);
   const plotId=u.searchParams.get('plotId');
   parcelDetailRequests.push(plotId);
   return failParcelDetail?json({error:'Fixture parcel unavailable'},503):json({...parcel,plotId});
  }
  if(u.pathname==='/api/punjab/village-image'||u.pathname==='/api/punjab/parcel-highlight'){
   assert.equal(u.searchParams.get('village'),village);
   const highlight=u.pathname.endsWith('parcel-highlight'),overlay=u.searchParams.has('overlay');
   const width=Number(u.searchParams.get('width')??256),height=Number(u.searchParams.get('height')??256);
   assert(width>=256&&width<=1024&&height>=256&&height<=1024);
   if(failImage&&!overlay&&!highlight)return json({error:'Fixture image failure'},503);
   if(!highlight){
    requested++;
    if(overlay)overlayRequests++;
    else if(Number(u.searchParams.get('east'))-Number(u.searchParams.get('west'))<0.012)detailRequests++;
   }
   const png=new PNG({width,height});
   for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=(y*width+x)*4,ink=x%56<3||y%56<3;
    png.data[i]=overlay?150:ink?0:249;
    png.data[i+1]=overlay?22:ink?0:245;
    png.data[i+2]=overlay?22:ink?0:232;
    png.data[i+3]=highlight?0:overlay&&!ink?0:255;
   }
   res.writeHead(200,{'Content-Type':'image/png'});res.end(PNG.sync.write(png));return;
  }
  const path=resolve(dist,'.'+(u.pathname==='/'?'/index.html':u.pathname));
  if(!path.startsWith(dist+'/'))throw Error('invalid static path');
  const content=await readFile(path);
  res.writeHead(200,{'Content-Type':({'html':'text/html','js':'text/javascript','css':'text/css'}[extname(path).slice(1)]??'application/octet-stream')});
  res.end(content);
 }catch{res.writeHead(404);res.end();}
});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const port=server.address().port;
const profile=await mkdtemp(resolve(tmpdir(),'khasra-ol-'));
let chrome,ws;
try{
 const chromeBin=process.env.CHROME_BIN||'google-chrome';
 chrome=spawn(chromeBin,[
  '--headless','--no-sandbox','--disable-dev-shm-usage','--disable-gpu',
  '--disable-background-networking','--no-first-run','--no-default-browser-check',
  '--remote-debugging-address=127.0.0.1','--remote-debugging-port=0',
  '--user-data-dir='+profile,'--window-size=412,850','about:blank',
 ],{stdio:['ignore','ignore','pipe']});
 let devtools='',launchError;
 chrome.stderr.on('data',chunk=>{devtools=(devtools+chunk).slice(-4000);});
 chrome.on('error',error=>{launchError=error;});
 let devPort;
 for(let i=0;i<300;i++){
  if(launchError||chrome.exitCode!==null||chrome.signalCode!==null)break;
  const activePort=await readFile(resolve(profile,'DevToolsActivePort'),'utf8').catch(()=>null);
  const match=activePort?.match(/^(\d+)\r?\n/)??devtools.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/);
  if(match){devPort=match[1];break;}
  await sleep(100);
 }
 assert(devPort,`Chrome did not start (${chromeBin}): ${launchError?.message??devtools}`);
 const tabs=await(await fetch('http://127.0.0.1:'+devPort+'/json/list')).json();
 ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true});});
 let id=0;const pending=new Map();const errors=[];
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const [r,j]=pending.get(m.id);pending.delete(m.id);m.error?j(Error(JSON.stringify(m.error))):r(m.result);}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);});
 const call=(method,params={})=>new Promise((r,j)=>{const n=++id;pending.set(n,[r,j]);ws.send(JSON.stringify({id:n,method,params}));});
 await call('Runtime.enable');await call('Page.enable');
 await call('Emulation.setDeviceMetricsOverride',{width:412,height:780,deviceScaleFactor:2.5,mobile:true});
 await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
 await call('Page.addScriptToEvaluateOnNewDocument',{source:'window.__bridge=[];window.ReactNativeWebView={postMessage:m=>window.__bridge.push(JSON.parse(m))};'});
 await call('Page.navigate',{url:'http://127.0.0.1:'+port+'/android-map-pilot.html?village='+village});
 const inspect=async()=>(await call('Runtime.evaluate',{expression:`(()=>{const canvases=[...document.querySelectorAll('#pilot-map canvas')];let ink=0;for(const c of canvases){if(!c.width||!c.height)continue;const ctx=c.getContext('2d');if(!ctx)continue;const p=ctx.getImageData(0,0,c.width,c.height).data;for(let i=0;i<p.length;i+=4)if(p[i+3]>0&&p[i]<60&&p[i+1]<60&&p[i+2]<60)ink++;}return {state:document.documentElement.dataset.mapState,ink,bridge:window.__bridge??[],size:[innerWidth,innerHeight],status:document.getElementById('pilot-status')?.textContent};})()`,returnByValue:true})).result.value;
 let result;
 for(let i=0;i<120;i++){result=await inspect();if(result?.state==='error'||(result?.state==='ready'&&result.ink>50))break;await sleep(250);}
 assert(result?.state==='ready'&&result.ink>50,'Actual map not rendered: '+JSON.stringify({result,requested,metadata,errors}));
 assert(result.bridge.some(x=>x.type==='ready'&&x.village===village),'Bridge did not report ready');
 await call('Runtime.evaluate',{expression:'window.__bridge=[];window.khasraPilotHello();'});
 const replay=await inspect();assert(replay.bridge.some(x=>x.type==='ready'),'Readiness replay failed');
 assert(requested>0&&metadata===1);
 console.log('OpenLayers rendered visible map pixels and replayed readiness:',JSON.stringify({requested,metadata,ink:result.ink,size:result.size}));

 const evaluate=async expression=>{
  const response=await call('Runtime.evaluate',{expression,returnByValue:true});
  if(response.exceptionDetails)throw Error(response.exceptionDetails.exception?.description??response.exceptionDetails.text);
  return response.result.value;
 };
 const waitFor=async(predicate,label)=>{
  for(let i=0;i<100;i++){if(await predicate())return;await sleep(100);}
  assert.fail('Web app did not reach: '+label);
 };
 const button=text=>'[...document.querySelectorAll("button")].find(b=>b.offsetWidth&&b.textContent.trim().includes('+JSON.stringify(text)+'))';
 const click=async text=>{
  await waitFor(()=>evaluate('Boolean('+button(text)+')'),text);
  await evaluate(button(text)+'.click()');
 };
 const hasText=text=>evaluate('document.body.innerText.includes('+JSON.stringify(text)+')');
 const ink=overlay=>evaluate(`(()=>{let ink=0;for(const c of document.querySelectorAll('.map-canvas canvas')){
   if(!c.width||!c.height)continue;
   const p=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
   for(let i=0;i<p.length;i+=4)if(p[i+3]>200&&p[i]<${overlay?185:55}&&p[i]>${overlay?120:-1}&&p[i+1]<55&&p[i+2]<55)ink++;
  }return ink;})()`);
 const fill=(selector,value)=>evaluate(`(()=>{const input=document.querySelector(${JSON.stringify(selector)});
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});
  input.dispatchEvent(new Event('input',{bubbles:true}));})()`);

 await call('Page.navigate',{url:'http://127.0.0.1:'+port+'/'});
 await click('Search by owner');
 await click('Choose a village');
 await click('Search village');
 await fill('.village-input','uggi');
 await click('ਉੱਗੀ-2');
 await fill('#village-owner-name','ਟੈਸਟ');
 await click('Search owners');
 await waitFor(()=>hasText('Owner search is not available yet for this village'),'incomplete ownership coverage');
 await click('Change village');
 await click('Search village');
 await fill('.village-input','uggi');
 await click('ਉੱਗੀ-1');
 await fill('#village-owner-name','ਟੈਸਟ');
 await click('Search owners');
 await waitFor(()=>hasText('Choose a recorded name'),'owner candidate results');
 await click(parcel.owners[0].fullName);
 await waitFor(()=>hasText('Recorded share 1/7 · Khewat 57'),'recorded share for the selected name');
 await click('View on map');
 await click('View parcel details');
 assert.equal(parcelDetailRequests.at(-1),'plot-2','duplicate khasra opens the exact selected plot');
 await click('⌂Home');
 await click('View village map');
 await click('Jalandhar');
 await click('Nakodar');
 await waitFor(()=>hasText('Showing 1–2 of 2'), 'district and tehsil results');
 await click('Search village');
 await fill('.village-input','uggi');
 await click('ਉੱਗੀ-1');
 await waitFor(async()=>await ink(false)>50,'rendered cadastral pixels');
 await waitFor(async()=>overlayRequests>0&&await ink(true)>30,'Karam renders by default');
 await click('✓ Karam labels');
 await waitFor(async()=>await ink(true)===0,'Karam toggle removes the source image');
 await click('Show Karam labels');
 await waitFor(async()=>await ink(true)>30,'Karam toggle brings back the source image');
 const initialDetailRequests=detailRequests;
 await click('+');
 await sleep(400);
 await click('+');
 await waitFor(()=>detailRequests>initialDetailRequests,'zoom detail request');
 await click('Fit map');
 await sleep(500);
 const tapParcel=async()=>{
  finishParcelLookup=undefined;
  const tap=await evaluate(`(()=>{const b=document.querySelector('.map-canvas').getBoundingClientRect();
    return {x:b.x+b.width/2,y:b.y+b.height*.43};})()`);
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[tap]});
  await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await waitFor(()=>hasText('Finding parcel from BhuNaksha…'),'parcel lookup loading status');
  await waitFor(()=>typeof finishParcelLookup==='function','parcel request received by fixture');
 };
 const cardIsCentered=()=>evaluate(`(() => {
   const map = document.querySelector('.map-area').getBoundingClientRect();
   const card = document.querySelector('.parcel-lookup-card').getBoundingClientRect();
   return Math.abs(map.x + map.width / 2 - card.x - card.width / 2) < 2 &&
     Math.abs(map.y + map.height / 2 - card.y - card.height / 2) < 2;
 })()`);
 await tapParcel();
 assert(await cardIsCentered(),'Parcel lookup card should be centered above the map');
 finishParcelLookup();
 await waitFor(()=>evaluate('Boolean(document.querySelector(".parcel-result-card"))'),'parcel result card');
 assert(await cardIsCentered(),'Parcel result card should be centered above the map');
 assert.equal(await hasText('Finding parcel from BhuNaksha…'),false);
 await evaluate(`document.querySelector('[aria-label="Close parcel summary"]').click()`);
 await waitFor(()=>hasText('Tap a parcel on the map'),'dismissed parcel result');
 await click('Fit map');
 await sleep(500);
 await tapParcel();
 finishParcelLookup();
 await click('View parcel details');
 await waitFor(async()=>await hasText('Map area (BhuNaksha value)')&&await hasText('43,560 sq ft'),
   'original area and square-foot estimate');
 await click('Save this field');
 await fill('#field-label','ਘਰ ਵਾਲਾ ਖੇਤ');
 await click('Save · ਸੰਭਾਲੋ');
 await waitFor(()=>hasText('Saved to My Fields'),'named saved field');
 await click('Ownership');
 await waitFor(()=>hasText('Showing 2 of 2 BhuNaksha entries'),'unfiltered ownership entries');
 await fill('#owner-name','ਟੈਸਟ ਸਿੰਘ');
 await waitFor(()=>hasText('Showing 2 of 2 BhuNaksha entries'),'same first name keeps both families visible');
 await fill('#owner-name','ਸੇਵਾ  ਸਿੰਘ');
 await waitFor(async()=>await hasText(parcel.owners[0].fullName) && await hasText('2 ਕਨਾਲ') && await hasText('1/7') &&
   !(await hasText(parcel.owners[1].fullName)), 'grandfather name filters to the matching ownership details');
 await fill('#owner-name','No such owner');
 await waitFor(()=>hasText('No matching owner name'),'empty name search');
 await click('Clear name search');
 await waitFor(()=>hasText(parcel.owners[1].fullName),'clearing the filter restores all entries');
 await click('♙Owner');
 await click('Open ownership for Khasra 10//21');
 await waitFor(()=>hasText('Search owner or family name'),'Owner shortcut opens Ownership tab');
 await click('⌕Khasra');
 await fill('#khasra','10//21');
 await click('⌕ Search khasra');
 await waitFor(()=>hasText('2 matching parcels'),'duplicate khasra results');
 await evaluate('[...document.querySelectorAll(".results-group .action-card")][1].click()');
 await click('More');
 await waitFor(()=>hasText('plot-2'),'second parcel details');
 await click('Land details');
 await click('Save this field');
 await click('Save · ਸੰਭਾਲੋ');
 await waitFor(()=>hasText('Saved to My Fields'),'unnamed saved field with identical khasra');
 await call('Page.reload');
 await click('My Fields · ਮੇਰੇ ਖੇਤ');
 await waitFor(()=>hasText('ਘਰ ਵਾਲਾ ਖੇਤ'),'named field survives reload');
 assert.equal(await evaluate('document.querySelectorAll(".saved-field").length'),2);
 failParcelDetail=true;
 await click('ਘਰ ਵਾਲਾ ਖੇਤ');
 await waitFor(()=>hasText('Fixture parcel unavailable'),'retryable field lookup failure');
 failParcelDetail=false;
 await click('ਘਰ ਵਾਲਾ ਖੇਤ');
 await click('View parcel details');
 assert.equal(parcelDetailRequests.at(-1),'plot-1');
 await click('Saved to My Fields');
 await evaluate(`document.querySelector('[aria-label="Remove ਘਰ ਵਾਲਾ ਖੇਤ"]').click()`);
 assert.equal(await evaluate('document.querySelectorAll(".saved-field").length'),1);
 await click('Khasra 10//21');
 await click('View parcel details');
 assert.equal(parcelDetailRequests.at(-1),'plot-2');
 await click('‹');
 await click('✓ Karam labels');
 await waitFor(async()=>await ink(true)===0,'Karam disabled before switching villages');
 const overlaysBeforeSwitch=overlayRequests;
 await click('Village ▾');
 await click('Search village');
 await fill('.village-input','uggi');
 await click('ਉੱਗੀ-2');
 await waitFor(()=>hasText('Live map unavailable'),'unavailable source state');
 await click('Choose village');
 await click('Search village');
 await fill('.village-input','uggi');
 failImage=true;
 await click('ਉੱਗੀ-1');
 await waitFor(()=>hasText('Could not render the cadastral map.'),'map error state');
 failImage=false;
 await click('Retry live map');
 await waitFor(async()=>await ink(false)>50,'map pixels after retry');
 await waitFor(()=>evaluate('Boolean('+button('Show Karam labels')+')'),'Karam stays off after switching villages and retrying');
 assert.equal(overlayRequests,overlaysBeforeSwitch,'Disabled Karam should make no new image requests');
 await call('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 assert(await evaluate('document.documentElement.scrollWidth<=innerWidth'),'Desktop layout overflows horizontally');
 assert.deepEqual(errors,[]);
 console.log('Web app rendered the cadastral map and Karam, filtered BhuNaksha owners by family name, reopened exact bookmarks after a reload and recovered after a failed image.');
}catch(e){console.error(e);process.exitCode=1;}
finally{ws?.close();chrome?.kill();server.close();await sleep(300);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
