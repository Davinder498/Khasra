import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { BrowseResults, Village, VillageResults } from '../shared/villages';
import { coverageNotice } from '../shared/villages';
import { readApi } from './api';

type Region={code:string;name:string};
export function VillagePicker({ onSelect, onClose }: { onSelect: (v: Village) => void; onClose?: () => void }) {
  // Default experience: district -> villages, with optional tehsil filter.
  // Free-text search remains available without selecting a district.
  const [mode,setMode]=useState<'search'|'browse'>('browse');
  const [text,setText]=useState('');
  const [district,setDistrict]=useState<Region|null>(null);
  const [tehsil,setTehsil]=useState<Region|null>(null);
  const [page,setPage]=useState(0);
  const [total,setTotal]=useState(0);
  const [hasMore,setHasMore]=useState(false);
  const [villages,setVillages]=useState<Village[]>([]);
  const [items,setItems]=useState<Region[]>([]);
  const [status,setStatus]=useState<'idle'|'loading'|'ready'|'error'>('idle');
  const [error,setError]=useState('');
  const [attempt,setAttempt]=useState(0);
  const resultsRef=useRef<ScrollView>(null);
  const q=text.normalize('NFC').trim();

  useEffect(()=>{
    let active=true;
    const controller=new AbortController();
    setVillages([]);setItems([]);setError('');setTotal(0);setHasMore(false);
    if(mode==='search' && q.length<2){
      setStatus('idle');
      return ()=>controller.abort();
    }
    setStatus('loading');
    let deadline:ReturnType<typeof setTimeout>|undefined;
    const debounce=setTimeout(async()=>{
      deadline=setTimeout(()=>controller.abort(),12000);
      try{
        if(mode==='search'){
          const data=await readApi<VillageResults>(`/api/villages?q=${encodeURIComponent(q)}`,controller.signal);
          if(active){setVillages(data.villages);setStatus('ready');}
        }else{
          const params=new URLSearchParams();
          if(district)params.set('district',district.code);
          if(tehsil)params.set('tehsil',tehsil.code);
          if(district)params.set('page',String(page));
          const data=await readApi<BrowseResults>(`/api/villages/browse?${params}`,controller.signal);
          if(active){
            setVillages(data.villages);setItems(data.items);
            setTotal(data.total);setHasMore(data.hasMore);setStatus('ready');
          }
        }
      }catch(cause){
        if(active){
          setError(controller.signal.aborted?'The request timed out. Please retry.':cause instanceof Error?cause.message:'Could not load villages.');
          setStatus('error');
        }
      }finally{clearTimeout(deadline);}
    },mode==='search'?300:0);
    return()=>{active=false;clearTimeout(debounce);clearTimeout(deadline);controller.abort();};
  },[mode,q,district,tehsil,page,attempt]);

  function chooseDistrict(value:Region|null){
    setDistrict(value);setTehsil(null);setPage(0);resultsRef.current?.scrollTo({y:0,animated:false});
  }
  function chooseTehsil(value:Region|null){
    setTehsil(value);setPage(0);resultsRef.current?.scrollTo({y:0,animated:false});
  }
  function changePage(next:number){
    setPage(next);resultsRef.current?.scrollTo({y:0,animated:false});
  }

  return <View style={styles.panel}>
    <View style={styles.tabs}>
      {(['browse','search'] as const).map(tab=><Pressable key={tab} accessibilityRole="button"
        accessibilityState={{selected:mode===tab}} style={[styles.tab,mode===tab&&styles.active]}
        onPress={()=>setMode(tab)}>
        <Text style={styles.tabText}>{tab==='browse'?'Choose district':'Search village'}</Text>
      </Pressable>)}
      {onClose&&<Pressable accessibilityRole="button" accessibilityLabel="Close village picker"
        style={styles.close} onPress={onClose}><Text>Close</Text></Pressable>}
    </View>
    {mode==='search'?<TextInput accessibilityLabel="Search Bhunaksha village by Punjabi name, English spelling or code"
      style={styles.input} value={text} onChangeText={setText} maxLength={80} autoCorrect={false}
      placeholder="ਪਿੰਡ ਦਾ ਨਾਮ / village name or code" placeholderTextColor="#687369"/>:
      <View style={styles.breadcrumb}>
        <Pressable accessibilityRole="button" onPress={()=>chooseDistrict(null)}><Text style={styles.link}>Districts</Text></Pressable>
        {district&&<Text style={styles.context}> / {district.name}</Text>}
      </View>}
    {mode==='browse'&&district&&<View style={styles.filter}>
      <Text style={styles.filterLabel}>Tehsil (optional)</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterChips} keyboardShouldPersistTaps="handled">
        <Pressable accessibilityRole="button" accessibilityState={{selected:!tehsil}}
          style={[styles.chip,!tehsil&&styles.chipActive]} onPress={()=>chooseTehsil(null)}>
          <Text style={styles.chipText}>All tehsils</Text>
        </Pressable>
        {items.map(item=><Pressable key={item.code} accessibilityRole="button"
          accessibilityState={{selected:tehsil?.code===item.code}}
          style={[styles.chip,tehsil?.code===item.code&&styles.chipActive]}
          onPress={()=>chooseTehsil(item)}><Text style={styles.chipText}>{item.name}</Text></Pressable>)}
      </ScrollView>
    </View>}
    <Text style={styles.coverage}>{coverageNotice}</Text>
    {mode==='browse'&&district&&status==='ready'&&<Text style={styles.count}>
      {total===0?'No Bhunaksha villages found.':`Showing ${page*50+1}–${page*50+villages.length} of ${total} Bhunaksha village entries`}
    </Text>}
    <ScrollView ref={resultsRef} style={styles.results} keyboardShouldPersistTaps="handled">
      {status==='idle'&&<Text style={styles.message}>Enter at least two characters to search a village.</Text>}
      {status==='loading'&&<View style={styles.loading}><ActivityIndicator color="#1e5b43"/><Text style={styles.message}>Loading villages…</Text></View>}
      {status==='error'&&<View><Text accessibilityRole="alert" style={styles.message}>{error}</Text>
        <Pressable accessibilityRole="button" style={styles.retry} onPress={()=>setAttempt(v=>v+1)}>
          <Text style={styles.link}>Retry</Text></Pressable></View>}
      {status==='ready'&&items.length===0&&villages.length===0&&<Text style={styles.message}>
        No matching villages. Try a different district, tehsil or spelling.
      </Text>}
      {status==='ready'&&mode==='browse'&&!district&&items.map(item=><Pressable key={item.code}
        accessibilityRole="button" style={styles.row} onPress={()=>chooseDistrict(item)}>
        <Text style={styles.name}>{item.name}</Text>
        <Text style={styles.context}>See Bhunaksha villages ›</Text>
      </Pressable>)}
      {status==='ready'&&(mode==='search'||Boolean(district))&&villages.map(village=><Pressable
        key={village.id} accessibilityRole="button"
        accessibilityLabel={`${village.name}, ${village.tehsil.name}, ${village.district.name}, ${village.code}`}
        style={styles.row} onPress={()=>onSelect(village)}>
        <Text style={styles.name}>{village.name.trim()}</Text>
        {village.aliases.length>0&&<Text style={styles.alias}>
          {village.aliases.find(a=>a.type==='human_reviewed')?.name??village.aliases[0].name}
          {' · '}{village.aliases.some(a=>a.type==='human_reviewed')?'English search spelling':'Approx. English spelling'}
        </Text>}
        <Text style={styles.context}>{village.tehsil.name} · {village.district.name} · {village.code}</Text>
        {village.mapStatus!=='raster_verified'&&<Text style={styles.unavailable}>Map not yet verified</Text>}
      </Pressable>)}
      {status==='ready'&&mode==='browse'&&district&&total>0&&<View style={styles.pagination}>
        <Pressable accessibilityRole="button" accessibilityState={{disabled:page===0}}
          disabled={page===0} style={styles.pageButton} onPress={()=>changePage(page-1)}>
          <Text style={[styles.link,page===0&&styles.disabled]}>‹ Previous</Text>
        </Pressable>
        <Text style={styles.context}>Page {page+1} of {Math.ceil(total/50)}</Text>
        <Pressable accessibilityRole="button" accessibilityState={{disabled:!hasMore}}
          disabled={!hasMore} style={styles.pageButton} onPress={()=>changePage(page+1)}>
          <Text style={[styles.link,!hasMore&&styles.disabled]}>Next ›</Text>
        </Pressable>
      </View>}
      {status==='ready'&&mode==='search'&&villages.length===20&&<Text style={styles.message}>Showing the first 20 matches. Enter more letters to refine your search.</Text>}
    </ScrollView>
  </View>;
}

const styles=StyleSheet.create({
  panel:{flex:1,backgroundColor:'#fffdf8',padding:14,borderBottomWidth:1,borderColor:'#d6ded2'},
  tabs:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:6},
  tab:{paddingHorizontal:10,paddingVertical:12,borderRadius:8},active:{backgroundColor:'#e2ecdf'},
  tabText:{color:'#194c37',fontWeight:'600'},close:{marginLeft:'auto',paddingVertical:12,paddingHorizontal:6},
  input:{minHeight:48,borderWidth:1,borderColor:'#a5b6a4',borderRadius:8,paddingHorizontal:12,marginTop:10,color:'#153d2c',fontSize:16},
  breadcrumb:{flexDirection:'row',flexWrap:'wrap',paddingVertical:12,alignItems:'center'},
  link:{color:'#1e5b43',fontWeight:'600'},coverage:{fontSize:11,lineHeight:16,color:'#687369',marginVertical:8},
  filter:{marginBottom:6,gap:6},filterLabel:{color:'#526353',fontWeight:'600',fontSize:13},
  filterChips:{gap:6,alignItems:'center',paddingVertical:3},
  chip:{paddingHorizontal:12,paddingVertical:9,borderRadius:20,backgroundColor:'#f0f3eb',borderColor:'#d6ded2',borderWidth:1},
  chipActive:{backgroundColor:'#dceadd',borderColor:'#1e5b43'},chipText:{color:'#194c37',fontSize:13,fontWeight:'600'},
  count:{fontSize:12,color:'#526353',marginBottom:6},
  results:{flex:1},loading:{flexDirection:'row',alignItems:'center',gap:8},
  message:{color:'#526353',paddingVertical:12,lineHeight:20},retry:{paddingVertical:12},
  row:{paddingVertical:12,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:'#d6ded2',gap:4},
  name:{color:'#153d2c',fontSize:18,fontWeight:'600'},alias:{fontSize:12,color:'#435a47'},
  context:{color:'#687369',fontSize:12,lineHeight:18},unavailable:{fontSize:12,color:'#8a5b26'},
  pagination:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8,paddingVertical:18},
  pageButton:{padding:10},disabled:{color:'#a7b1a7'},
});
