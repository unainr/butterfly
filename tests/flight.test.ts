import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

function loadFlightHelpers(innerWidth: number) {
  const html = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  const startMarker = '// 5f. Scroll-driven flight path';
  const endMarker = '// Mouse tracking in NDC';
  const startIdx = html.indexOf(startMarker);
  const endIdx = html.indexOf(endMarker);
  assert.ok(startIdx !== -1 && endIdx !== -1, 'Expected flight path section markers in index.html');

  const snippet = html.slice(startIdx, endIdx);
  const sandbox: Record<string, unknown> = {
    window: { innerWidth },
    Math,
    Number,
  };
  vm.createContext(sandbox);
  vm.runInContext(`${snippet}\nthis.exported = { DESKTOP_KEYS, MOBILE_KEYS, ease, lerpAngle, targetAt };`, sandbox);
  return sandbox.exported as {
    DESKTOP_KEYS: Array<{ x: number; y: number; s: number; yaw: number; pitch: number; roll: number }>;
    MOBILE_KEYS: Array<{ x: number; y: number; s: number; yaw: number; pitch: number; roll: number }>;
    ease: (t: number) => number;
    lerpAngle: (a: number, b: number, t: number) => number;
    targetAt: (p: number) => { x: number; y: number; s: number; yaw: number; pitch: number; roll: number; moving: number };
  };
}

test('ease is monotonic and hits endpoints cleanly', () => {
  const { ease } = loadFlightHelpers(1440);
  assert.equal(ease(0), 0);
  assert.equal(ease(0.5), 0.5);
  assert.equal(ease(1), 1);
  assert.ok(ease(0.25) < ease(0.5));
  assert.ok(ease(0.5) < ease(0.75));
});

test('lerpAngle takes shortest angular path across 0/360 boundary', () => {
  const { lerpAngle } = loadFlightHelpers(1440);
  assert.equal(lerpAngle(350, 10, 0.5), 360);
  assert.equal(lerpAngle(10, 350, 0.5), 0);
  assert.equal(lerpAngle(150, 125, 1), 125);
});

test('targetAt holds still at section rests and dives mid-transition on desktop', () => {
  const { targetAt, DESKTOP_KEYS } = loadFlightHelpers(1440);
  const hero = targetAt(0);
  assert.equal(hero.x, DESKTOP_KEYS[0].x);
  assert.equal(hero.y, DESKTOP_KEYS[0].y);
  assert.equal(hero.yaw, DESKTOP_KEYS[0].yaw);
  assert.equal(hero.moving, 0);

  // Hold zone within 0.12 of section start
  const held = targetAt(0.1);
  assert.equal(held.x, DESKTOP_KEYS[0].x);
  assert.equal(held.moving, 0);

  // Midpoint transition between hero and s1 (p = 0.5)
  const mid = targetAt(0.5);
  assert.ok(mid.moving > 0.99);
  assert.ok(mid.y < Math.min(DESKTOP_KEYS[0].y, DESKTOP_KEYS[1].y), 'Expected downward dive mid-transition');

  // Non-finite or out-of-range p clamps safely
  assert.deepEqual(targetAt(Number.NaN), targetAt(0));
  const foot = targetAt(99);
  assert.ok(Math.abs(foot.x - DESKTOP_KEYS[4].x) < 1e-12);
  assert.ok(Math.abs(foot.yaw - DESKTOP_KEYS[4].yaw) < 1e-12);
});

test('targetAt switches to MOBILE_KEYS below 760px', () => {
  const { targetAt, MOBILE_KEYS } = loadFlightHelpers(390);
  const hero = targetAt(0);
  assert.equal(hero.x, MOBILE_KEYS[0].x);
  assert.equal(hero.s, MOBILE_KEYS[0].s);
  const s3 = targetAt(3);
  assert.equal(s3.x, MOBILE_KEYS[3].x);
  assert.equal(s3.y, MOBILE_KEYS[3].y);
});
