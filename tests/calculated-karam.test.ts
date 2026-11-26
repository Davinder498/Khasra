import { expect, it } from 'vitest';
import { calculateSavedBoundaries } from '../shared/calculated-karam';
import type { SavedMapFeature } from '../shared/saved-map';

const rectangle = (left: number, right: number, bottom: number, top: number) =>
  [[left, bottom], [right, bottom], [right, top], [left, top], [left, bottom]];
const calculate = (...geometries: SavedMapFeature['geometry'][]) => calculateSavedBoundaries({
  metadata: { projection: 'native' }, features: geometries.map(geometry => ({ geometry })),
});

it('measures reversed and differently divided shared edges once, preserving original vertices', () => {
  const edges = calculate(
    { type: 'Polygon', coordinates: [rectangle(0, 3, 0, 4)] },
    { type: 'Polygon', coordinates: [rectangle(3, 6, 0, 1)] },
    { type: 'Polygon', coordinates: [rectangle(3, 6, 1, 4)] },
  );
  const shared = edges.filter(edge => edge.start[0] === 3 && edge.end[0] === 3);
  expect(shared).toHaveLength(2);
  expect(shared.map(edge => edge.karam)).toEqual([1 / 1.6764, 3 / 1.6764]);
  expect(edges).toHaveLength(10);
});

it('includes holes and disconnected parts without bridging gaps or rounding fractional Karam', () => {
  const ring = rectangle(0, 4, 0, 4);
  ring.splice(1, 0, ring[0]);
  const edges = calculate({ type: 'MultiPolygon', coordinates: [
    [ring, rectangle(1, 2, 1, 2)], [rectangle(10, 11, 0, 4)],
  ] });
  expect(edges).toHaveLength(12);
  expect(Math.max(...edges.map(edge => edge.karam))).toBeCloseTo(4 / 1.6764);
});

it('rejects geographic coordinates and invalid native positions', () => {
  expect(() => calculateSavedBoundaries({ metadata: { projection: 'geographic' }, features: [] })).toThrow();
  expect(() => calculate({ type: 'Polygon', coordinates: [rectangle(0, NaN, 0, 1)] })).toThrow();
});
