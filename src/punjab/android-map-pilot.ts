import Map from 'ol/Map.js';
import View from 'ol/View.js';
import ImageLayer from 'ol/layer/Image.js';
import ImageWMS from 'ol/source/ImageWMS.js';
import TileLayer from 'ol/layer/Tile.js';
import XYZ from 'ol/source/XYZ.js';
import {defaults as interactions} from 'ol/interaction/defaults.js';
import {transformExtent,toLonLat} from 'ol/proj.js';
import {pilotVillage,pilotImagePath,pilotFit,pilotPlot} from './android-map-pilot-contract';
import 'ol/ol.css';
import './android-map-pilot.css';

declare global {
 interface Window {
  ReactNativeWebView?:{postMessage:(message:string)=>void};
  khasraPilotUpdate?:(message:unknown)=>void;
 }
}
const q=new URLSearchParams(location.search);
const village=pilotVillage(q.get('village'));
const status=document.getElementById('pilot-status')!;
function post(type:string,more:Record<string,unknown>={}){
 window.ReactNativeWebView?.postMessage(JSON.stringify({type,village,...more}));
}
function error(text:string){status.textContent=text;post('error');}
async function start(){
 if(!village)throw Error('Select a village from the Android app.');
 const response=await fetch('/api/villages/map?village='+encodeURIComponent(village),{signal:AbortSignal.timeout(30000)});
 if(!response.ok)throw Error('Live map metadata unavailable.');
 const data=await response.json();
 const bounds=pilotFit(data?.bounds);
 if(data?.village?.id!==village||!data?.available||!bounds)throw Error('Live map unavailable.');
 // OpenLayers owns the image lifecycle and viewport overscan. No permanent
 // coarse image is switched in when the user crosses a detail boundary.
 // Request original EPSG:4326 source imagery via the existing guarded API;
 // OpenLayers handles the geographic-to-display projection.
 function original(karam:boolean){
  return new ImageWMS({
   url:location.origin+'/api/punjab/village-image',
   projection:'EPSG:4326',params:{VERSION:'1.1.1',LAYERS:karam?'OVERLAY_LAYER':'VILLAGE_MAP',FORMAT:'image/png',TRANSPARENT:true},
   ratio:1.5,hidpi:false,
   imageLoadFunction:(image,url)=>{
    const path=pilotImagePath(village!,url,karam);
    const element=image.getImage() as HTMLImageElement;
    // Invalid or excessive windows fail locally, never request an arbitrary origin.
    element.src=path??'data:image/png;base64,invalid';
   },
  });
 }
 const base=original(false),karam=original(true);
 const baseLayer=new ImageLayer({source:base});
 const karamLayer=new ImageLayer({source:karam,visible:false});
 const selectedLayer=new TileLayer<XYZ>({visible:false});
 const view=new View({projection:'EPSG:3857',minZoom:12,maxZoom:19,enableRotation:false});
 const map=new Map({target:'pilot-map',layers:[baseLayer,karamLayer,selectedLayer],view,
   controls:[],interactions:interactions({altShiftDragRotate:false,pinchRotate:false})});
 let displayed=false;
 base.on('imageloadend',()=>{
  if(!displayed){displayed=true;status.textContent='';post('ready');}
 });
 base.on('imageloaderror',()=>{
  if(!displayed)error('Live map could not be loaded.');
  else post('refresh-error');
 });
 karam.on('imageloaderror',()=>post('karam-error'));
 map.on('singleclick',event=>{
  const [lon,lat]=toLonLat(event.coordinate);
  if(Number.isFinite(lon)&&Number.isFinite(lat)&&lon>=73&&lon<=79&&lat>=28&&lat<=35)post('tap',{lon,lat});
 });
 const fit=(b:number[],parcel=false)=>view.fit(transformExtent(b,'EPSG:4326','EPSG:3857'),{
  padding:parcel?[80,55,190,55]:[24,24,55,24],duration:displayed?350:0,maxZoom:19,
 });
 map.updateSize();fit(bounds);
 let plot:string|null=null,lastFit=0;
 window.khasraPilotUpdate=(message)=>{
  if(!message||typeof message!=='object')return;
  const m=message as Record<string,unknown>;
  if(m.village!==village)return;
  karamLayer.setVisible(m.karam===true);
  const next=pilotPlot(m.plot);
  if(next!==plot){
   plot=next;
   if(plot)selectedLayer.setSource(new XYZ({url:'/api/punjab/parcel-highlight?village='+encodeURIComponent(village!)+'&plotId='+encodeURIComponent(plot)+'&z={z}&x={x}&y={y}',minZoom:12,maxZoom:19,transition:0,wrapX:false}));
   else selectedLayer.setSource(null);
   selectedLayer.setVisible(Boolean(plot));
  }
  if(typeof m.fitSeq==='number'&&m.fitSeq>lastFit){
   lastFit=m.fitSeq;
   const b=pilotFit(m.fitBounds);
   if(b)fit(b,m.parcel===true);
  }
 };
 post('initialized');
 window.addEventListener('pagehide',()=>{window.khasraPilotUpdate=undefined;map.dispose();},{once:true});
}
void start().catch(()=>error('Live map could not be opened.'));
