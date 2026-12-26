// Run from the project folder: node --test
// Loads the calculation block straight from the shipped HTML, so the tests cover the real app code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../vent-calculator.html', import.meta.url), 'utf8');
const src = html.match(/<script id="calc">([\s\S]*?)<\/script>/)[1];
const C = new Function(src + '; return Calc;')();

const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);
const air = C.air(20);
const q = C.toM3s(2500, 'm3/h');
const opts = (o = {}) => ({ q, air, target: 4.5, tol: 0.5, fricMax: 1, d: C.ROUND, w: C.SIDES, h: C.SIDES, maxH: null, maxAR: 4, ...o });

test('air density and unit conversion', () => {
  near(air.rho, 1.2041, 0.0001);
  near(air.mu, 1.813e-5, 0.01e-5);
  near(C.fromM3s(q, 'l/s'), 694.44, 0.01);
  near(C.fromM3s(C.toM3s(100, 'l/s'), 'm3/h'), 360, 1e-9);
});

test('reference values at 2500 m3/h', () => {
  const r = C.round(q, 450, air);
  near(r.v, 4.366, 0.001); near(r.R, 0.464, 0.001); near(r.pv, 11.48, 0.01);
  for (const [w, h, v, R, De] of [[400, 400, 4.340, 0.530, 437.3], [450, 350, 4.409, 0.556, 433.0], [500, 300, 4.630, 0.646, 420.0]]) {
    const x = C.rect(q, w, h, air);
    near(x.v, v, 0.001); near(x.R, R, 0.001); near(x.de, De, 0.1);
  }
  assert.equal(C.rect(q, 400, 400, air).dh, 400);
  near(C.rect(q, 500, 300, air).ar, 1.667, 0.001);
});

test('laminar flow uses 64/Re', () => near(C.frictionFactor(1000, 0.1), 0.064, 1e-12));

test('round elbows match SMACNA A-7', () => {
  const d = { shape: 'round', Re: 3e5, pv: 10 };
  const c = (type, angle, ratio) => C.elbow(d, { type, angle, ratio, qty: 1 }).C;
  near(c('smooth', 90, 1), 0.22, 1e-9);
  near(c('smooth', 45, 1), 0.22 * 0.6, 1e-9);
  near(c('smooth', 90, 1.25), 0.185, 1e-9);
  near(c('seg3', 90, 1.5), 0.34, 1e-9);
  near(c('miter', 90), 1.2, 1e-9);
  near(C.elbow({ ...d, Re: 1e4 }, { type: 'miter', angle: 90, qty: 1 }).C, 1.68, 1e-9);
  assert.notEqual(C.elbow(d, { type: 'seg5', angle: 90, ratio: 0.5, qty: 1 }).note, '');
});

test('rectangular elbows match SMACNA A-7', () => {
  const d = { shape: 'rect', w: 400, h: 200, v: 5, Re: 3e5, pv: 10 };
  const c = (e, x = d) => C.elbow(x, { angle: 90, ratio: 1, plane: 'W', qty: 1, ...e }).C;
  near(c({ type: 'smooth' }), 0.25, 1e-9);              // H/W = 0.5
  near(c({ type: 'smooth', plane: 'H' }), 0.18, 1e-9);  // H/W = 2
  near(c({ type: 'smooth' }, { ...d, Re: 1e5 }), 0.25 * 1.3, 1e-9);
  near(c({ type: 'miter' }), 1.3, 1e-9);
  near(c({ type: 'miter' }, { ...d, Re: 1e4 }), 1.3, 1e-9); // no Reynolds correction in this table
  near(c({ type: 'vanes' }), 0.24, 1e-9);
});

test('total loss = friction + all elbows', () => {
  const r = C.round(q, 450, air);
  const l = C.losses(r, 10, [{ type: 'smooth', angle: 90, ratio: 1, qty: 3 }]);
  near(l.total, r.R * 10 + 3 * 0.22 * r.pv, 1e-9);
});

test('auto-size picks the expected ducts', () => {
  assert.equal(C.sizeRound(opts()).list[0].d, 450);
  const r = C.sizeRect(opts()).list[0];
  assert.deepEqual([r.w, r.h], [400, 400]);
});

test('only selected sizes are used', () => {
  const r = C.sizeRound(opts({ d: [200, 250, 315], fricMax: null }));
  assert.equal(r.list[0].d, 315); assert.equal(r.list.length, 3); assert.equal(r.reason, 'nosize');
  const x = C.sizeRect(opts({ w: [600, 800], h: [200, 250] }));
  assert.ok(x.list.every(c => [600, 800].includes(c.w) && [200, 250].includes(c.h)));
  assert.equal(C.sizeRound(opts({ d: [] })).reason, 'empty');
  assert.equal(C.sizeRect(opts({ h: [] })).reason, 'empty');
});

test('max height and aspect ratio are never exceeded', () => {
  for (const flow of [100, 800, 2500, 12000, 60000]) for (const maxH of [100, 220, 400]) {
    const { list, reason } = C.sizeRect(opts({ q: C.toM3s(flow, 'm3/h'), maxH }));
    assert.ok(list.length || reason === 'geometry');
    assert.ok(list.every(c => c.h <= maxH && c.ar <= 4 + 1e-6));
  }
  assert.equal(C.sizeRect(opts({ maxH: 50 })).reason, 'geometry');
});

test('friction limit', () => {
  const small = { q: C.toM3s(150, 'm3/h') };
  const free = C.sizeRound(opts({ ...small, fricMax: null })).list[0];
  const lim = C.sizeRound(opts(small));
  assert.ok(free.R > 1); assert.ok(lim.list[0].R <= 1); assert.equal(lim.reason, 'friction');
  assert.equal(C.sizeRound(opts({ d: [100], ...small })).reason, 'nofriction');
});

test('status and colour key', () => {
  const s = (v, R = 0.5) => C.status({ v, R }, opts());
  assert.deepEqual([s(4.4).key, s(4.4).text], ['ok', 'On target']);
  assert.equal(s(5).key, 'ok'); assert.equal(s(4).key, 'ok');   // edges of the tolerance
  assert.deepEqual([s(5.1).key, s(5.1).text], ['over', 'Above target']);
  assert.deepEqual([s(3.9).key, s(3.9).text], ['under', 'Below target']);
  assert.ok(s(2).level > s(3.5).level); assert.equal(s(20).level, 1);
  assert.deepEqual([s(4.4, 1.2).key, s(4.4, 1.2).text], ['warn', 'Friction limit exceeded']);
  assert.equal(s(9, 1.2).key, 'over');
});
