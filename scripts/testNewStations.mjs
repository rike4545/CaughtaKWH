import assert from 'node:assert/strict';
import { stationsToAdd, teslaUrlFixes } from './newStations.mjs';

const existing = [{ id: 'BronxNYsupercharger', superchargeInfoId: 1 }, { id: '100', superchargeInfoId: 2 }, { id: '200' }];
const added = stationsToAdd(existing, [
  { id: 'bronxnysupercharger', superchargeInfoId: 1 },
  { id: '999', superchargeInfoId: 2 }, // same site, new Tesla ID
  { id: '200', superchargeInfoId: 3 },
  { id: '300', superchargeInfoId: 4 },
  { id: '400', superchargeInfoId: null },
  { id: '300', superchargeInfoId: 4 }
]);
assert.deepEqual(added.map(station => station.id), ['300', '400']);

const link = id => `https://www.tesla.com/findus/location/supercharger/${id}`;
assert.deepEqual(teslaUrlFixes(
  [{ id: 'a', superchargeInfoId: 1, url: link('Old') }, { id: 'b', superchargeInfoId: 2, url: link('Same') },
    { id: 'c', superchargeInfoId: 3, url: link('Keep') }, { id: 'd', url: link('Unlinked') }, { id: 'e', superchargeInfoId: 5, url: null }],
  [{ superchargeInfoId: 1, url: link('6684') }, { superchargeInfoId: 2, url: link('same') },
    { superchargeInfoId: 3, url: 'https://supercharge.info/x' }, { superchargeInfoId: 5, url: link('9') }]
), [{ id: 'a', url: link('6684') }, { id: 'e', url: link('9') }]);
console.log('New station selection tests passed.');
