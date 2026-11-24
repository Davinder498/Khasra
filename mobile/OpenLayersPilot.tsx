import {useEffect,useMemo,useRef,useState} from 'react';
import {StyleSheet} from 'react-native';
import {WebView,type WebViewMessageEvent} from 'react-native-webview';
import type {Bounds} from '../shared/villages';

const HOST='https://khasra.netlify.app';
export type PilotFitRequest={seq:number;bounds:Bounds;parcel:boolean};
type Props={village:string;karam:boolean;plot:string|null;fit:PilotFitRequest|null;onReady:()=>void;onTap:(lon:number,lat:number)=>void;onError:()=>void};

export function OpenLayersPilot({village,karam,plot,fit,onReady,onTap,onError}:Props){
 const ref=useRef<WebView>(null);
 const [initialized,setInitialized]=useState(false);
 const loaded=useRef(false);
 const url=HOST+'/android-map-pilot.html?village='+encodeURIComponent(village);
 const source=useMemo(()=>({uri:url}),[url]);
 useEffect(()=>{
  if(!initialized)return;
  const command={village,karam,plot,fitSeq:fit?.seq??0,fitBounds:fit?.bounds??null,parcel:fit?.parcel??false};
  // Serialize twice so no source value can inject JavaScript into the bridge.
  ref.current?.injectJavaScript('window.khasraPilotUpdate?.(JSON.parse('+JSON.stringify(JSON.stringify(command))+'));true;');
 },[initialized,village,karam,plot,fit]);
 function receive(e:WebViewMessageEvent){
  if(e.nativeEvent.url!==url||e.nativeEvent.data.length>1024)return;
  let msg:Record<string,unknown>;
  try{msg=JSON.parse(e.nativeEvent.data);}catch{return;}
  if(!msg||msg.village!==village)return;
  if(msg.type==='initialized')setInitialized(true);
  else if(msg.type==='ready'){loaded.current=true;onReady();}
  else if(msg.type==='error'&&!loaded.current)onError();
  else if(msg.type==='tap'&&typeof msg.lon==='number'&&typeof msg.lat==='number'&&
    Number.isFinite(msg.lon)&&Number.isFinite(msg.lat)&&msg.lon>=73&&msg.lon<=79&&msg.lat>=28&&msg.lat<=35)
   onTap(msg.lon,msg.lat);
 }
 return <WebView ref={ref} testID="openlayers-map-pilot" source={source}
  style={StyleSheet.absoluteFill} originWhitelist={[HOST]}
  onShouldStartLoadWithRequest={request=>request.url===url}
  onMessage={receive} onError={()=>onError()}
  onHttpError={e=>{if(e.nativeEvent.url===url&&!loaded.current)onError();}}
  javaScriptEnabled domStorageEnabled={false} sharedCookiesEnabled={false}
  thirdPartyCookiesEnabled={false} allowFileAccess={false} allowFileAccessFromFileURLs={false}
  allowUniversalAccessFromFileURLs={false} mixedContentMode="never"
  setSupportMultipleWindows={false} scrollEnabled={false} overScrollMode="never"
  showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false}/>;
}
