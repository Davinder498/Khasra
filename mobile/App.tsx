import { homeCards } from '../shared/home-cards';
import { parcelFill, parcelInk } from '../shared/map-palette';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Image, BackHandler, Platform, Pressable, SafeAreaView, ScrollView, StatusBar as NativeStatusBar,
  StyleSheet, Text, TextInput, useWindowDimensions, View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Directory, File, Paths } from 'expo-file-system';
import { Camera, ImageSource, Layer, Map, RasterSource, type CameraRef, type LngLatBounds, type StyleSpecification } from '@maplibre/maplibre-react-native';
import type { Bounds, VillageMap, KaramAvailability } from '../shared/villages';
import { apiBase, readApi } from './api';
import { formatEstimatedMapArea, parcelHighlightPath, readSavedMapAt, type LiveParcel, type KhasraMatch, type KhasraMatches, type SavedVillageMap } from '../shared/client-api';
import { VillageOwnerSearch } from './VillageOwnerSearch';
import { VillagePicker } from './VillagePicker';
import { OpenLayersPilot, type PilotFitRequest } from './OpenLayersPilot';
import { fieldKey, fieldLocation, fieldNameLimit, fieldTitle, loadFields, makeSavedField, readSavedFieldAt, updateFields, type FieldVillage, type SavedField } from '../shared/my-fields';
import { matchingOwners, ownerQueryLimit } from '../shared/owner-search';
import { fieldStorage } from './my-field-storage';
import { cadastralRasterPaint } from '../shared/raster-paint';
import { searchSavedKhasra, findSavedParcelAt, type SavedMapFeature } from '../shared/saved-map';
import { imageCorners, imageWindowForBounds, imageWindowUrl, sensibleBounds, shouldRefreshImageForCameraChange, imageWindowCoversBounds, needsDetailImage, detailImageAllowed, imageWindowKey, fitZoomForBounds, detailImageVisible, type LiveImageWindow } from '../shared/map-image';
import { downloadDetailImage, downloadDetailKaram, detailKaramRequestKey, detailKaramReenableFileName, detailRevealMatches, detailRevealReady, detailRegionAction } from '../shared/detail-image';

const wordmark = require('../shared/art/khasra.png');
const homeIcons = {
  map: require('../shared/art/map.png'),
  search: require('../shared/art/search.png'),
  owner: require('../shared/art/owner.png'),
  fields: require('../shared/art/fields.png'),
};

type Screen = 'home' | 'villages' | 'map' | 'search' | 'parcel' | 'owner' | 'owner-villages' | 'search-villages' | 'fields';
type ParcelTab = 'details' | 'owners' | 'more';
const GREEN = '#075A37';
const EMERALD = '#176844';
const LEAF = '#DCECDD';
const PAPER = '#F8F9F5';
const MIN_ZOOM_PADDING = {top:24,right:24,bottom:50,left:24} as const;

function dateOnly(date: string | null | undefined) { return date?.slice(0,10) ?? 'Unknown'; }
function Action({title,sub,icon,onPress,disabled}: {title:string;sub:string;icon:string;onPress:()=>void;disabled?:boolean}) {
  return <Pressable style={styles.actionCard} accessibilityRole="button" onPress={onPress} disabled={disabled}>
    <View style={styles.actionIcon}><Text style={styles.actionEmoji}>{icon}</Text></View>
    <View style={{flex:1}}><Text style={styles.actionTitle}>{title}</Text><Text style={styles.actionSub}>{sub}</Text></View>
    <Text style={styles.chevron}>›</Text>
  </Pressable>;
}
function InfoRow({label,value}: {label:string;value:string|number|null|undefined}) {
  return <View style={styles.infoRow}><Text style={styles.infoLabel}>{label}</Text>
    <Text style={styles.infoValue}>{value===null||value===undefined||value===''?'Not available':String(value)}</Text></View>;
}

export default function App() {
  const camera=useRef<CameraRef>(null);
  const openLayersTest=process.env.EXPO_PUBLIC_KHASRA_OPENLAYERS_TEST==='1';
  const [pilotFit,setPilotFit]=useState<PilotFitRequest|null>(null);
  const pilotFitSeq=useRef(0);
  const cameraRefreshTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const imageRequestGeneration=useRef(0);
  const nativeImageRequest=useRef<{villageId:string;key:string;baseUri:string;frameConfirmed:boolean;started:number;downloadedAt?:number;pose:number|null}|null>(null);
  const imageDownloadController=useRef<AbortController|null>(null);
  const imageRevealTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const cachedImageFiles=useRef<File[]>([]);
  const pendingCameraAction=useRef(false);
  const pendingOpenFieldFit=useRef<Bounds|null>(null);
  // Keep the whole-village image mounted permanently. A second, fully
  // downloaded image is only shown if it covers the entire live viewport.
  const [detailWindow,setDetailWindow]=useState<{
    id:string;window:LiveImageWindow;baseUri:string;karamUri:string|null;
  }|null>(null);
  const [detailRendered,setDetailRendered]=useState(false);
  // Camera state is mirrored in refs so detail visibility is derived from the
  // live viewport on every render instead of a flag captured at download time.
  const cameraBounds=useRef<Bounds|null>(null);
  const cameraZoom=useRef<number|null>(null);
  const detailZoom=useRef<number|null>(null);
  const detailWindowRef=useRef<{id:string;window:LiveImageWindow}|null>(null);
  const detailEntryRef=useRef<{id:string;window:LiveImageWindow;baseUri:string;karamUri:string|null}|null>(null);
  // A failed label attempt is remembered for this window so the re-enable
  // effect cannot retry in a loop. Toggling Karam off clears it.
  const detailKaramAttempt=useRef<string|null>(null);
  const karamAttemptSeq=useRef(0);
  const detailKaramActive=useRef<AbortController|null>(null);
  const detailRenderedRef=useRef(false);
  const detailShownRef=useRef(false);
  const gestureActive=useRef(false);
  const mapArea=useRef<View>(null);
  const mapViewport=useRef<{x:number;y:number;width:number;height:number}|null>(null);
  const [mapAreaSize,setMapAreaSize]=useState<{width:number;height:number}|null>(null);
  // The gesture boundary is also React state: it must re-render, because a ref
  // alone leaves the native layer opacities on the frame captured when the
  // gesture started (the zoom-out postage stamp in issue #31).
  const [gestureActiveState,setGestureActiveState]=useState(false);
  const [,setDetailVisibilityEpoch]=useState(0);
  const windowSize=useWindowDimensions();
  // The opt-in flag is used only by Android gesture-test builds; normal
  // production releases do not log cadastral map interaction.
  const zoomTrace=process.env.EXPO_PUBLIC_KHASRA_ZOOM_TRACE==='1';
  const chosenId=useRef<string|null>(null);
  const backupController=useRef<AbortController|null>(null);
  const lookupController=useRef<AbortController|null>(null);
  const karamController=useRef<AbortController|null>(null);
  // The label toggle is read from the async download, not from the closure
  // captured when the request started.
  const showKaramRef=useRef(true);
  const [screen,setScreen]=useState<Screen>('home');
  const [selected,setSelected]=useState<FieldVillage|null>(null);
  const [ownerVillage,setOwnerVillage]=useState<FieldVillage|null>(null);
  const villageForOwner=ownerVillage??selected;
  const [metadata,setMetadata]=useState<VillageMap|null>(null);
  const [attempt,setAttempt]=useState(0);
  const [mapStatus,setMapStatus]=useState<'idle'|'loading'|'ready'|'unavailable'|'error'>('idle');
  const [mapError,setMapError]=useState('');
  const [rendered,setRendered]=useState(false);
  const [showKaram,setShowKaram]=useState(true);
  showKaramRef.current=showKaram;
  const [lazyKaramPath,setLazyKaramPath]=useState<string|null>(null);
  const [mapMode,setMapMode]=useState<'live'|'saved'>('live');
  const [savedMap,setSavedMap]=useState<SavedVillageMap|null>(null);
  const [savedSelection,setSavedSelection]=useState<SavedMapFeature['properties']|null>(null);
  const [parcel,setParcel]=useState<LiveParcel|null>(null);
  const [ownerName,setOwnerName]=useState('');
  const [parcelTab,setParcelTab]=useState<ParcelTab>('details');
  const [lookupStatus,setLookupStatus]=useState<'idle'|'loading'|'error'|'no_hit'|'ready'>('idle');
  const [lookupError,setLookupError]=useState('');
  const [khasra,setKhasra]=useState('');
  const [matches,setMatches]=useState<KhasraMatch[]>([]);
  const [recent,setRecent]=useState<string[]>([]);
  const [myFields,setMyFields]=useState(()=>loadFields(fieldStorage));
  const [namingField,setNamingField]=useState(false);
  const [fieldLabel,setFieldLabel]=useState('');
  const [fieldSaveFailed,setFieldSaveFailed]=useState(false);
  const savedField=parcel&&myFields.fields.find(field=>
    fieldKey(field.village.id,field.plotId)===fieldKey(parcel.villageId,parcel.plotId));
  chosenId.current=selected?.id??null;
  const current=metadata?.village.id===selected?.id?metadata:null;
  const bounds=current?.bounds as LngLatBounds|null;
  // Camera initialization must not change when the live Bhunaksha image
  // updates. Otherwise React/MapLibre may reapply the original village view.
  const initialCameraView=useMemo(()=>
    current?.bounds?{
      bounds:current.bounds as LngLatBounds,
      padding:{top:24,right:24,bottom:50,left:24},
    }:undefined,[current?.village.id,current?.bounds]);
  const overviewWindow=useMemo(()=>
    current?.bounds?imageWindowForBounds(current.bounds):null,
    [current?.village.id,current?.bounds]);
  const selectedDetailEntry=detailWindow?.id===current?.village.id?detailWindow:null;
  const selectedDetail=selectedDetailEntry?.window??null;
  const selectedDetailKey=selectedDetail?imageWindowKey(selectedDetail):null;
  detailWindowRef.current=selectedDetailEntry?{id:selectedDetailEntry.id,window:selectedDetailEntry.window}:null;
  detailEntryRef.current=selectedDetailEntry;
  detailRenderedRef.current=detailRendered;
  // Visibility is recomputed from the live camera, so a detail raster can never
  // stay on screen after the viewport has moved outside its geographic extent.
  const showDetail=!gestureActiveState&&detailImageVisible({
    detail:selectedDetail,detailRendered,detailZoom:detailZoom.current,
    camera:cameraBounds.current,cameraZoom:cameraZoom.current,
  });
  // Keep the village filling the screen: minZoom is derived from its own
  // Mercator size and the map area, then recomputed on a rotation or resize.
  const minimumZoom=useMemo(()=>
    bounds&&mapAreaSize?fitZoomForBounds(bounds,mapAreaSize.width,mapAreaSize.height,MIN_ZOOM_PADDING):12,
    [bounds,mapAreaSize]);
  // Trace what actually committed. Reporting from the render, not from an event
  // handler, keeps the log honest about the layer opacities on screen.
  useEffect(()=>{
    if(showDetail===detailShownRef.current)return;
    detailShownRef.current=showDetail;
    traceZoom({type:showDetail?'detail_shown':'detail_hidden',coverage:showDetail,
      zoom:cameraZoom.current,detail_zoom:detailZoom.current,
      bounds:cameraBounds.current,
      detail_window:detailWindowRef.current?.window.bounds??null,
      viewport:mapViewport.current});
  },[showDetail]);
  const showingSaved=mapMode==='saved'&&savedMap!==null;
  const findingParcel=rendered&&mapStatus==='ready'&&!showingSaved&&lookupStatus==='loading';
  const parcelResult=rendered&&mapStatus==='ready'&&!showingSaved&&lookupStatus==='ready'&&
    parcel?.villageId===selected?.id?parcel:null;
  const karamPath=current?.measurementTilePath??lazyKaramPath;
  const lengthTiles=rendered&&current?.available&&showKaram&&!showingSaved?karamPath:null;
  const highlighted=current?.available&&!showingSaved&&parcel?.villageId===selected?.id?parcel:null;
  const highlightTiles=highlighted
    ? parcelHighlightPath(selected!.id, highlighted.plotId)
    : null;
  const showCalculated=Boolean(showingSaved && savedMap?.calculatedLabels && showKaram);
  const mapStyle=useMemo<StyleSpecification>(()=>({
    version:8,name:'Kisaan Punjab cadastral map',
    // Live Bhunaksha imagery is a single viewport ImageSource, not
    // independent WMS square tiles that label one parcel multiple times.
    sources:showingSaved?{
      savedParcels:{type:'geojson',data:savedMap},
      ...(savedMap?.calculatedLabels && { calculatedKaram:{type:'geojson',data:savedMap.calculatedLabels} }),
    } as StyleSpecification['sources']:{} as StyleSpecification['sources'],
    layers:[
      {id:'canvas',type:'background' as const,paint:{'background-color':'#f9f5e8'}},
      ...(showingSaved?[
        {id:'saved-fill',type:'fill' as const,source:'savedParcels',paint:{'fill-color':parcelFill}},
        {id:'saved-outline',type:'line' as const,source:'savedParcels',paint:{'line-color':parcelInk,'line-width':1.4}},
        {id:'saved-khasra',type:'symbol' as const,source:'savedParcels',
          layout:{'text-field':'{khasra}','text-size':11},paint:{'text-color':parcelInk}},
        ...(showCalculated ? [{
          id:'calculated-karam',type:'symbol' as const,source:'calculatedKaram',
          layout:{'text-field':'{label}','text-size':12,'text-anchor':'bottom' as const},
          paint:{'text-color':parcelInk,'text-halo-color':'#ffffff','text-halo-width':1},
        }] : []),
      ]:[]),
    ],
  }),[savedMap,showingSaved,showCalculated]);

  const openVillage=useCallback((village:FieldVillage,restored?:LiveParcel)=>{
    lookupController.current?.abort();
    karamController.current?.abort();
    if(cameraRefreshTimer.current!==null)clearTimeout(cameraRefreshTimer.current);
    cameraRefreshTimer.current=null;
    imageRequestGeneration.current++;
    imageDownloadController.current?.abort();
    imageDownloadController.current=null;
    if(imageRevealTimer.current!==null)clearTimeout(imageRevealTimer.current);
    imageRevealTimer.current=null;
    nativeImageRequest.current=null;
    pendingCameraAction.current=false;
    pendingOpenFieldFit.current=restored?.bounds??null;
    setDetailWindow(null);setDetailRendered(false);setPilotFit(null);
    detailWindowRef.current=null;detailRenderedRef.current=false;
    detailShownRef.current=false;detailZoom.current=null;
    cameraBounds.current=null;cameraZoom.current=null;gestureActive.current=false;
    setLazyKaramPath(null);
    setSelected(village);setOwnerVillage(null);setMetadata(null);setParcel(restored??null);setMatches([]);setKhasra('');
    setParcelTab('details');setOwnerName('');setNamingField(false);
    setLookupError('');setLookupStatus(restored?'ready':'idle');
    setSavedMap(null);setSavedSelection(null);setMapMode('live');setRendered(false);
    setMapStatus('loading');setAttempt(x=>x+1);setScreen('map');
  },[]);

  useEffect(()=>{
    if(!selected)return;
    let active=true;
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),30000);
    setMapStatus('loading');setRendered(false);setMapError('');
    setMetadata(null);setMapMode('live');setSavedMap(null);setSavedSelection(null);
    (async()=>{
      try {
        const map=await readApi<VillageMap>(`/api/villages/map?village=${selected.id}`,controller.signal);
        if(!active)return;
        setMetadata(map);
        if(!map.available||!map.bounds||!map.tilePath){setMapStatus('unavailable');return;}
        // MapLibre fetches the live tiles itself and reports loading failures.
        // Do not download a separate center tile first: it duplicates the
        // government WMS request and delays the actual Android map.
        if(active)setMapStatus('ready');
      }catch(cause){
        if(active){setMapStatus('error');setMapError(controller.signal.aborted?'The map request timed out.':
          cause instanceof Error?cause.message:'Unable to load the map.');}
      }finally{clearTimeout(timer);}
    })();
    return()=>{active=false;controller.abort();backupController.current?.abort();backupController.current=null;clearTimeout(timer);};
  },[selected,attempt]);

  // Find original Karam imagery only AFTER MapLibre finishes the base map.
  // No second source check is allowed to delay map opening or parcel details.
  useEffect(()=>{
    if(screen!=='map'||!selected||!current?.available||!rendered||
      showingSaved||karamPath)return;
    const controller=new AbortController();
    karamController.current=controller;
    const requestedId=selected.id;
    void readApi<KaramAvailability>(
      '/api/villages/karam?village='+requestedId,controller.signal,
    ).then(result=>{
      if(!controller.signal.aborted&&chosenId.current===requestedId&&
        result.available&&result.measurementTilePath)
        setLazyKaramPath(result.measurementTilePath);
    }).catch(()=>{/* Optional layer errors never break the base map. */});
    return()=>controller.abort();
  },[screen,selected?.id,current?.available,rendered,showingSaved,karamPath]);

  // Turning Karam off is an explicit reset. A later enable may retry the same
  // window, but a failed attempt never retries by itself.
  useEffect(()=>{
    if(!showKaram)detailKaramAttempt.current=null;
  },[showKaram]);

  // Enabling Karam while a detail window is already mounted fetches one local
  // label image for that exact window. It never re-downloads the base and it
  // never falls back to a second remote URL.
  useEffect(()=>{
    const key=detailKaramRequestKey({
      showKaram,overlayAvailable:Boolean(lengthTiles),savedMap:showingSaved,rendered,
      detailId:selectedDetailEntry?.id??null,detailKey:selectedDetailKey,
      baseUri:selectedDetailEntry?.baseUri??null,
      karamUri:selectedDetailEntry?.karamUri??null,
      attemptedKey:detailKaramAttempt.current,
    });
    if(!key||!selectedDetailEntry||selectedDetailKey===null||screen!=='map'||!selected)return;
    const villageId=selectedDetailEntry.id;
    const window=selectedDetailEntry.window;
    const baseUri=selectedDetailEntry.baseUri;
    const started=Date.now();
    const attempt=++karamAttemptSeq.current;
    const controller=new AbortController();
    let file:File|null=null;
    try{
      const folder=new Directory(Paths.cache,'khasra-live-wms');
      folder.create({idempotent:true,intermediates:true});
      file=new File(folder,detailKaramReenableFileName(villageId,selectedDetailKey,attempt));
    }catch{return;}
    const karamFile=file;
    detailKaramAttempt.current=key;
    detailKaramActive.current=controller;
    void downloadDetailKaram({
      karamFile,
      downloadKaram:f=>File.downloadFileAsync(
        apiBase+imageWindowUrl(villageId,window,true),f,
        {signal:controller.signal}),
      // Validity is bound to this attempt, the live toggle and the exact base
      // file. A pan inside the same base keeps the labels aligned.
      isCurrent:()=>detailKaramActive.current===controller&&!controller.signal.aborted&&
        chosenId.current===villageId&&
        detailEntryRef.current?.id===villageId&&
        detailEntryRef.current?.baseUri===baseUri&&
        imageWindowKey(detailEntryRef.current.window)===selectedDetailKey,
      isKaramWanted:()=>showKaramRef.current,
      onKaram:file=>{
        const mounted=detailEntryRef.current;
        if(!mounted||mounted.id!==villageId||mounted.baseUri!==baseUri||
           imageWindowKey(mounted.window)!==selectedDetailKey){
          try{file.delete();}catch{/* This attempt no longer owns the view. */}
          return;
        }
        traceZoom({type:'karam_downloaded',window:selectedDetailKey,
          elapsed_ms:Date.now()-started,reused_detail:true});
        cachedImageFiles.current.push(file);
        setDetailWindow(current=>current&&current.id===villageId&&
          current.baseUri===baseUri&&imageWindowKey(current.window)===selectedDetailKey
          ?{...current,karamUri:file.uri}:current);
      },
    });
    return ()=>{
      if(detailKaramActive.current===controller)detailKaramActive.current=null;
      controller.abort();
    };
  },[screen,selected?.id,showingSaved,showKaram,Boolean(lengthTiles),rendered,
    selectedDetailEntry?.id,selectedDetailKey,selectedDetailEntry?.baseUri,
    selectedDetailEntry?.karamUri]);

  // Opt-in gesture evidence only: the village rectangle the emulator test
  // projects into screenshot pixels. No parcel or ownership data is logged.
  useEffect(()=>{
    if(!zoomTrace||!rendered||!current?.bounds||!current.available)return;
    traceZoom({type:'village',village:current.village.id,bounds:current.bounds,
      viewport:mapViewport.current,minimum_zoom:minimumZoom,
      window_width:windowSize.width,window_height:windowSize.height});
  },[zoomTrace,rendered,current?.bounds,current?.village.id,current?.available,
    minimumZoom,windowSize.width,windowSize.height]);

  useEffect(()=>()=>{lookupController.current?.abort();karamController.current?.abort();
    if(cameraRefreshTimer.current!==null)clearTimeout(cameraRefreshTimer.current);
    if(imageRevealTimer.current!==null)clearTimeout(imageRevealTimer.current);
    imageDownloadController.current?.abort();
    imageRequestGeneration.current++;
    for(const file of cachedImageFiles.current){try{file.delete();}catch{/* OS cache may already be gone. */}}
  },[]);

  const fitParcel=useCallback((parcelBounds:Bounds)=>{
    if(openLayersTest&&!showingSaved){
      setPilotFit({seq:++pilotFitSeq.current,bounds:parcelBounds,parcel:true});
    }else{
      pendingCameraAction.current=true;
      camera.current?.fitBounds(parcelBounds,{padding:{top:80,right:55,bottom:190,left:55},duration:400});
    }
  },[openLayersTest,showingSaved]);

  useEffect(()=>{
    if(!pendingOpenFieldFit.current||screen!=='map'||!rendered||mapStatus!=='ready'||showingSaved)return;
    const restoredBounds=pendingOpenFieldFit.current;
    pendingOpenFieldFit.current=null;
    fitParcel(restoredBounds);
  },[screen,rendered,mapStatus,showingSaved,fitParcel]);

  function traceZoom(value:Record<string,unknown>) {
    if(zoomTrace)console.info('KHASRA_ZOOM_EVENT '+JSON.stringify(value));
  }

  /** Re-render only when the decision would differ from the committed frame.
   * Comparing against the committed value, not the handler's own flag, keeps the
   * layer opacities in step with the camera without a render every frame. */
  function reportDetailVisibility() {
    const next=!gestureActive.current&&detailCoversCamera(cameraBounds.current);
    if(next!==detailShownRef.current)setDetailVisibilityEpoch(epoch=>epoch+1);
  }

  function detailCoversCamera(raw:unknown):boolean {
    return detailImageVisible({
      detail:detailWindowRef.current?.window??null,
      detailRendered:detailRenderedRef.current,
      detailZoom:detailZoom.current,camera:raw,cameraZoom:cameraZoom.current,
    });
  }

  /** Only a matching native full-frame event may confirm a pending base image.
   * Confirmation is bound to the exact base file, not just its bounds key.
   * A region change or elapsed time is never treated as a rendered frame. */
  function confirmDetailFrame():boolean {
    const entry=detailEntryRef.current;
    const request=nativeImageRequest.current;
    if(!entry||!request||detailRenderedRef.current)return false;
    const key=imageWindowKey(entry.window);
    if(!detailRevealMatches(
      {villageId:request.villageId,key:request.key},
      {villageId:entry.id,key},
    ))return false;
    if(request.baseUri!==entry.baseUri)return false;
    request.frameConfirmed=true;
    return armDetailReveal();
  }

  /** Schedule the existing 250 ms reveal for a confirmed mounted detail.
   * Safe to call again after a same-window pan: it requires a native-frame
   * confirmation for this exact base file and re-checks coverage at reveal. */
  function armDetailReveal():boolean {
    const entry=detailEntryRef.current;
    const request=nativeImageRequest.current;
    if(!entry||!request?.downloadedAt||detailRenderedRef.current)return false;
    const key=imageWindowKey(entry.window);
    if(!detailRevealReady(
      {villageId:request.villageId,key:request.key,baseUri:request.baseUri,
       frameConfirmed:request.frameConfirmed},
      {villageId:entry.id,key,baseUri:entry.baseUri},
    ))return false;
    const villageId=entry.id;
    const reveal=()=>{
      if(nativeImageRequest.current!==request)return;
      const mounted=detailEntryRef.current;
      if(!mounted||!detailRevealReady(
        {villageId:request.villageId,key:request.key,baseUri:request.baseUri,
         frameConfirmed:request.frameConfirmed},
        {villageId:mounted.id,key:imageWindowKey(mounted.window),baseUri:mounted.baseUri},
      ))return;
      // Re-check coverage against the live camera immediately before revealing:
      // the finger may have moved again while the local PNG decoded.
      detailZoom.current=request.pose??cameraZoom.current;
      detailRenderedRef.current=true;
      const covered=detailImageVisible({
        detail:mounted.window,detailRendered:true,detailZoom:detailZoom.current,
        camera:cameraBounds.current,cameraZoom:cameraZoom.current,
      });
      traceZoom({type:'detail_native_rendered',window:key,
        elapsed_ms:Date.now()-request.started,
        bounds:cameraBounds.current,
        detail_window:mounted.window.bounds??null,
        zoom:cameraZoom.current,detail_zoom:detailZoom.current,
        coverage:covered});
      nativeImageRequest.current=null;
      setDetailRendered(true);
      reportDetailVisibility();
      while(cachedImageFiles.current.length>8){
        const old=cachedImageFiles.current.shift()!;
        if(old.uri!==mounted.baseUri&&old.uri!==mounted.karamUri)
          try{old.delete();}catch{/* Temporary file is managed by the OS. */}
      }
    };
    const remaining=Math.max(0,250-(Date.now()-request.downloadedAt));
    if(remaining){
      if(imageRevealTimer.current!==null)clearTimeout(imageRevealTimer.current);
      imageRevealTimer.current=setTimeout(()=>{
        imageRevealTimer.current=null;reveal();
      },remaining);
    }else reveal();
    return true;
  }

  function noteCamera(event:{bounds?:unknown;zoom?:number}|undefined):Bounds|null {
    if(typeof event?.zoom==='number'&&Number.isFinite(event.zoom))cameraZoom.current=event.zoom;
    const visible=sensibleBounds(event?.bounds);
    if(visible)cameraBounds.current=visible;
    reportDetailVisibility();
    return visible;
  }

  function saveField() {
    if(!selected||!parcel)return;
    try{
      const field=makeSavedField(selected,parcel,fieldLabel);
      setMyFields({fields:updateFields(fieldStorage,field,'save'),error:''});
      setNamingField(false);
    }catch{
      setFieldSaveFailed(true);
    }
  }

  function removeField(field:SavedField) {
    setLookupStatus('idle');setLookupError('');
    try{
      setMyFields({fields:updateFields(fieldStorage,field,'remove'),error:''});
    }catch{
      setMyFields(previous=>({...previous,error:'This field could not be removed. Please retry.'}));
    }
  }

  async function openField(field:SavedField) {
    if(lookupStatus==='loading')return;
    lookupController.current?.abort();
    const controller=new AbortController();
    lookupController.current=controller;
    const timeout=setTimeout(()=>{
      if(controller.signal.aborted)return;
      controller.abort();
      setLookupError('The parcel request timed out. Please retry.');
      setLookupStatus('error');
    },30000);
    setLookupError('');setLookupStatus('loading');
    try{
      const found=await readSavedFieldAt(apiBase,field,controller.signal);
      if(!controller.signal.aborted)openVillage(field.village,found);
    }catch(error){
      if(!controller.signal.aborted){
        setLookupError(error instanceof Error?error.message:'Could not open the saved parcel.');
        setLookupStatus('error');
      }
    }finally{clearTimeout(timeout);}
  }

  function selectParcel(found:LiveParcel,openDetails=false) {
    if(chosenId.current!==found.villageId)return;
    setParcel(found);setParcelTab('details');setOwnerName('');setNamingField(false);setLookupStatus('ready');
    setRecent(previous=>[found.khasra,...previous.filter(x=>x!==found.khasra)].slice(0,8));
    if(openDetails)setScreen('parcel');
    else if(found.bounds&&screen==='map')fitParcel(found.bounds);
  }
  async function findAt(lon:number,lat:number) {
    if(!selected)return;
    if(showingSaved){
      setSavedSelection(savedMap?findSavedParcelAt(savedMap.features,lon,lat):null);
      return;
    }
    lookupController.current?.abort();
    const controller=new AbortController();lookupController.current=controller;
    const timeout=setTimeout(()=>{
      if(controller.signal.aborted)return;
      controller.abort();
      setLookupStatus('error');setLookupError('The parcel request timed out. Please retry.');
    },30000);
    setLookupError('');setLookupStatus('loading');setParcel(null);
    try {
      const data=await readApi<LiveParcel|{status:'no_parcel'}>(
        `/api/punjab/parcel-at?village=${selected.id}&lon=${lon.toFixed(7)}&lat=${lat.toFixed(7)}`,controller.signal);
      if(controller.signal.aborted)return;
      if('status' in data&&data.status==='no_parcel')setLookupStatus('no_hit');
      else selectParcel(data as LiveParcel);
    }catch(e){if(!controller.signal.aborted){setLookupStatus('error');setLookupError(e instanceof Error?e.message:'Could not identify parcel.');}}
    finally{clearTimeout(timeout);}
  }
  async function searchKhasra() {
    if(!selected)return;
    const q=khasra.trim();
    if(!q){setLookupError('Enter a khasra number.');setLookupStatus('error');return;}
    lookupController.current?.abort();
    const controller=new AbortController();lookupController.current=controller;
    setMatches([]);setLookupError('');setLookupStatus('loading');
    if(showingSaved && savedMap){
      const results=searchSavedKhasra(savedMap.features,q);
      setMatches(results);setLookupStatus(results.length?'ready':'no_hit');
      if(results.length===1)await getDetails(results[0],controller);
      return;
    }
    try {
      const result=await readApi<KhasraMatches>(
        `/api/punjab/parcel-search?village=${selected.id}&khasra=${encodeURIComponent(q)}`,controller.signal);
      if(controller.signal.aborted)return;
      setMatches(result.results);
      setLookupStatus(result.results.length?'ready':'no_hit');
      if(result.results.length===1)await getDetails(result.results[0],controller);
    }catch(e){if(!controller.signal.aborted){setLookupStatus('error');setLookupError(e instanceof Error?e.message:'Search failed.');}}
  }
  async function getDetails(match:KhasraMatch,provided?:AbortController) {
    if(!selected)return;
    if(showingSaved && savedMap){
      const found=savedMap.features.find(feature=>feature.properties.sourcePlotId===match.plotId);
      if(found){setSavedSelection(found.properties);goToMap();}
      return;
    }
    if(!provided)lookupController.current?.abort();
    const controller=provided??new AbortController();
    lookupController.current=controller;
    setLookupStatus('loading');setLookupError('');
    try {
      const result=await readApi<LiveParcel>(
        `/api/punjab/parcel-detail?village=${selected.id}&khasra=${encodeURIComponent(match.khasra)}&plotId=${encodeURIComponent(match.plotId)}`,
        controller.signal);
      if(!controller.signal.aborted)selectParcel(result,true);
    }catch(e){if(!controller.signal.aborted){setLookupStatus('error');setLookupError(e instanceof Error?e.message:'Could not load parcel details.');}}
  }
  async function handleMapFailure(message:string) {
    if(mapMode!=='live'||!current?.backupMapPath){
      setMapError(message);setMapStatus('error');return;
    }
    if(backupController.current)return;
    const controller=new AbortController();
    backupController.current=controller;
    const expected=selected?.id;
    const timer=setTimeout(()=>controller.abort(),30000);
    setMapStatus('loading');setRendered(false);
    try{
      const saved=await readSavedMapAt(apiBase,current,controller.signal);
      if(backupController.current!==controller||chosenId.current!==expected)return;
      setSavedMap(saved);setMapMode('saved');setMapStatus('ready');
    }catch{
      if(backupController.current!==controller||chosenId.current!==expected)return;
      setMapError('Live map unavailable. The emergency copy could not be loaded.');setMapStatus('error');
    }finally{
      clearTimeout(timer);
      if(backupController.current===controller)backupController.current=null;
    }
  }

  function navigate(next: Screen) {
    if(screen===next)return;
    lookupController.current?.abort();
    setLookupStatus('idle');setLookupError('');
    setScreen(next);
  }
  function back(){
    if(screen==='owner-villages')navigate('owner');
    else if(screen==='parcel'||(screen==='villages'&&selected))goToMap();
    else navigate('home');
  }
  function goToMap(){
    if(screen==='map')return;
    if(!selected){navigate('villages');return;}
    setRendered(false);navigate('map');
  }
  useEffect(()=>{
    if(Platform.OS!=='android')return;
    const listener=BackHandler.addEventListener('hardwareBackPress',()=>{
      if(screen==='home')return false;
      back();return true;
    });
    return()=>listener.remove();
  },[screen,selected]);

  const ownerParcel=parcel?.villageId===villageForOwner?.id?parcel:null;
  const ownerMatches=screen==='parcel'&&parcelTab==='owners'&&parcel
    ?matchingOwners(parcel.owners,ownerName):[];
  const heading=screen==='home'?'Khasra':screen==='villages'?'Select location':screen==='search-villages'?'Choose village':screen==='owner-villages'?'Choose village':
    screen==='map'?selected?.name??'Village map':
    screen==='fields'?'My Fields · ਮੇਰੇ ਖੇਤ':screen==='search'?'Search by khasra':screen==='parcel'?`Khasra ${parcel?.khasra??''}`:'Search by owner';
  const mapAreaEstimate=formatEstimatedMapArea(parcel?.estimatedMapAreaSqFt);
  const mapSub=selected?`${selected.tehsil.name} · ${selected.district.name}`:'Punjab land information';

  return <SafeAreaView style={styles.screen}>
    <StatusBar style="dark"/>
    {screen!=='home'&&<View style={styles.pageHeader}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" style={styles.back} onPress={back}>
        <Text style={styles.backSymbol}>‹</Text></Pressable>
       {screen==='map'&&<Image source={wordmark} accessibilityLabel="Khasra" accessible resizeMode="contain" style={styles.mapLogo}/>}
      <View style={{flex:1}}><Text style={styles.pageTitle} numberOfLines={1}>{heading}</Text>
        {(screen==='map'||screen==='parcel')&&<Text style={styles.pageSub} numberOfLines={1}>{mapSub}</Text>}
      </View>
      {(screen==='map'||screen==='search')&&<Pressable accessibilityRole="button" onPress={()=>navigate('villages')}
        style={styles.villageChange}><Text style={styles.villageChangeText}>Village ▾</Text></Pressable>}
    </View>}

    {screen==='home'&&<ScrollView contentContainerStyle={styles.homeContent}>
      <View style={styles.brandHeader}>
        <Image source={wordmark} accessibilityLabel="Khasra" accessible resizeMode="contain" style={styles.brandLogo}/>
      </View>
      <View style={styles.hero}>
        <Image source={require('../shared/art/parcel-pattern.png')} accessible={false} style={styles.heroPattern} resizeMode="cover"/>
        <Text accessibilityRole="header" style={styles.heroHeadline}>Punjab land records</Text>
      </View>
      <View style={styles.homeActions}>
        {homeCards.map(card=><Pressable key={card.id} accessibilityRole="button" accessibilityLabel={card.title}
          style={({pressed})=>[styles.homeCard,pressed && styles.homeCardPressed]}
          onPress={()=>{
            if(card.id==='map')navigate('villages');
            else if(card.id==='search')navigate(selected?'search':'search-villages');
            else navigate(card.id);
          }}>
          <Image source={homeIcons[card.id]} accessible={false} style={styles.homeCardIcon}/>
          <Text style={styles.homeCardTitle}>{card.title}</Text>
          <Text importantForAccessibility="no" style={styles.chevron}>›</Text>
        </Pressable>)}
      </View>
      <Text style={styles.homeNote}>Live source: Punjab BhuNaksha. Information is provisional; check official revenue records for legal purposes.</Text>
    </ScrollView>}

    {screen==='fields'&&<ScrollView contentContainerStyle={styles.searchPage}>
      {myFields.error&&<Text style={styles.error} accessibilityLiveRegion="polite">{myFields.error}</Text>}
      {lookupStatus==='error'&&<Text style={styles.error} accessibilityLiveRegion="polite">{lookupError}</Text>}
      {lookupStatus==='loading'&&<View style={styles.openingField}>
        <ActivityIndicator color={GREEN}/>
        <Text accessibilityLiveRegion="polite" style={styles.muted}>Opening field from BhuNaksha…</Text>
      </View>}
      {myFields.fields.length===0&&!myFields.error&&<View style={styles.dataCard}>
        <Text style={styles.sectionTitle}>No saved fields yet</Text>
        <Text style={styles.muted}>Open a parcel’s land details and choose Save this field.</Text>
        <Pressable accessibilityRole="button" style={styles.mainButton} onPress={()=>navigate('villages')}>
          <Text style={styles.mainButtonText}>Find a field</Text>
        </Pressable>
      </View>}
      {myFields.fields.map(field=><View key={fieldKey(field.village.id,field.plotId)} style={styles.savedField}>
        <View style={styles.savedFieldAction}>
          <Action icon="▱" title={fieldTitle(field)}
            sub={fieldLocation(field)+(field.label?' · Khasra '+field.khasra:'')}
            disabled={lookupStatus==='loading'} onPress={()=>void openField(field)}/>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={'Remove '+fieldTitle(field)}
          style={styles.removeField} disabled={lookupStatus==='loading'} onPress={()=>removeField(field)}>
          <Text style={styles.secondaryText}>Remove</Text>
        </Pressable>
      </View>)}
    </ScrollView>}

    {(screen==='villages'||screen==='search-villages'||screen==='owner-villages')&&<VillagePicker onClose={back}
      onSelect={village=>{
        if(screen==='owner-villages'){
          setOwnerVillage(village);navigate('owner');
        }else {
          openVillage(village);
          if(screen==='search-villages')navigate('search');
        }
      }}/>}

    {screen==='map'&&<View style={styles.mapPage}>
      <View style={styles.mapTabs}>
        <View style={styles.mapTabActive}><Text style={styles.mapTabActiveText}>{showingSaved?'Saved village map':'Cadastral map'}</Text></View>
        <View style={styles.mapTabDisabled}><Text style={styles.mapTabDisabledText}>Satellite · later</Text></View>
      </View>
      <View style={styles.mapArea} ref={mapArea} onLayout={event=>{
        const {width,height}=event.nativeEvent.layout;
        setMapAreaSize(previous=>previous&&previous.width===width&&previous.height===height
          ?previous:{width,height});
        // The gesture test projects the village rectangle into screenshot
        // pixels, so record the map frame and the window it sits in.
        mapArea.current?.measureInWindow((x,y,measuredWidth,measuredHeight)=>{
          if(!(measuredWidth>0)||!(measuredHeight>0))return;
          mapViewport.current={x,y,width:measuredWidth,height:measuredHeight};
          traceZoom({type:'viewport',...mapViewport.current,
            window_width:windowSize.width,window_height:windowSize.height});
        });
      }}>
        {mapStatus==='ready'&&current?.available&&bounds&&openLayersTest&&!showingSaved&&
          <OpenLayersPilot key={`${selected!.id}-${attempt}`} village={selected!.id}
            karam={Boolean(lengthTiles)} plot={highlighted?.plotId??null} fit={pilotFit}
            onReady={()=>setRendered(true)} onTap={(lon,lat)=>void findAt(lon,lat)}
            onError={message=>void handleMapFailure(message)}/>}
        {mapStatus==='ready'&&current?.available&&bounds&&(!openLayersTest||showingSaved)&&
          <Map key={`${selected!.id}-${attempt}-${mapMode}`} testID="village-map"
            style={StyleSheet.absoluteFill} mapStyle={mapStyle} dragPan touchZoom doubleTapZoom
            touchRotate={false} touchPitch={false}
            onPress={e=>{const ll=e.nativeEvent.lngLat;if(Array.isArray(ll)&&ll.length===2)
              void findAt(ll[0],ll[1]);}}
            onDidFinishRenderingMapFully={()=>setRendered(true)}
            onDidFinishRenderingFrameFully={()=>{
              // MapLibre's full-map event may only run for the initial map.
              // Newly attached ImageSources render additional native frames.
              // Wait for a fully rendered frame before switching imagery.
              if(selectedDetail&&!detailRendered)confirmDetailFrame();
            }}
            onRegionWillChange={e=>{
              if(!e.nativeEvent.userInteraction)return;
              gestureActive.current=true;
              // Show the permanent village overview as soon as fingers land: a
              // detail raster is never left stretched under a moving camera.
              setGestureActiveState(true);
              if(cameraRefreshTimer.current!==null)clearTimeout(cameraRefreshTimer.current);
              cameraRefreshTimer.current=null;
              // The previous image stays visible, but superseded downloads
              // are cancelled so rapid gestures do not overload Punjab WMS.
              imageDownloadController.current?.abort();
              imageDownloadController.current=null;
              if(imageRevealTimer.current!==null)clearTimeout(imageRevealTimer.current);
              imageRevealTimer.current=null;
              // A pending reveal for the currently mounted window survives the
              // gesture. onRegionDidChange re-arms it when that window still
              // covers the view; a request for any other window is dropped.
              const pending=nativeImageRequest.current;
              const mounted=detailEntryRef.current;
              if(!pending||!mounted||pending.villageId!==mounted.id||
                 pending.baseUri!==mounted.baseUri||
                 pending.key!==imageWindowKey(mounted.window))nativeImageRequest.current=null;
              imageRequestGeneration.current++;
            }}
            onRegionIsChanging={e=>{
              // Programmatic camera animations (Fit map, parcel zoom) move the
              // viewport too, so coverage follows every region update.
              noteCamera(e.nativeEvent);
            }}
            onRegionDidChange={e=>{
              gestureActive.current=false;
              const visible=noteCamera(e.nativeEvent);
              setGestureActiveState(false);
              const covered=detailCoversCamera(visible);
              traceZoom({type:'camera',zoom:cameraZoom.current,
                userInteraction:e.nativeEvent.userInteraction,
                bounds:visible,village:current?.bounds??null,
                viewport:mapViewport.current,
                detail_window:detailWindowRef.current?.window.bounds??null,
                detail_zoom:detailZoom.current,
                coverage:covered,detail_shown:detailShownRef.current,
              });
              if(!selected||!current?.available||!current.bounds||showingSaved)return;
              const intentional=shouldRefreshImageForCameraChange(
                e.nativeEvent.userInteraction,pendingCameraAction.current);
              pendingCameraAction.current=false;
              if(!intentional||!visible)return;
              if(cameraRefreshTimer.current!==null)clearTimeout(cameraRefreshTimer.current);
              imageDownloadController.current?.abort();
              imageDownloadController.current=null;
              const generation=++imageRequestGeneration.current;
              const villageId=selected.id;
              // Zoomed out past the sharper image: the overview already fills
              // the map, so never let a small rectangle float on blank canvas.
              if(!needsDetailImage(current.bounds,visible))return;
              // The mounted image still covers this view at its own scale.
              // Reuse only a rendered window; a pending reveal is rescheduled
              // only after its own native frame confirmed, otherwise wait.
              const request=nativeImageRequest.current;
              const mounted=detailEntryRef.current;
              const action=detailRegionAction({
                detail:mounted?.window??null,view:visible,
                detailRendered:detailRenderedRef.current,
                detailZoom:detailZoom.current,cameraZoom:cameraZoom.current,
                pendingRevealKey:request?.key??null,
                request:request?{
                  villageId:request.villageId,key:request.key,
                  baseUri:request.baseUri,frameConfirmed:request.frameConfirmed,
                }:null,
                mounted:mounted?{
                  villageId:mounted.id,key:imageWindowKey(mounted.window),
                  baseUri:mounted.baseUri,
                }:null,
              });
              if(action==='reuse'||action==='wait-for-frame')return;
              if(action==='reschedule'){armDetailReveal();return;}
              const pose=cameraZoom.current;
              const next=imageWindowForBounds(visible,.35);
              if(!next||!detailImageAllowed(next,current.bounds)||
                !imageWindowCoversBounds(next,visible,.015))return;
              const gestureEnd=Date.now();
              cameraRefreshTimer.current=setTimeout(async()=>{
                cameraRefreshTimer.current=null;
                if(chosenId.current!==villageId||
                  imageRequestGeneration.current!==generation)return;
                // Download a single original-source PNG into the app's
                // temporary cache. MapLibre then reads this *local file*
                // instead of fetching the same remote PNG a second time.
                // Never hide the overview while a download is incomplete.
                const key=imageWindowKey(next);
                const started=Date.now();
                const downloadController=new AbortController();
                imageDownloadController.current=downloadController;
                traceZoom({type:'image_requested',window:key,
                  delay_ms:started-gestureEnd,
                  karam:showKaram&&Boolean(lengthTiles)});
                let base:File|null=null,karam:File|null=null;
                try{
                  const folder=new Directory(Paths.cache,'khasra-live-wms');
                  folder.create({idempotent:true,intermediates:true});
                  base=new File(folder,villageId+'-'+key+'-'+generation+'-base.png');
                  if(showKaram&&lengthTiles)
                    karam=new File(folder,villageId+'-'+key+'-'+generation+'-karam.png');
                  const baseFile=base,karamFile=karam;
                  // Bound storage even if MapLibre never reports another fully
                  // rendered frame (for example during a source outage).
                  const trim=(keep:Set<string|null|undefined>)=>{
                    const removeCount=Math.max(0,cachedImageFiles.current.length-10);
                    for(const old of cachedImageFiles.current.splice(0,removeCount)){
                      if(keep.has(old.uri))cachedImageFiles.current.push(old);
                      else try{old.delete();}catch{/* OS cache can be evicted. */}
                    }
                  };
                  await downloadDetailImage({
                    baseFile,
                    karamFile,
                    downloadBase:file=>File.downloadFileAsync(
                      apiBase+imageWindowUrl(villageId,next),file,
                      {signal:downloadController.signal}),
                    downloadKaram:karamFile?file=>{
                      // Record the attempt when the optional download actually
                      // starts, so a later failure cannot trigger a retry loop.
                      detailKaramAttempt.current=villageId+'|'+key+'|'+(baseFile?.uri??'');
                      return File.downloadFileAsync(
                        apiBase+imageWindowUrl(villageId,next,true),file,
                        {signal:downloadController.signal});
                    }:null,
                    isCurrent:()=>!downloadController.signal.aborted&&
                      chosenId.current===villageId&&
                      imageRequestGeneration.current===generation,
                    isKaramWanted:()=>showKaramRef.current,
                    onBase:file=>{
                      traceZoom({type:'image_downloaded',window:key,
                        elapsed_ms:Date.now()-started,karam_pending:Boolean(karamFile)});
                      cachedImageFiles.current.push(file);
                      trim(new Set([detailWindow?.baseUri,detailWindow?.karamUri,file.uri]));
                      nativeImageRequest.current={
                        villageId,key,baseUri:file.uri,frameConfirmed:false,
                        started,downloadedAt:Date.now(),
                        pose:Number.isFinite(pose)?pose:null,
                      };
                      // The new window is mounted at near-zero opacity until its own
                      // native frame is confirmed, so the overview stays visible.
                      detailRenderedRef.current=false;
                      setDetailRendered(false);
                      setDetailWindow({
                        id:villageId,window:next,baseUri:file.uri,karamUri:null,
                      });
                    },
                    onKaram:file=>{
                      traceZoom({type:'karam_downloaded',window:key,
                        elapsed_ms:Date.now()-started});
                      cachedImageFiles.current.push(file);
                      trim(new Set([detailWindow?.baseUri,detailWindow?.karamUri,
                        baseFile?.uri,file.uri]));
                      setDetailWindow(current=>current&&current.id===villageId&&
                        current.baseUri===baseFile?.uri&&imageWindowKey(current.window)===key
                        ?{...current,karamUri:file.uri}:current);
                    },
                  });
                }catch{
                  // Keep previously rendered village overview on any WMS,
                  // cancellation, filesystem or image validation failure.
                  for(const file of [base,karam]){
                    if(file?.exists)try{file.delete();}catch{}
                  }
                }finally{
                  if(imageDownloadController.current===downloadController)
                    imageDownloadController.current=null;
                }
              },180);
            }}
            onDidFailLoadingMap={()=>void handleMapFailure('Could not render the cadastral map.')}>
            <Camera ref={camera} initialViewState={initialCameraView}
              minZoom={minimumZoom} maxZoom={19}/>
            {!showingSaved&&overviewWindow&&
              <ImageSource id="live-bhunaksha-overview"
                url={apiBase+imageWindowUrl(selected!.id,overviewWindow)}
                coordinates={imageCorners(overviewWindow.bounds)}>
                <Layer id="live-cadastral-overview" type="raster" source="live-bhunaksha-overview"
                  paint={cadastralRasterPaint(showDetail?0:1)}/>
              </ImageSource>}
            {!showingSaved&&overviewWindow&&lengthTiles&&
              <ImageSource id="live-karam-overview"
                url={apiBase+imageWindowUrl(selected!.id,overviewWindow,true)}
                coordinates={imageCorners(overviewWindow.bounds)}>
                <Layer id="live-karam-overview-layer" type="raster" source="live-karam-overview"
                  paint={cadastralRasterPaint(showDetail?0:1)}/>
              </ImageSource>}
            {!showingSaved&&selectedDetail&&
              <ImageSource key={'live-bhunaksha-detail-'+imageWindowKey(selectedDetail)}
                id={'live-bhunaksha-detail-'+imageWindowKey(selectedDetail)}
                url={selectedDetailEntry!.baseUri}
                coordinates={imageCorners(selectedDetail.bounds)}>
                <Layer id={'live-cadastral-detail-'+imageWindowKey(selectedDetail)}
                  type="raster" source={'live-bhunaksha-detail-'+imageWindowKey(selectedDetail)}
                  paint={cadastralRasterPaint(showDetail?1:.001)}/>
              </ImageSource>}
            {!showingSaved&&selectedDetail&&selectedDetailEntry?.karamUri&&lengthTiles&&
              <ImageSource key={'live-karam-detail-'+imageWindowKey(selectedDetail)}
                id={'live-karam-detail-'+imageWindowKey(selectedDetail)}
                url={selectedDetailEntry!.karamUri}
                coordinates={imageCorners(selectedDetail.bounds)}>
                <Layer id={'live-karam-detail-layer-'+imageWindowKey(selectedDetail)}
                  type="raster" source={'live-karam-detail-'+imageWindowKey(selectedDetail)}
                  paint={cadastralRasterPaint(showDetail?1:.001)}/>
              </ImageSource>}
            {highlightTiles&&current?.bounds&&
              <RasterSource id="live-highlight" tiles={[apiBase+highlightTiles]}
                tileSize={256} minzoom={12} maxzoom={19}>
                <Layer id="selected-plot" type="raster" source="live-highlight"
                  paint={cadastralRasterPaint(.9)}/>
              </RasterSource>}

          </Map>}
        {/* A test-only accessibility target spans the map. It does not
            receive touches, so UIAutomator's real two-finger events reach
            the native MapLibre view below. Production UI is unchanged. */}
        {zoomTrace&&mapStatus==='ready'&&rendered&&
          <View collapsable={false} pointerEvents="none" accessible
            importantForAccessibility="yes"
            accessibilityLabel="Khasra zoom test target"
            testID="khasra-zoom-test-target"
            style={StyleSheet.absoluteFill}/>}
        {(mapStatus==='loading'||(mapStatus==='ready'&&!rendered&&(!openLayersTest||showingSaved)))&&
          <View style={styles.mapOverlay}><ActivityIndicator size="large" color={GREEN}/>
            <Text style={styles.overlayText}>Loading {mapMode==='saved'?'saved':'live BhuNaksha'} cadastral map…</Text></View>}
        {mapStatus==='unavailable'&&<View style={styles.mapOverlay}>
          <Text style={styles.overlayText}>Live map unavailable</Text>
          <Text style={styles.muted}>Punjab BhuNaksha did not provide a usable cadastral map for this village. The village remains in the directory.</Text>
          <Pressable style={styles.mainButton} onPress={()=>navigate('villages')}><Text style={styles.mainButtonText}>Choose village</Text></Pressable>
        </View>}
        {mapStatus==='error'&&<View style={styles.mapOverlay}>
          <Text style={styles.overlayText}>{mapError}</Text>
          <Pressable style={styles.mainButton} onPress={()=>setAttempt(n=>n+1)}><Text style={styles.mainButtonText}>Retry live map</Text></Pressable>
        </View>}
        {rendered&&mapStatus==='ready'&&<View style={styles.mapTools}>
          {(showingSaved?savedMap?.calculatedLabels:karamPath)&&<Pressable accessibilityRole="switch"
            accessibilityLabel={showingSaved?'Calculated Karam':'Karam labels'} accessibilityState={{checked:showKaram}}
            style={[styles.pill,showKaram&&styles.pillActive]} onPress={()=>setShowKaram(v=>!v)}>
            <Text style={[styles.pillText,showKaram&&styles.pillActiveText]}>
              {showingSaved?'Calculated Karam':showKaram?'✓ Karam labels':'Show Karam labels'}</Text>
          </Pressable>}
          <Pressable style={styles.pill} onPress={()=>{
            if(openLayersTest&&!showingSaved){
              if(current?.bounds)setPilotFit({seq:++pilotFitSeq.current,bounds:current.bounds,parcel:false});
            }
            else {
              pendingCameraAction.current=true;
              camera.current?.fitBounds(bounds!,{
                padding:{top:24,right:24,bottom:55,left:24},duration:350,
              });
            }
          }}><Text style={styles.pillText}>Fit map</Text></Pressable>
        </View>}
        {rendered&&mapStatus==='ready'&&!findingParcel&&!parcelResult&&<View style={styles.selectionPanel}>
          {showingSaved?<View>
            <Text style={styles.backupNotice}>{savedMap?.calculatedLabels?'Calculated from saved parcel boundaries.':'Calculated Karam unavailable.'} Original Bhunaksha markings appear on the live map where available.</Text>
            {savedSelection?<View>
              <Text style={styles.selectionTitle}>Khasra {savedSelection.khasra||'Not recorded by source'}</Text>
              <Text style={styles.muted}>Saved map area: {savedSelection.mapAreaRaw??'Not available'} (source units unverified)</Text>
            </View>:<Text style={styles.muted}>Tap a saved parcel to see its recorded khasra and map area.</Text>}
            <Text style={styles.backupNotice}>Source checks: {dateOnly(savedMap?.metadata.oldestSourceCheck)}–{dateOnly(savedMap?.metadata.latestSourceCheck)}. Saved copy may be outdated. Verify official records.</Text>
          </View>:<View>
              <Text style={styles.selectionTitle}>Tap a parcel on the map</Text>
              <Text style={styles.muted}>{lookupStatus==='no_hit'?'No parcel found at that point.':
                lookupStatus==='error'?lookupError:'Tap inside a field to view its live information.'}</Text>
              <Pressable accessibilityRole="button" style={styles.inlineSearch} onPress={()=>navigate('search')}>
                <Text style={styles.inlineSearchText}>⌕  Search a khasra number</Text></Pressable>
            </View>}
        </View>}
        {(findingParcel||parcelResult)&&<View pointerEvents={parcelResult?'box-none':'none'} style={styles.parcelLookupOverlay}>
          {parcelResult?<View style={[styles.parcelLookupCard,styles.parcelResultCard]}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close parcel summary"
              style={styles.parcelResultClose} onPress={()=>setLookupStatus('idle')}>
              <Text style={styles.parcelResultCloseText}>×</Text>
            </Pressable>
            <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.parcelResultTitle}>
              Khasra {parcelResult.khasra}
            </Text>
            <Text style={[styles.muted,styles.parcelResultArea]}>
              Area from BhuNaksha: {parcelResult.areaRaw??'Not available'} (source units not confirmed)
            </Text>
            <Pressable accessibilityRole="button" style={[styles.mainButton,styles.parcelResultAction]}
              onPress={()=>{setParcelTab('details');navigate('parcel');}}>
              <Text style={styles.mainButtonText}>View parcel details   →</Text>
            </Pressable>
          </View>:<View style={styles.parcelLookupCard} accessible accessibilityRole="progressbar"
            accessibilityLiveRegion="polite" accessibilityLabel="Finding parcel from BhuNaksha">
            <ActivityIndicator size="large" color={GREEN}/>
            <Text style={styles.parcelLookupText}>Finding parcel from BhuNaksha…</Text>
          </View>}
        </View>}
      </View>
      <Text style={styles.mapSource}>{showingSaved?'Kisaan saved source copy':openLayersTest?'Live: Punjab BhuNaksha · OpenLayers test':'Live: Punjab BhuNaksha'} · Cadastral viewing only. Not a legal boundary survey.</Text>
    </View>}

    {screen==='search'&&<ScrollView contentContainerStyle={styles.searchPage} keyboardShouldPersistTaps="handled">
      <Text style={styles.sectionLabel}>SELECTED VILLAGE</Text>
      <Pressable style={styles.selectionBox} onPress={()=>navigate('search-villages')}>
        <Text style={styles.selectionBoxText}>{selected?`${selected.name} · ${selected.district.name}`:'Choose district and village'}</Text>
        <Text style={styles.chevron}>⌄</Text>
      </Pressable>
      <Text style={styles.sectionLabel}>KHASRA NUMBER</Text>
      <TextInput accessibilityLabel="Khasra number" style={styles.textInput}
        value={khasra} onChangeText={setKhasra} maxLength={100}
        placeholder="For example 10//21" autoCapitalize="none" autoCorrect={false}
        onSubmitEditing={()=>void searchKhasra()} returnKeyType="search"/>
      <Pressable style={[styles.mainButton,!selected&&styles.inactiveButton]}
        disabled={!selected||lookupStatus==='loading'} onPress={()=>void searchKhasra()}>
        <Text style={styles.mainButtonText}>{lookupStatus==='loading'?'Searching live source…':'⌕  Search khasra'}</Text></Pressable>
      {lookupStatus==='loading'&&<ActivityIndicator color={GREEN}/>}
      {lookupStatus==='no_hit'&&<Text style={styles.empty}>No matching khasra found in the {showingSaved?'saved':'live'} village map.</Text>}
      {lookupStatus==='error'&&<Text style={styles.error}>{lookupError}</Text>}
      {matches.length>0&&<View style={styles.resultsGroup}>
        <Text style={styles.sectionTitle}>{matches.length} matching parcel{matches.length===1?'':'s'}</Text>
        {matches.map(match=><Pressable key={match.plotId} style={styles.resultCard}
          onPress={()=>void getDetails(match)}>
          <Text style={styles.resultIcon}>🗺️</Text>
          <View style={{flex:1}}><Text style={styles.actionTitle}>Khasra {match.khasra}</Text>
            <Text style={styles.muted}>{selected?.name} · {showingSaved?'Saved parcel '+match.plotId:'BhuNaksha live record'}</Text></View>
          <Text style={styles.chevron}>›</Text>
        </Pressable>)}
        <Text style={styles.smallNotice}>Repeated khasra labels are shown separately where the source supplies different parcel IDs.</Text>
      </View>}
      {recent.length>0&&<View style={styles.resultsGroup}><Text style={styles.sectionTitle}>Recent khasras this session</Text>
        <View style={styles.chipRow}>{recent.map(item=><Pressable key={item} style={styles.recentChip}
          onPress={()=>{setKhasra(item);setMatches([]);setLookupStatus('idle');}}>
          <Text style={styles.pillText}>{item}</Text></Pressable>)}</View></View>}
    </ScrollView>}

    {screen==='parcel'&&parcel&&<ScrollView contentContainerStyle={styles.detailPage} keyboardShouldPersistTaps="handled">
      <View style={styles.detailTabs}>
        {([{id:'details',title:'Land details'},{id:'owners',title:'Ownership'},{id:'more',title:'More'}] as const)
          .map(item=><Pressable key={item.id} style={[styles.detailTab,parcelTab===item.id&&styles.detailTabOn]}
            accessibilityRole="button" accessibilityState={{selected:parcelTab===item.id}}
            onPress={()=>setParcelTab(item.id)}>
            <Text style={[styles.tabLabel,parcelTab===item.id&&styles.tabOnLabel]}>{item.title}</Text>
          </Pressable>)}
      </View>
      {parcelTab==='details'&&<>
        <View style={styles.detailsHighlight}>
          <Text style={styles.sectionLabel}>BHUNAKSHA PARCEL</Text>
          <Text style={styles.largeKhasra}>{parcel.khasra}</Text>
          <Text style={styles.muted}>Source-reported area: {parcel.areaRaw??'Not available'}</Text>
          <Text style={styles.smallNotice}>The source does not independently confirm the unit or legal area.</Text>
        </View>
        {savedField?<Action icon="✓" title="Saved to My Fields" sub="ਮੇਰੇ ਖੇਤ · View saved fields" onPress={()=>navigate('fields')}/>
          :namingField?<View style={styles.dataCard}>
            <Text style={styles.sectionLabel}>Field name (optional) · ਖੇਤ ਦਾ ਨਾਮ</Text>
            <TextInput accessibilityLabel="Field name (optional)" style={styles.textInput}
              value={fieldLabel} maxLength={fieldNameLimit} onChangeText={setFieldLabel}
              returnKeyType="done" onSubmitEditing={saveField}/>
            {fieldSaveFailed&&<Text style={styles.error} accessibilityLiveRegion="polite">
              This field could not be saved on this device. Please retry.
            </Text>}
            <Pressable accessibilityRole="button" style={styles.mainButton} onPress={saveField}>
              <Text style={styles.mainButtonText}>Save · ਸੰਭਾਲੋ</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={styles.secondaryButton} onPress={()=>setNamingField(false)}>
              <Text style={styles.secondaryText}>Cancel</Text>
            </Pressable>
          </View>:<Action icon="▱" title="Save this field · ਖੇਤ ਸੰਭਾਲੋ" sub="Add to My Fields" onPress={()=>{
            setFieldLabel('');setFieldSaveFailed(false);setNamingField(true);
          }}/>}
        <View style={styles.dataCard}>
          <InfoRow label="Khasra number" value={parcel.khasra}/>
          <InfoRow label="Map area (BhuNaksha value)" value={parcel.mapAreaRaw}/>
          <InfoRow label="Estimated map area" value={mapAreaEstimate}/>
          <InfoRow label="Formatted area (source)" value={parcel.formattedAreaRaw}/>
          <InfoRow label="Khewat" value={parcel.owners[0]?.khewat}/>
          <InfoRow label="Number of ownership entries" value={parcel.owners.length}/>
        </View>
        {mapAreaEstimate&&<Text style={styles.smallNotice}>Square-foot estimate from the mapped boundary. Verify the recorded area with the Punjab Revenue Department.</Text>}
        <Pressable style={styles.actionCard} onPress={()=>{
          if(karamPath)setShowKaram(true);
          goToMap();
        }}><Text style={styles.actionEmoji}>📏</Text>
          <View style={{flex:1}}><Text style={styles.actionTitle}>Original Karam annotations</Text>
            <Text style={styles.actionSub}>{karamPath?
              'View original BhuNaksha Karam labels on the map':'Original Karam markings may not be available for this village'}</Text></View>
          <Text style={styles.chevron}>›</Text></Pressable>
        <Pressable style={styles.secondaryButton} onPress={goToMap}>
          <Text style={styles.secondaryText}>← Show parcel on cadastral map</Text></Pressable>
      </>}
      {parcelTab==='owners'&&<>
        <Text style={styles.sectionTitle}>Ownership · Khasra {parcel.khasra}</Text>
        {!parcel.ownershipAvailable?<View style={styles.dataCard}>
          <Text style={styles.actionTitle}>Ownership data unavailable</Text>
          <Text style={styles.muted}>BhuNaksha did not provide ownership entries for this parcel.</Text>
        </View>:<>
          <View style={styles.dataCard}>
            <Text style={styles.actionTitle}>Search owner or family name</Text>
            <TextInput accessibilityLabel="Search owner or family name" style={styles.textInput}
              value={ownerName} maxLength={ownerQueryLimit} onChangeText={setOwnerName} placeholder="ਮਾਲਕ ਦਾ ਨਾਮ"
              autoCapitalize="none" autoCorrect={false} returnKeyType="search"/>
            <Text style={styles.muted}>Use the spelling shown in BhuNaksha.</Text>
            {ownerName!==''&&<Pressable accessibilityRole="button" style={styles.clearOwnerQuery}
              onPress={()=>setOwnerName('')}>
              <Text style={styles.secondaryText}>Clear name search</Text>
            </Pressable>}
          </View>
          <Text accessibilityLiveRegion="polite" style={styles.muted}>
            {ownerMatches.length===0?'No matching owner name in this parcel’s entries.':
              `Showing ${ownerMatches.length} of ${parcel.owners.length} BhuNaksha entries`}
          </Text>
          {ownerMatches.map(({owner,number})=><View key={number} style={styles.dataCard}>
            <Text style={styles.ownerIndex}>Owner entry {number}</Text>
            <Text style={styles.ownerName}>{owner.fullName}</Text>
            <InfoRow label="Recorded share" value={owner.share}/>
            <InfoRow label="Khewat number" value={owner.khewat}/>
            <InfoRow label="Recorded field area" value={owner.fieldArea}/>
            <InfoRow label="Land type" value={owner.landType}/>
          </View>)}
        </>}
        <Text style={styles.smallNotice}>Shares are shown exactly as supplied. Their scope may be a revenue holding, not the selected parcel. Do not assume they add up to 100%.</Text>
      </>}
      {parcelTab==='more'&&<View style={styles.dataCard}>
        <InfoRow label="Source" value="Punjab BhuNaksha (live)"/>
        <InfoRow label="Last checked by Kisaan" value={dateOnly(parcel.checkedAt)}/>
        <InfoRow label="Original plot ID" value={parcel.plotId}/>
        <Text style={styles.smallNotice}>{parcel.notice}</Text>
      </View>}
      <Text style={styles.detailSource}>Live Punjab BhuNaksha · Retrieved {dateOnly(parcel.checkedAt)}. Confirm current ownership with the Punjab Revenue Department.</Text>
    </ScrollView>}

    {screen==='owner'&&<ScrollView contentContainerStyle={styles.searchPage} keyboardShouldPersistTaps="handled">
      {villageForOwner?<VillageOwnerSearch key={villageForOwner.id} village={villageForOwner}
        changeVillage={()=>navigate('owner-villages')} onParcel={found=>openVillage(villageForOwner,found)}/>
        :<Pressable accessibilityRole="button" style={styles.mainButton} onPress={()=>navigate('owner-villages')}>
          <Text style={styles.mainButtonText}>Choose a village</Text>
        </Pressable>}
      {ownerParcel&&<Pressable accessibilityRole="button" style={styles.secondaryButton} onPress={()=>{
        setParcelTab('owners');setOwnerName('');navigate('parcel');
      }}><Text style={styles.secondaryText}>Open ownership for Khasra {ownerParcel.khasra}</Text></Pressable>}
    </ScrollView>}

    {screen!=='home'&&screen!=='villages'&&screen!=='search-villages'&&screen!=='owner-villages'&&<View style={styles.navBar}>
      {([{id:'home',label:'Home',icon:'⌂'},{id:'map',label:'Map',icon:'▱'},
        {id:'search',label:'Khasra',icon:'⌕'},{id:'owner',label:'Owner',icon:'♙'}] as const)
        .map(tab=><Pressable accessibilityRole="button" key={tab.id}
          accessibilityState={{selected:screen===tab.id}} style={styles.navItem}
          onPress={()=>tab.id==='map'?goToMap():tab.id==='search'&&!selected?navigate('search-villages'):navigate(tab.id)}>
          <Text style={[styles.navIcon,screen===tab.id&&styles.navActive]}>{tab.icon}</Text>
          <Text style={[styles.navLabel,screen===tab.id&&styles.navActive]}>{tab.label}</Text></Pressable>)}
    </View>}
  </SafeAreaView>;
}
const styles=StyleSheet.create({
  savedField:{flexDirection:'row',alignItems:'center',gap:4},
  savedFieldAction:{flex:1,minWidth:0},
  removeField:{minHeight:48,justifyContent:'center',paddingHorizontal:8},
  openingField:{flexDirection:'row',alignItems:'center',gap:8},
  screen:{flex:1,backgroundColor:PAPER,paddingTop:Platform.OS==='android'?NativeStatusBar.currentHeight??0:0},
  pageHeader:{minHeight:67,flexDirection:'row',alignItems:'center',paddingHorizontal:14,paddingBottom:10,backgroundColor:'#fff',gap:10},
  back:{width:37,height:42,alignItems:'center',justifyContent:'center'},backSymbol:{fontSize:33,color:'#163D2C'},
  pageTitle:{fontSize:19,fontWeight:'700',color:'#122E20'},pageSub:{fontSize:12,color:'#67766C',marginTop:2},
  villageChange:{backgroundColor:LEAF,paddingHorizontal:12,paddingVertical:10,borderRadius:8},
  villageChangeText:{fontSize:12,fontWeight:'700',color:GREEN},
  homeContent:{flexGrow:1,backgroundColor:'#fff',paddingBottom:20},
  brandHeader:{backgroundColor:'#fff',paddingHorizontal:18,paddingVertical:14},
  brandLogo:{width:128,height:35}, mapLogo:{width:64,height:20},
  hero:{backgroundColor:'#103e29',padding:22,minHeight:142,justifyContent:'center',overflow:'hidden'},
  heroPattern:{position:'absolute',right:0,top:0,height:'100%',width:'45%'},
  heroHeadline:{fontSize:34,fontWeight:'800',color:'white',maxWidth:'70%'},
  homeActions:{gap:10,paddingHorizontal:16,paddingVertical:18},
  homeCard:{flexDirection:'row',alignItems:'center',gap:16,minHeight:68,paddingHorizontal:16,paddingVertical:12,
    borderRadius:12,borderWidth:1,borderColor:'#a8bcaf',backgroundColor:'white'},
  homeCardPressed:{backgroundColor:'#f4f8f5',borderColor:'#103e29'},
  homeCardIcon:{width:27,height:27},homeCardTitle:{flex:1,fontSize:17,fontWeight:'700',color:'#13281b'},
  actionCard:{backgroundColor:'white',borderRadius:12,borderWidth:1,borderColor:'#DDE5DD',paddingHorizontal:13,paddingVertical:15,flexDirection:'row',alignItems:'center',gap:12},
  actionIcon:{width:39,height:39,borderRadius:8,alignItems:'center',justifyContent:'center',backgroundColor:'#E8F1E6'},
  actionEmoji:{fontSize:22,color:GREEN},actionTitle:{fontSize:14,fontWeight:'700',color:'#173B29'},
  actionSub:{fontSize:11.5,color:'#67766D',lineHeight:17,marginTop:3},chevron:{fontSize:24,color:GREEN},
  homeNote:{fontSize:11.5,color:'#637669',paddingHorizontal:18,lineHeight:17},
  navBar:{height:63,backgroundColor:'white',borderTopWidth:1,borderColor:'#DEE5DE',flexDirection:'row',justifyContent:'space-around',paddingBottom:4},
  navItem:{flex:1,justifyContent:'center',alignItems:'center',gap:1},navIcon:{fontSize:23,color:'#63756B'},
  navLabel:{fontSize:10.5,color:'#607267'},navActive:{fontWeight:'800',color:GREEN},
  mapPage:{flex:1},mapTabs:{height:49,backgroundColor:'white',flexDirection:'row',padding:6,gap:8},
  mapTabActive:{flex:1,backgroundColor:GREEN,borderRadius:7,alignItems:'center',justifyContent:'center'},
  mapTabActiveText:{color:'white',fontWeight:'700',fontSize:12},
  mapTabDisabled:{flex:1,backgroundColor:'#EDF0EE',borderRadius:7,alignItems:'center',justifyContent:'center'},
  mapTabDisabledText:{color:'#6B756D',fontSize:12},
  mapArea:{flex:1,backgroundColor:'#F6F2E8',minHeight:220},
  mapOverlay:{...StyleSheet.absoluteFill,alignItems:'center',justifyContent:'center',gap:12,backgroundColor:'#F8F7EE',padding:24},
  overlayText:{fontSize:15,textAlign:'center',color:'#1E5037',fontWeight:'600'},
  muted:{fontSize:12,color:'#66756B',lineHeight:19},
  mapTools:{position:'absolute',top:10,left:10,right:10,flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',gap:7},
  pill:{backgroundColor:'white',paddingVertical:11,paddingHorizontal:13,borderRadius:8,elevation:2},
  pillActive:{backgroundColor:GREEN},pillText:{fontSize:11.5,fontWeight:'700',color:GREEN},
  pillActiveText:{color:'white'},
  selectionPanel:{position:'absolute',bottom:10,left:10,right:10,padding:15,borderRadius:12,backgroundColor:'white',elevation:5,borderColor:'#DDE6DC',borderWidth:1},
  selectionTitle:{fontSize:15,fontWeight:'800',color:'#123C29'},
  parcelLookupOverlay:{...StyleSheet.absoluteFill,alignItems:'center',justifyContent:'center',padding:24,zIndex:2},
  parcelLookupCard:{alignItems:'center',gap:12,padding:22,borderRadius:14,backgroundColor:'#fff',
    borderColor:'#DDE6DC',borderWidth:1,elevation:6},
  parcelLookupText:{fontSize:16,fontWeight:'600',color:'#1E5037',textAlign:'center'},
  parcelResultCard:{width:'100%',maxWidth:320,paddingTop:30,paddingBottom:20},
  parcelResultTitle:{fontSize:20,fontWeight:'700',color:'#123C29',textAlign:'center'},
  parcelResultArea:{textAlign:'center'},
  parcelResultClose:{position:'absolute',top:0,right:0,width:48,height:48,alignItems:'center',justifyContent:'center'},
  parcelResultCloseText:{fontSize:22,color:'#526559'},
  parcelResultAction:{alignSelf:'stretch',minHeight:48,marginTop:0},
  inlineSearch:{marginTop:10,alignSelf:'flex-start',paddingVertical:7},inlineSearchText:{color:GREEN,fontSize:12,fontWeight:'700'},
  backupNotice:{color:'#805B13',fontSize:12,lineHeight:18},mapSource:{fontSize:10.5,color:'#657567',paddingVertical:5,textAlign:'center',backgroundColor:'#fff'},
  mainButton:{borderRadius:8,backgroundColor:GREEN,paddingHorizontal:16,paddingVertical:13,alignItems:'center',justifyContent:'center',marginTop:10},
  mainButtonText:{color:'white',fontSize:13,fontWeight:'700'},
  inactiveButton:{backgroundColor:'#93A599'},
  searchPage:{padding:18,gap:10,paddingBottom:48},sectionLabel:{fontSize:10.5,letterSpacing:.9,fontWeight:'800',color:'#6F776C',marginTop:5},
  selectionBox:{backgroundColor:'#EDF2EC',borderRadius:8,borderWidth:1,borderColor:'#D1DED3',padding:15,flexDirection:'row',alignItems:'center'},
  selectionBoxText:{color:'#20452F',fontSize:14,flex:1,fontWeight:'600'},
  textInput:{borderColor:'#B7CBBF',borderWidth:1,borderRadius:9,backgroundColor:'white',color:'#193B2A',fontSize:16,paddingHorizontal:14,paddingVertical:13},
  empty:{padding:14,color:'#66756B',fontSize:13},error:{color:'#A02C27',fontSize:12.5,marginTop:6},
  resultsGroup:{marginTop:15,gap:9},sectionTitle:{fontSize:17,fontWeight:'800',color:'#183C29',marginBottom:3},
  resultCard:{backgroundColor:'white',borderRadius:10,padding:14,flexDirection:'row',alignItems:'center',gap:13,borderColor:'#DDE7DD',borderWidth:1},
  resultIcon:{fontSize:24},chipRow:{flexDirection:'row',gap:7,flexWrap:'wrap'},
  recentChip:{backgroundColor:'#EDF3E9',paddingHorizontal:13,paddingVertical:11,borderRadius:8},
  smallNotice:{fontSize:11.5,color:'#718076',lineHeight:18,marginTop:5},
  detailPage:{padding:14,gap:13,paddingBottom:48},detailTabs:{flexDirection:'row',backgroundColor:'#EEF1EE',padding:4,borderRadius:9},
  detailTab:{flex:1,paddingVertical:11,borderRadius:7,alignItems:'center'},detailTabOn:{backgroundColor:GREEN},
  tabLabel:{color:'#587067',fontSize:12,fontWeight:'700'},tabOnLabel:{color:'white'},
  detailsHighlight:{backgroundColor:'#EEF5E9',padding:17,borderRadius:12,gap:4},
  largeKhasra:{fontSize:25,fontWeight:'800',color:GREEN},
  dataCard:{backgroundColor:'white',borderWidth:1,borderColor:'#DEE7DE',borderRadius:12,paddingHorizontal:14,paddingVertical:8,gap:5},
  infoRow:{paddingVertical:9,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:'#E4EAE3',flexDirection:'row',justifyContent:'space-between',gap:10},
  infoLabel:{fontSize:12,color:'#597265',flex:1},infoValue:{fontSize:12,color:'#193C2B',fontWeight:'600',flex:1,textAlign:'right'},
  secondaryButton:{backgroundColor:'#E6F1E7',padding:15,borderRadius:9,alignItems:'center'},
  secondaryText:{fontSize:13,fontWeight:'700',color:GREEN},
  ownerIndex:{fontSize:12,color:'#698277',marginTop:8,fontWeight:'700'},
  ownerName:{fontSize:17,color:'#163D2B',fontWeight:'700',lineHeight:25,marginBottom:5},
  detailSource:{fontSize:11.5,color:'#637668',lineHeight:18,padding:5},
  clearOwnerQuery:{minHeight:44,alignSelf:'flex-start',justifyContent:'center'},
});
