// Exercise the actual compiled OpenLayers page with a deterministic same-origin
// WMS fixture. No external Punjab traffic and no production owner data.
import {createServer} from 'node:http';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,extname} from 'node:path';
import {spawn} from 'node:child_process';
import {PNG} from 'pngjs';
import assert from 'node:assert/strict';

const village='565eb9e2-e822-4a13-826a-fdac55f6a2d5';
const bounds=[75.1718418934702,31.9564172336384,75.1879304925108,31.9706891868026];
let requested=0, metadata=0;
const dist=resolve('dist');
const server=createServer(async(req,res)=>{
 try{
  const u=new URL(req.url,'http://localhost');
  if(u.pathname==='/api/villages/map'){
   assert.equal(u.searchParams.get('village'),village);metadata++;
   res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({village:{id:village},available:true,bounds}));return;
  }
  if(u.pathname==='/api/punjab/village-image'){
   assert.equal(u.searchParams.get('village'),village);
   const width=Number(u.searchParams.get('width')),height=Number(u.searchParams.get('height'));
   assert(width>=256&&width<=1024&&height>=256&&height<=1024);
   requested++;
   const png=new PNG({width,height});
   for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=(y*width+x)*4,ink=x%56<3||y%56<3;
    png.data[i]=ink?0:249;png.data[i+1]=ink?0:245;png.data[i+2]=ink?0:232;png.data[i+3]=255;
   }
   res.writeHead(200,{'Content-Type':'image/png'});res.end(PNG.sync.write(png));return;
  }
  const path=resolve(dist,'.'+u.pathname);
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
 chrome=spawn(process.env.CHROME_BIN||'google-chrome',['--headless','--no-sandbox','--disable-dev-shm-usage','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=412,850','about:blank'],{stdio:['ignore','ignore','pipe']});
 let devtools='';
 chrome.stderr.on('data',b=>{devtools+=b.toString();});
 let devPort;
 for(let i=0;i<100;i++){const m=devtools.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/);if(m){devPort=m[1];break;}await sleep(100);}
 assert(devPort,'Chrome did not start');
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
}catch(e){console.error(e);process.exitCode=1;}
finally{ws?.close();chrome?.kill();server.close();await sleep(300);await rm(profile,{recursive:true,force:true}).catch(()=>{});}
