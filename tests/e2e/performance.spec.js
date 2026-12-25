// @ts-nocheck
// TEMPORARY: profile of the stalls on the CI machines
import { execSync } from 'node:child_process';
import { test } from '@playwright/test';
import { open, prepare, waitForGame } from './harness.js';
const DRIVE = 'line=17&route=0&dep=10:00&day=20261201&date=20261201&weather=dry&auto&s=3000&ff=20';
test('profile', async ({ page }) => {
  await prepare(page);
  await page.addInitScript(() => {
    const now = performance.now.bind(performance);
    const spent = {};
    window.spent = spent;
    const wrap = (o, k, label) => {
      const f = o[k];
      o[k] = function (...a) {
        const s = window.realNow();
        try { return f.apply(this, a); } finally {
          const e = (spent[label] ??= [0, 0, 0]);
          const d = window.realNow() - s;
          e[0]++; e[1] += d; e[2] = Math.max(e[2], d);
        }
      };
    };
    window.realNow = () => performance.timeOrigin * 0 + window.stamp();
    const c = new (window.PerformanceObserver ? Object : Object)();
    window.stamp = window.__now ?? now;
    const P = WebGL2RenderingContext.prototype;
    for (const k of Object.getOwnPropertyNames(P)) {
      const d = Object.getOwnPropertyDescriptor(P, k);
      if (typeof d.value === 'function') wrap(P, k, 'gl.' + k);
    }
    void c;
  });
  await open(page, `hd2d.html?${DRIVE}`);
  await waitForGame(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 5000 });
  await cdp.send('Profiler.start');
  const threads = setInterval(() => {
    const out = execSync("top -H -b -n2 -d1 -w 200 | tail -n +8 | grep -A7 PID | tail -7 | awk '{print $9, $12, $13}'").toString().trim().replaceAll('\n', ' | ');
    console.log('THREADS', out);
  }, 6000);
  const end = Date.now() + 200_000;
  for (let i = 0; i < 70 && Date.now() < end; i++) {
    const wall = Date.now();
    const r = await page.evaluate(() => {
      for (const k in window.spent) delete window.spent[k];
      const [f] = window.drawFrames(1, 1000 / 30);
      const top = Object.entries(window.spent).sort((a, b) => b[1][1] - a[1][1]).slice(0, 5)
        .map(([k, v]) => `${k} n${v[0]} ${Math.round(v[1])}ms max${Math.round(v[2])}`);
      return { ms: Math.round(f.milliseconds), top, mem: Math.round(performance.memory?.usedJSHeapSize / 1e6), programs: 0 };
    });
    console.log('FRAME', i, 'wall', Date.now() - wall, r.ms, r.ms > 1500 || i % 20 === 0 ? r.top.join('; ') : '', r.mem);
  }
  clearInterval(threads);
  const { profile } = await cdp.send('Profiler.stop');
  const self = {};
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  profile.samples.forEach((id, k) => {
    const { functionName, url, lineNumber } = byId.get(id).callFrame;
    const key = `${functionName} ${url.split('/').pop()}:${lineNumber}`;
    self[key] = (self[key] ?? 0) + profile.timeDeltas[k] / 1000;
  });
  for (const [k, v] of Object.entries(self).sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log('SELF', Math.round(v), k);
});
