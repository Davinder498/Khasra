import { describe, expect, it } from 'vitest';
import { searchSavedKhasra, findSavedParcelAt, type SavedMapFeature } from '../shared/saved-map';

const outer = [[75,31],[76,31],[76,32],[75,32],[75,31]];
const hole = [[75.3,31.3],[75.7,31.3],[75.7,31.7],[75.3,31.7],[75.3,31.3]];
const saved: SavedMapFeature[] = [
  {type:'Feature',geometry:{type:'Polygon',coordinates:[outer,hole]},
    properties:{sourcePlotId:'first',khasra:'4//12',mapAreaRaw:'1000'}},
  {type:'Feature',geometry:{type:'MultiPolygon',coordinates:[
    [[[77,31],[78,31],[78,32],[77,32],[77,31]]],
    [[[79,31],[79.5,31],[79.5,32],[79,32],[79,31]]],
  ]},properties:{sourcePlotId:'second',khasra:null,mapAreaRaw:null}},
];

describe('saved Android cadastral map selection',()=>{
  it('identifies a source-backed khasra from the saved polygon',()=>{
    expect(findSavedParcelAt(saved,75.2,31.4)).toEqual({
      sourcePlotId:'first',khasra:'4//12',mapAreaRaw:'1000',
    });
  });
  it('does not select a hole or a point outside saved parcels',()=>{
    expect(findSavedParcelAt(saved,75.5,31.5)).toBeNull();
    expect(findSavedParcelAt(saved,74,30)).toBeNull();
  });
  it('supports separate multipolygon islands and source-empty labels',()=>{
    expect(findSavedParcelAt(saved,79.25,31.5)).toEqual({
      sourcePlotId:'second',khasra:null,mapAreaRaw:null,
    });
  });
  it('rejects invalid location coordinates',()=>{
    expect(findSavedParcelAt(saved,NaN,31)).toBeNull();
    expect(findSavedParcelAt(saved,75,Infinity)).toBeNull();
  });
});

it('finds all exact saved khasra matches without merging duplicate or empty labels', () => {
  const features = [...saved, { ...saved[0], properties: { ...saved[0].properties, sourcePlotId: 'third' } }];
  expect(searchSavedKhasra(features, ' 4//12 ').map(match => match.plotId)).toEqual(['first', 'third']);
  expect(searchSavedKhasra(features, '4//1')).toEqual([]);
  expect(searchSavedKhasra(features, ' ')).toEqual([]);
});
