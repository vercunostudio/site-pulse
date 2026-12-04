import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const playwrightPath = process.env.PLAYWRIGHT_CORE_PATH;
const { chromium } = await import(playwrightPath ? pathToFileURL(playwrightPath).href : 'playwright-core');

const base = new URL(process.env.WP08_BASE_URL || 'http://127.0.0.1:16808');
const output = process.env.WP08_OUTPUT_DIR;
const fixtureDirectory = process.env.WP08_FIXTURE_DIR;
const bridgePath = process.env.WP08_HTTP_BRIDGE;
const buildDirectory = process.env.WP08_BUILD_DIR;
const profile = process.argv.includes('--profile');
const headless = process.env.WP08_HEADLESS === '1';
const sharePath = '/r/Zx5qR9tLpW2vBn8kMj3fAw';
if (base.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname)
  || base.href !== base.origin + '/' || !output || (!profile && !fixtureDirectory)) {
  throw new Error('Use an explicit loopback origin and supply WP08_OUTPUT_DIR and WP08_FIXTURE_DIR.');
}

function monitor() {
  window.wp08 = { measuring: false, frames: [], draws: [], violations: [] };
  addEventListener('securitypolicyviolation', (event) => window.wp08.violations.push(event.violatedDirective));
  const nativeFrame = requestAnimationFrame.bind(window);
  const nativeClear = CanvasRenderingContext2D.prototype.clearRect;
  let drawMask = 0;
  CanvasRenderingContext2D.prototype.clearRect = function (...args) {
    if (this.canvas.hasAttribute('data-ecg-ready')) drawMask |= 1;
    if (this.canvas.hasAttribute('data-ascii-ready')) drawMask |= 2;
    return nativeClear.apply(this, args);
  };
  function baseline(time) {
    if (window.wp08.measuring) window.wp08.frames.push(time);
    nativeFrame(baseline);
  }
  nativeFrame(baseline);
  window.requestAnimationFrame = (callback) => nativeFrame((time) => {
    if (!window.wp08.measuring) return callback(time);
    drawMask = 0;
    const start = performance.now();
    callback(time);
    if (drawMask) window.wp08.draws.push([time, drawMask, performance.now() - start]);
  });
}

function percentile95(values) {
  if (!values.length) return null;
  return +values.sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1].toFixed(2);
}

function intervals(values) {
  return values.slice(1).map((time, index) => time - values[index]);
}

async function captureProfile(context, page) {
  const cdp = await context.newCDPSession(page);
  const samples = [];
  for (const [width, height, rate] of [[1440, 900, 1], [390, 844, 4]]) {
    await page.setViewportSize({ width, height });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    for (const mode of ['idle', 'ecg', 'combined-ascii', 'combined-dither']) {
      await page.goto(base.href);
      await page.locator('canvas[data-ascii-ready]').scrollIntoViewIfNeeded();
      if (mode === 'idle') await page.getByRole('button', { name: 'Pause animation' }).click();
      if (mode === 'ecg') {
        await page.locator('canvas[data-ascii-ready]').evaluate((canvas) => { canvas.style.display = 'none'; });
      }
      if (mode === 'combined-dither') await page.getByRole('radio', { name: 'Dither', exact: true }).check();
      await page.waitForTimeout(3000);
      await page.evaluate(() => { window.wp08.measuring = true; });
      await page.waitForTimeout(10000);
      const { frames, draws, violations } = await page.evaluate(() => {
        window.wp08.measuring = false;
        return window.wp08;
      });
      assert.deepEqual(violations, []);
      const grouped = new Map();
      for (const [time, mask, cost] of draws) {
        const frame = grouped.get(time) || { mask: 0, cost: 0 };
        frame.mask |= mask;
        frame.cost += cost;
        grouped.set(time, frame);
      }
      const ecg = [...grouped].filter(([, frame]) => frame.mask & 1).map(([time]) => time);
      const ascii = [...grouped].filter(([, frame]) => frame.mask & 2);
      const combined = [...grouped.values()].filter((frame) => frame.mask === 3);
      if (mode === 'idle') assert.equal(grouped.size, 0);
      if (mode === 'ecg') assert.ok(ecg.length && !ascii.length);
      if (mode.startsWith('combined')) assert.ok(combined.length);
      const sample = {
        width, height, cpuThrottle: rate, mode,
        rafP95Ms: percentile95(intervals(frames)), ecgIntervalP95Ms: percentile95(intervals(ecg)),
        drawCallbackP95Ms: percentile95([...grouped.values()].map(({ cost }) => cost)),
        combinedP95Ms: percentile95(combined.map(({ cost }) => cost)),
        ecgFrames: ecg.length, asciiFrames: ascii.length, combinedFrames: combined.length,
      };
      samples.push(sample);
      console.log(JSON.stringify(sample));
    }
  }
  return samples;
}

async function browserRegression(context, page, request, intercept) {
  const twoNonces = new Set();
  for (const [width, height] of [[1440, 900], [834, 1112], [390, 844], [320, 640]]) {
    await page.setViewportSize({ width, height });
    const result = await page.goto(base.href);
    const csp = (await result.allHeaders())['content-security-policy'];
    const nonce = /script-src 'nonce-([^']+)' 'strict-dynamic'/.exec(csp)?.[1];
    assert.ok(nonce);
    assert.ok(!twoNonces.has(nonce));
    twoNonces.add(nonce);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    await page.evaluate(await readFile(new URL(import.meta.resolve('axe-core/axe.min.js')), 'utf8'));
    const violations = await page.evaluate(async () => (await window.axe.run({
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    })).violations.map((violation) => violation.id));
    assert.deepEqual(violations, []);
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Skip to content');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'main');
  }

  const fallback = await request('/wp08-missing');
  assert.equal(fallback.status, 404);
  assert.match(fallback.headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.equal(fallback.headers['x-content-type-options'], 'nosniff');
  for (const [target, status] of [[sharePath + '/', 308], ['/r/bad', 404], [sharePath, 503]]) {
    const report = await request(target);
    assert.equal(report.status, status);
    assert.equal(report.headers['cache-control'], 'private, no-store');
    assert.equal(report.headers['referrer-policy'], 'no-referrer');
    assert.equal(report.headers['x-robots-tag'], 'noindex, nofollow');
    assert.match(report.headers['content-security-policy'], /default-src 'none'/);
    if (status === 308) assert.equal(new URL(report.headers.location, base).pathname, sharePath);
  }
  await page.goto(base.href);
  assert.equal(await page.getByText(/upcoming integration/i).count(), 0);
  const input = page.getByLabel('Website URL');
  const submit = () => page.getByRole('button', { name: 'Run audit', exact: true }).click();
  await input.fill('fixture-site.dev/public-fixture');
  const genuine = page.waitForResponse((response) => response.url().endsWith('/api/audits'));
  await submit();
  const disabled = await genuine;
  assert.equal(disabled.status(), 503);
  assert.equal((await disabled.json()).error.code, 'AUDITS_DISABLED');
  await page.getByRole('button', { name: 'Run another audit' }).click();

  await page.clock.install();
  const failedRequests = [];
  page.on('requestfailed', (req) => {
    if (req.url().endsWith('/api/audits')) failedRequests.push(req.failure()?.errorText);
  });
  intercept.mode = 'pause';
  await submit();
  await page.getByRole('button', { name: 'Measuring…' }).evaluate((button) => button.click());
  assert.equal(intercept.attempts, 1, 'running form must ignore a second submission');
  await page.clock.fastForward(125_001);
  const timeout = page.locator('#audit-error [role="alert"]');
  await timeout.waitFor();
  assert.match(await timeout.innerText(), /SitePulse stopped waiting for the audit result/);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'audit-error');
  assert.equal(intercept.attempts, 1, 'timeout must not issue a retry');
  await page.screenshot({ path: path.join(output, 'client-timeout.png') });

  await page.getByRole('button', { name: 'Run another audit' }).click();
  assert.equal(await input.evaluate((node) => node === document.activeElement), true);
  const held = intercept.held;
  intercept.mode = 'partial';
  await submit();
  const partialStatus = page.locator('#audit-result').getByRole('status').filter({ hasText: /^Partial audit/ });
  await partialStatus.waitFor();
  assert.equal(intercept.attempts, 2);
  await intercept.fulfill(held, 'complete-miss').catch(() => {});
  assert.equal(await partialStatus.count(), 1);
  assert.ok(failedRequests.includes('net::ERR_ABORTED'));
  assert.deepEqual(await page.evaluate(() => window.wp08.violations), []);

  await page.goto(new URL('/demo', base).href);
  await page.evaluate(() => { window.wp08.sameDocument = true; });
  await page.getByRole('link', { name: 'Run your own audit' }).click();
  await page.waitForURL('**/#top');
  assert.equal(await page.evaluate(() => window.wp08.sameDocument), true);
  intercept.mode = 'pause';
  await input.fill('fixture-site.dev/public-fixture');
  await submit();
  const cancelled = page.waitForEvent('requestfailed', { predicate: (req) => req.url().endsWith('/api/audits') });
  await page.goBack();
  await page.waitForURL('**/demo');
  assert.match((await cancelled).failure()?.errorText ?? '', /ERR_ABORTED/);
  assert.equal(await page.evaluate(() => window.wp08.sameDocument), true);
  assert.equal(await page.locator('#audit-result').count(), 0);
  assert.deepEqual(await page.evaluate(() => window.wp08.violations), []);
  console.log('PASS responsive axe and keyboard, nonce isolation, report headers, disabled audit, timeout, manual retry, stale response and navigation cancellation');
}

async function main() {
  await mkdir(output, { recursive: true });
  const bridge = bridgePath
    ? await (await import(pathToFileURL(bridgePath).href)).createBridge(buildDirectory)
    : null;
  const browser = await chromium.launch(headless
    ? {
      executablePath: process.env.WP08_CHROMIUM_PATH,
      args: bridge ? ['--single-process', '--disable-gpu'] : [],
    }
    : { channel: 'chrome', headless: false });
  try {
    console.log(JSON.stringify({ chromium: browser.version(), headless, profile, bridge: !!bridge }));
    const context = await browser.newContext({ serviceWorkers: 'block', reducedMotion: profile ? 'no-preference' : 'reduce' });
    const intercept = {
      mode: null,
      attempts: 0,
      held: null,
      async fulfill(route, name) {
        const fixture = JSON.parse(await readFile(path.join(fixtureDirectory, name + '.json'), 'utf8'));
        return route.fulfill({ status: fixture.status, contentType: 'application/json', body: JSON.stringify(fixture.body) });
      },
    };
    await context.addInitScript(monitor);
    await context.route('**/*', async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin !== base.origin) return route.abort();
      if (url.pathname === '/api/audits' && intercept.mode) {
        intercept.attempts++;
        if (intercept.mode === 'pause') {
          intercept.held = route;
          return;
        }
        return intercept.fulfill(route, intercept.mode);
      }
      if (bridge) return route.fulfill(await bridge(url, req.method(), await req.allHeaders(), req.postDataBuffer()));
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    async function request(target) {
      const url = new URL(target, base);
      if (bridge) return bridge(url);
      const response = await context.request.get(url.href, { maxRedirects: 0 });
      return { status: response.status(), headers: response.headers() };
    }
    if (profile) await captureProfile(context, page);
    else await browserRegression(context, page, request, intercept);
    assert.deepEqual(pageErrors, []);
  } finally {
    await browser.close();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
