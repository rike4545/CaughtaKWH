import assert from 'node:assert/strict';
import { stationsToAdd } from './newStations.mjs';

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
console.log('New station selection tests passed.');
