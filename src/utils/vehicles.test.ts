import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VEHICLES,
  countBySize,
  filterVehicles,
  formatDownloadName,
  resolveComparePair,
  stepVehicleIndex,
  toPersianDigits,
} from './vehicles';

test('garage roster contains 16 unique fully rendered drift-ready cars', () => {
  assert.equal(VEHICLES.length, 16);
  const ids = new Set(VEHICLES.map((v) => v.id));
  assert.equal(ids.size, 16);
  assert.ok(
    VEHICLES.every(
      (v) => v.src.startsWith('/src/assets/images/drift_') && v.src.endsWith('.jpg')
    )
  );
});

test('countBySize accurately counts small, medium, and heavy classes', () => {
  const counts = countBySize(VEHICLES);
  assert.equal(counts.all, 16);
  assert.equal(counts.small, 5);
  assert.equal(counts.medium, 6);
  assert.equal(counts.heavy, 5);
});

test('filterVehicles returns exact subsets by vehicle size', () => {
  assert.equal(filterVehicles(VEHICLES, 'all').length, 16);
  assert.equal(filterVehicles(VEHICLES, 'small').length, 5);
  assert.equal(filterVehicles(VEHICLES, 'medium').length, 6);
  assert.equal(filterVehicles(VEHICLES, 'heavy').length, 5);
  assert.ok(filterVehicles(VEHICLES, 'small').every((v) => v.vehicleSize === 'small'));
});

test('stepVehicleIndex wraps forward and backward safely across 16 items', () => {
  assert.equal(stepVehicleIndex(0, -1, 16), 15);
  assert.equal(stepVehicleIndex(15, 1, 16), 0);
  assert.equal(stepVehicleIndex(4, 1, 16), 5);
  assert.equal(stepVehicleIndex(0, 1, 0), -1);
});

test('resolveComparePair falls back gracefully when an id is unknown', () => {
  const pair = resolveComparePair(VEHICLES, 'missing', 'short-school-bus');
  assert.ok(pair !== null);
  assert.equal(pair[0].id, VEHICLES[0].id);
  assert.equal(pair[1].id, 'short-school-bus');
});

test('formatDownloadName and toPersianDigits work cleanly', () => {
  assert.equal(
    formatDownloadName({ ...VEHICLES[0], filename: 'Mini Hatch!.JPG' }),
    'mini-hatch-.jpg'
  );
  assert.equal(toPersianDigits(16), '۱۶');
});
