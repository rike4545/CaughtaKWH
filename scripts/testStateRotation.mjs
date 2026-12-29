import assert from 'node:assert/strict';
import { rotatedStateWindow, rotationRunIndex } from './stateRotation.mjs';

const states = Array.from({ length: 52 }, (_, i) => String(i + 1).padStart(2, '0'));
const run = (day, hour) => new Date(Date.UTC(2026, 0, day, hour, 37));
const windows = [0, 6, 12, 18].map(hour => rotatedStateWindow(states, run(1, hour), { rotationCount: 8 }));
assert.deepEqual(windows.map(window => window[0]), ['01', '09', '17', '25']);
assert.equal(new Set(windows.flat()).size, 32, 'four six-hour runs should cover 32 distinct states');
assert.deepEqual(rotatedStateWindow(states, run(2, 0), { rotationCount: 8 }), Array.from({ length: 8 }, (_, i) => String(i + 33).padStart(2, '0')));
assert.equal(rotationRunIndex(run(1, 18)), rotationRunIndex(run(2, 0)) - 1);
assert.deepEqual(rotatedStateWindow(['NY', 'NJ', 'CT'], run(1, 0), { rotationCount: 8 }), ['CT', 'NJ', 'NY']);
assert.deepEqual(rotatedStateWindow([], run(1, 0)), []);
console.log('State rotation tests passed.');
