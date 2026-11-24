import { sensibleBounds, imageWindowUrl } from '../../shared/map-image';
import type { Bounds } from '../../shared/villages';

export function pilotVillage(value:unknown):string|null {
 return typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)?value:null;
}
export function pilotImagePath(village:string,wms:string,karam:boolean):string|null {
 if(!pilotVillage(village))return null;
 const p=new URL(wms,'https://khasra.netlify.app').searchParams;
 const b=sensibleBounds(p.get('BBOX')?.split(',').map(Number));
 const w=Number(p.get('WIDTH')),h=Number(p.get('HEIGHT'));
 if(!b||!Number.isInteger(w)||!Number.isInteger(h)||w<=0||h<=0||
   b[0]<73||b[2]>79||b[1]<28||b[3]>35||b[2]-b[0]>.7||b[3]-b[1]>.7)return null;
 const scale=Math.min(1,1024/Math.max(w,h));
 return imageWindowUrl(village,{bounds:b,width:Math.max(256,Math.round(w*scale)),height:Math.max(256,Math.round(h*scale))},karam);
}
export function pilotFit(value:unknown):Bounds|null {
 const b=sensibleBounds(value);
 return b&&b[0]>=73&&b[2]<=79&&b[1]>=28&&b[3]<=35?b:null;
}
export function pilotPlot(value:unknown):string|null {
 return typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value)?value:null;
}
