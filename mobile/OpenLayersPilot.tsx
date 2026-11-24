import {useEffect,useMemo,useRef,useState} from 'react';
import {StyleSheet,View} from 'react-native';
import {WebView,type WebViewMessageEvent} from 'react-native-webview';
import type {Bounds} from '../shared/villages';

const HOST='https://khasra.netlify.app';
export type PilotFitRequest={seq:number;bounds:Bounds;parcel:boolean};
type Props={village:string;karam:boolean;plot:string|null;fit:PilotFitRequest|null;onReady:()=>void;onTap:(lon:number,lat:number)=>void;onError:(message:string)=>void};

export function OpenLayersPilot({village,karam,plot,fit,onReady,onTap,onError}:Props){
 const ref=useRef<WebView>(null);
 const [initialized,setInitialized]=useState(false);
 const loaded=useRef(false);
 const failed=useRef(false);
 const stage=useRef('opening the map page');
 const errorRef=useRef(onError);
 errorRef.current=onError;
 const url=HOST+'/android-map-pilot.html?village='+encodeURIComponent(village);
 const source=useMemo(()=>({uri:url}),[url]);
 function fail(message:string){
  if(loaded.current||failed.current)return;
  failed.current=true;
  errorRef.current(message);
 }
 useEffect(()=>{
  const timeout=setTimeout(()=>{
   if(!loaded.current&&!failed.current){
    failed.current=true;
    errorRef.current('OpenLayers timed out while '+stage.current+'.');
   }
  },65000);
  return()=>clearTimeout(timeout);
 },[url]);
 useEffect(()=>{
  if(!initialized)return;
  const command={village,karam,plot,fitSeq:fit?.seq??0,fitBounds:fit?.bounds??null,parcel:fit?.parcel??false};
  ref.current?.injectJavaScript('window.khasraPilotUpdate?.(JSON.parse('+JSON.stringify(JSON.stringify(command))+'));true;');
 },[initialized,village,karam,plot,fit]);
 function receive(e:WebViewMessageEvent){
  if(e.nativeEvent.url!==url||e.nativeEvent.data.length>1024)return;
  let msg:Record<string,unknown>;
  try{msg=JSON.parse(e.nativeEvent.data);}catch{return;}
  if(!msg||msg.village!==village||failed.current)return;
  if(msg.type==='initialized'){stage.current='rendering the first image';setInitialized(true);}
  else if(msg.type==='ready'){
   setInitialized(true);
   if(!loaded.current){loaded.current=true;onReady();}
  }
  else if(msg.type==='error'&&!loaded.current)
   fail(typeof msg.message==='string'&&msg.message.length<=180?msg.message:'OpenLayers could not render the first image.');
  else if(msg.type==='tap'&&loaded.current&&typeof msg.lon==='number'&&typeof msg.lat==='number'&&
    Number.isFinite(msg.lon)&&Number.isFinite(msg.lat)&&msg.lon>=73&&msg.lon<=79&&msg.lat>=28&&msg.lat<=35)
   onTap(msg.lon,msg.lat);
 }
 return <View style={StyleSheet.absoluteFill} collapsable={false}>
  <WebView ref={ref} testID="openlayers-map-pilot" source={source}
   style={styles.webview} containerStyle={styles.webview} originWhitelist={[HOST]}
   onShouldStartLoadWithRequest={request=>request.url===url}
   onLoadEnd={()=>{
    if(!loaded.current)stage.current='waiting for map initialization';
    // Recover readiness if the initial page message preceded native registration.
    ref.current?.injectJavaScript('window.khasraPilotHello?.();true;');
   }}
   onMessage={receive} onError={()=>fail('OpenLayers map page could not be opened.')}
   onHttpError={e=>{if(e.nativeEvent.url===url)fail('OpenLayers map page HTTP '+e.nativeEvent.statusCode+'.');}}
   javaScriptEnabled domStorageEnabled={false} sharedCookiesEnabled={false}
   thirdPartyCookiesEnabled={false} allowFileAccess={false} allowFileAccessFromFileURLs={false}
   allowUniversalAccessFromFileURLs={false} mixedContentMode="never"
   setSupportMultipleWindows={false} scrollEnabled={false} overScrollMode="never"
   showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false}/>
 </View>;
}
const styles=StyleSheet.create({webview:{flex:1,backgroundColor:'#f9f5e8'}});
