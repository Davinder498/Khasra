import {describe,it,expect} from 'vitest';
import {parseBackupInventory} from '../supabase/functions/import-bhunaksha-parcels/inventory';
describe('private backup inventory',()=>{
 it('preserves repeated and blank khasra labels',()=>{
  expect(parseBackupInventory({id:['a','b','c'],kide:['12//1','12//1','']})).toEqual([
   {source_plot_id:'a',plot_no_raw:'12//1',source_ordinal:1},
   {source_plot_id:'b',plot_no_raw:'12//1',source_ordinal:2},
   {source_plot_id:'c',plot_no_raw:'',source_ordinal:3}
  ]);
 });
 it('distinguishes missing, malformed, empty, duplicate and oversized inventories',()=>{
  expect(()=>parseBackupInventory(null)).toThrow('not an object');
  expect(()=>parseBackupInventory({id:[]})).toThrow('array missing');
  expect(()=>parseBackupInventory({id:['a'],kide:[]})).toThrow('length mismatch');
  expect(()=>parseBackupInventory({id:[],kide:[]})).toThrow('zero source features');
  expect(()=>parseBackupInventory({id:['private-id','private-id'],kide:['1','2']})).toThrow('Duplicate source feature ID at ordinal 2');
  expect(()=>parseBackupInventory({id:[1],kide:['1']})).toThrow('Invalid source feature ID');
  expect(()=>parseBackupInventory({id:['a'],kide:[null]})).toThrow('Invalid source feature label');
  expect(()=>parseBackupInventory({id:Array(10001).fill('a'),kide:Array(10001).fill('1')})).toThrow('safety limit');
 });
 it('does not disclose identifiers or labels in diagnostics',()=>{
  expect(()=>parseBackupInventory({id:['private-id','private-id'],kide:['private-label','private-label']})).toThrow(/^Duplicate source feature ID at ordinal 2$/);
 });
});
