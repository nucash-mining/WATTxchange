import test from 'node:test';
import assert from 'node:assert/strict';
import { agreedPrice, crossPrice, floor8, planFill, toDecimal, type FillOrder } from '../src/services/fillPlanner.ts';

const o = (uuid: string, payCoin: string, price: number, max: number, min = 0.0001): FillOrder => ({ uuid, payCoin, price, min, max });
const usd = { LTC: 40, BTC: 50000, DOGE: 0.05 };

test('fills the cheapest dollar cost first, across different coins', () => {
  const p = planFill([o('ltc', 'LTC', 0.03, 10), o('btc', 'BTC', 0.00002, 10), o('doge', 'DOGE', 22, 10)], 25, { LTC: 9, BTC: 9, DOGE: 9999 }, usd);
  assert.deepEqual(p.legs.map((l) => [l.order.uuid, l.amount]), [['btc', 10], ['doge', 10], ['ltc', 5]]);
  assert.equal(p.filled, 25);
  assert.ok(Math.abs(p.usd - (10 * 1 + 10 * 1.1 + 5 * 1.2)) < 1e-9);
});

test('fills part of one order', () => {
  const p = planFill([o('a', 'LTC', 1, 100)], 0.3, { LTC: 5 }, usd);
  assert.equal(p.legs[0].amount, 0.3);
});

test('never spends more of a coin than is available, across several orders', () => {
  const p = planFill([o('a', 'LTC', 1, 3), o('b', 'LTC', 1.1, 3)], 6, { LTC: 4 }, usd);
  assert.ok(p.spend.LTC <= 4);
  assert.equal(p.legs[0].amount, 3);
  assert.equal(p.legs[1].amount, floor8(1 / 1.1));
});

test('respects order minimums, the price limit and unknown values', () => {
  const p = planFill([o('min', 'LTC', 1, 10, 5), o('dear', 'BTC', 1, 10), o('unknown', 'XYZ', 1, 10), o('empty', 'DOGE', 1, 10)], 2, { LTC: 100, BTC: 100, XYZ: 100 }, usd, 100);
  assert.equal(p.legs.length, 0);
  const why = Object.fromEntries(p.skipped.map((s) => [s.order.uuid, s.reason]));
  assert.match(why.min, /minimum is more than you still need/);
  assert.match(why.dear, /price limit/);
  assert.match(why.unknown, /no dollar value/);
  assert.match(why.empty, /no DOGE/);
});

test('random plans never overspend, overfill or break an order limit', () => {
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 5000; i++) {
    const coins = ['LTC', 'BTC', 'DOGE'];
    const orders = Array.from({ length: 8 }, (_, k) => { const max = r() * 10; return o(String(k), coins[Math.floor(r() * 3)], r() * 5 + 1e-6, max, max * r() * 0.5); });
    const have = { LTC: r() * 10, BTC: r() * 10, DOGE: r() * 10 }; const want = r() * 20;
    const p = planFill(orders, want, have, usd);
    assert.ok(p.filled <= want + 1e-7);
    for (const c of coins) assert.ok((p.spend[c] ?? 0) <= have[c as 'LTC'] + 1e-9);
    for (const l of p.legs) assert.ok(l.amount >= l.order.min && l.amount <= l.order.max);
  }
});

test('numbers are sent as plain decimals', () => {
  assert.equal(toDecimal(1e-7), '0.0000001');
  assert.equal(toDecimal(100), '100');
  assert.equal(toDecimal(0.29), '0.29');
  assert.equal(floor8(0.29), 0.29);
  assert.equal(floor8(0.123456789), 0.12345678);
});

test('prices need two sources that agree', () => {
  assert.equal(agreedPrice(100, 102), 101);
  assert.equal(agreedPrice(100, 110), null);
  assert.equal(agreedPrice(100, undefined), null);
  assert.equal(agreedPrice(0, 0), null);
  assert.equal(crossPrice(2, 40), 0.05);
});
