// Run after a GitHub Pages Next export. Offline by default. Set PAGES_URL to
// replay the same reports against deployed assets, or CLOCK_OUT for another export.
// WEATHER_FIXTURE accepts the recorded Dec 24 JSON. CLOCK_SCREENSHOTS saves card PNGs.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import puppeteer from 'puppeteer-core';
import { WEATHER_REPOSITORY_URL, selectWeatherSnapshot } from '../app/weather-snapshot.js';
import { hotel } from '../tests/fixtures/taf-dec30.mjs';
import { observation, dec23, dec24, beforeEnd, afterEnd, modelWeather } from '../tests/fixtures/future-wx-browser.mjs';

const { PAGES_URL, CLOCK_OUT, CLOCK_SCREENSHOTS, WEATHER_FIXTURE, CHROME_PATH, PUPPETEER_EXECUTABLE_PATH } = process.env;
const out = resolve(CLOCK_OUT || 'out');
const repo = process.env.GITHUB_REPOSITORY?.split('/')[1] || 'airfield-operations-clock';
const base = new URL(PAGES_URL ? PAGES_URL.replace(/\/?$/, '/') : `https://clock.test/${repo}/`);
if (!PAGES_URL) assert.ok(existsSync(resolve(out, 'index.html')), `Missing Pages export in ${out}`);
if (CLOCK_SCREENSHOTS) mkdirSync(CLOCK_SCREENSHOTS, { recursive: true });
const executablePath = PUPPETEER_EXECUTABLE_PATH || CHROME_PATH || process.env.CHROME_BIN || [
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(existsSync);
assert.ok(executablePath, 'Set CHROME_PATH to a Chrome, Chromium or Edge executable');

const report = WEATHER_FIXTURE ? JSON.parse(readFileSync(WEATHER_FIXTURE, 'utf8').replace(/^\uFEFF/, '')) : dec24;
assert.equal(report.taf.trim().replace(/\s+/g, ' '), dec24.taf);
assert.match(report.atisText, /INFO Q 1654Z\. 28013G24KT/);
assert.match(report.metar, /KMEM 241654Z 28013G24KT/);
const history=JSON.parse(readFileSync(new URL('../tests/fixtures/future-wx-history.json',import.meta.url),'utf8'));
// Replay the replacement TAF with a fresh MVFR observation and matching gusts.
// All three nested windows must remain readable with three primary tiles.
const dense={...observation('23T11:54','D',180,12,20,true),
  taf:history.find(r=>r.raw.startsWith('TAF KMEM 231139Z')).raw,
  wxAlerts:[],wxPrimaryAlert:null,wxAlertVisible:false,wxAlertText:'NONE'};
const scenarios = [
  { at: '30T11:55', local: '05:55', weather: hotel, check: ({rows,footer})=>{
    assert.match(footer,/TAF 301120Z .*VALID TO 311800Z/);
    assert.deepEqual(rows.map(row=>row.name),['VFR FORECAST']);
    assert.match(rows[0].stamp,/30 DEC 05:55L.*31 DEC 12:00L/);
  } },
  { at: '23T12:09', local: '06:09', weather: dense, check: ({rows})=>{
    assert.equal(rows.length,3);
    assert.match(rows[0].text,/G20.*PROB30.*SHOWERS/);
    assert.match(rows[1].text,/G23.*PROB30.*TSTMS/);
    assert.match(rows[2].text,/G27.*TEMPO.*MVFR/);
  } },
  { at: '24T17:04', local: '11:04', weather: report, check: checkGust },
  { at: '24T23:59', local: '17:59', weather: beforeEnd, check: checkGust },
  { at: '25T00:00', local: '18:00', weather: afterEnd, check: checkQuiet },
  { at: '23T09:04', local: '03:04', weather: dec23, check: checkStorm },
];
const sizes = [[1440, 810], [390, 844], [844, 390], [320, 568], [1366, 768], [1920, 1080]];
const feeds = ['https://btenner1013.github.io/kmem-ops-board/weather.json', WEATHER_REPOSITORY_URL];
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };

function route(request, weather, now, received) {
  const url = new URL(request.url());
  const resource = url.origin + url.pathname;
  const json = data => request.respond({ contentType: 'application/json', body: JSON.stringify(data),
    headers: { 'access-control-allow-origin': '*' } });
  if (feeds.includes(resource)) {
    received.add(resource);
    return json(weather);
  }
  if (url.hostname === 'api.open-meteo.com') return json(modelWeather(now));
  if (url.hostname === 'api.weather.gov') return json({ properties: { periods: [] } });
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return request.abort();
  if (url.searchParams.has('clockcheck')) return request.respond({ headers: { date: new Date(now).toUTCString() } });
  if (PAGES_URL) return request.continue();
  // Serve the export directly in Chromium with its real base path. No listener
  // or network is needed, even for the document and Next chunks.
  const file = resolve(out, decodeURIComponent(url.pathname.slice(base.pathname.length)) || 'index.html');
  assert.ok(file.startsWith(out + sep));
  return request.respond({ contentType: types[extname(file)] || 'application/octet-stream', body: readFileSync(file) });
}

async function readDisplay() {
  await document.fonts.ready;
  const card = document.querySelector('.future-wx-card');
  const rail = card.closest('.info');
  card.scrollIntoView({ block: 'center', inline: 'start', behavior: 'instant' });
  await new Promise(resolve => requestAnimationFrame(resolve));
  const text = (selector, root = document) => root.querySelector(selector)?.innerText.replace(/\s+/g, ' ').trim();
  const box = card.getBoundingClientRect();
  const bounds = rail.getBoundingClientRect();
  const problems = [];
  // The phone rail is horizontally scrollable. A 320px phone needs to
  // pan within the last card, so exercise both ends of the scroll range.
  if (box.left < Math.max(0, bounds.left) - 1 || box.left >= innerWidth || box.width > innerWidth + 1 ||
      box.top < -1 || box.bottom > innerHeight + 1 || !box.width || !box.height)
    problems.push(`card starts outside visible area ${JSON.stringify(box)}`);
  rail.scrollTo({ left: rail.scrollWidth, behavior: 'instant' });
  await new Promise(resolve => requestAnimationFrame(resolve));
  const endBox = card.getBoundingClientRect();
  if (endBox.right > Math.min(innerWidth, bounds.right) + 1 || endBox.top < -1 || endBox.bottom > innerHeight + 1)
    problems.push('right edge unreachable');
  let previousBottom = card.querySelector('.panel-title').getBoundingClientRect().bottom;
  const rows = Array.from(card.querySelectorAll('.future-wx-event'), row => {
    const rect = row.getBoundingClientRect();
    const name = text('.future-wx-event-name', row);
    if (rect.top < previousBottom - 1 || rect.bottom > endBox.bottom + 1 ||
        rect.left < endBox.left - 1 || rect.right > endBox.right + 1 || !row.checkVisibility()) problems.push(name + ' outside card or overlapping');
    previousBottom = rect.bottom;
    for (const element of [row, ...row.querySelectorAll('.future-wx-copy, .future-wx-stamp, .future-wx-detail')]) {
      if (element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1)
        problems.push(`${name} overflow in ${element.className}`);
    }
    return { name, stamp: text('.future-wx-stamp', row).replace(/\s*–\s*/g, '–'),
      wind: text('.future-wx-surface-wind', row), windIcon: !!row.querySelector('.future-wx-wind')?.checkVisibility(),
      quiet: row.dataset.quiet === 'true', text: row.innerText.replace(/\s+/g, ' ').trim() };
  });
  return { local: text('.local time'), category: text('.flight-cat-pill'), footer: text('footer'),
    wind: document.querySelector('.wind-instrument').ariaLabel, gust: text('.wind-gust strong'),
    rows, problems, empty: text('.forecast-empty') };
}

function checkGust({ wind, gust, rows, empty }) {
  assert.match(wind, /280° W, 13 knots, gusting 24 knots.*ATIS/);
  assert.equal(gust, 'G 24');
  assert.deepEqual(rows.map(row => row.name), ['GUSTY WINDS'], empty);
  assert.equal(rows[0].stamp, '09:00L–18:00L');
  assert.equal(rows[0].wind, '260 @ 12 G20 kts');
  assert.ok(rows[0].windIcon && !rows[0].quiet);
  assert.doesNotMatch(rows[0].text, /G24|VFR CONTINUES/);
}

function checkQuiet({ rows }) {
  assert.deepEqual(rows.map(row => row.name), ['VFR CONTINUES']);
  assert.ok(rows[0].quiet && !rows[0].windIcon && !rows[0].wind);
  assert.match(rows[0].stamp, /24 DEC 18:00L.*25 DEC 12:00L/);
  assert.match(rows[0].text, /No significant weather/i);
}

function checkStorm({ rows }) {
  // A probability can share its prevailing row, but must retain its own
  // window and restrictions. A shower is not a substitute for a thunderstorm.
  assert.equal(rows.length, 3);
  assert.equal(rows[0].stamp, '00:00L–08:00L');
  assert.equal(rows[0].wind, '160 @ 14 G23 kts');
  assert.match(rows[0].text, /WIND SHEAR: 180 @ 40 kts.*PROB30 02:00L\s*–05:00L.*SHOWERS.*IFR.*CIG 800 FT.*VIS 4 SM/);
  assert.match(rows[1].text, /PROB30 08:00L\s*–12:00L.*TSTMS WITH LIGHT RAIN.*IFR.*CIG 800 FT.*VIS 5 SM/);
  assert.equal(rows[2].name, 'VFR RETURNS + GUSTY WINDS');
  assert.equal(rows[2].stamp, '12:00L');
  assert.equal(rows[2].wind, '230 @ 17 G26 kts');
}

async function replay(browser, { at, local, weather, check }, [width, height]) {
  const now = Date.parse(`2026-12-${at}:00Z`);
  const label = `${at}Z ${width}x${height}`;
  assert.ok(selectWeatherSnapshot(null, weather, now), 'Invalid snapshot for ' + label);
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const errors = [], received = new Set();
  try {
    await page.setViewport({ width, height, isMobile: width < 900 });
    await page.emulateTimezone('America/Chicago');
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await page.evaluateOnNewDocument(time => {
      // Use the production display path, including observation freshness checks.
      const RealDate = Date;
      window.Date = class extends RealDate {
        constructor(...args) { super(...(args.length ? args : [time])); }
        static now() { return time; }
      };
      Object.defineProperty(navigator, 'serviceWorker', { value: undefined });
    }, now);
    await page.setRequestInterception(true);
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', async request => {
      try { await route(request, weather, now, received); }
      catch (error) { errors.push(error.message); if (!request.isInterceptResolutionHandled()) await request.abort(); }
    });
    const response = await page.goto(base.href, { waitUntil: 'domcontentloaded' });
    assert.equal(response.status(), 200);
    const stamp = weather.taf.match(/\d{6}Z/)[0];
    await page.waitForFunction(issue => document.querySelector('footer')?.innerText.includes('TAF ' + issue)
      && document.querySelector('.future-wx-event, .forecast-empty'), { timeout: 15000 }, stamp);
    const display = await page.evaluate(readDisplay);
    if (CLOCK_SCREENSHOTS) {
      const path = resolve(CLOCK_SCREENSHOTS, `clock-${at.replace(':', '')}Z-${width}.png`);
      const card = await page.$('.future-wx-card');
      if (width === 320) {
        // Show both ends of the pannable rail at the narrowest width.
        await page.screenshot({ path: path.replace(/\.png$/, '-right.png'), captureBeyondViewport: false });
        await card.evaluate(element => element.scrollIntoView({ block: 'center', inline: 'start', behavior: 'instant' }));
        await page.screenshot({ path, captureBeyondViewport: false });
      } else await card.screenshot({ path });
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(received, new Set(feeds));
    assert.equal(display.local, local + ':00');
    assert.equal(display.category, weather === dec23 || weather === dense ? 'MVFR' : 'VFR');
    if (weather === hotel) assert.match(display.footer, /METAR 301054Z .*STALE/);
    else assert.match(display.footer, /METAR \d{6}Z .*CURRENT.*VALID TO.*FEED OK/);
    assert.ok(display.footer.includes('METAR ' + weather.metar.match(/\d{6}Z/)[0]));
    for (const row of display.rows) {
      assert.match(row.text, /40°F/);
      assert.doesNotMatch(row.text, /\uFFFD/);
    }
    check(display);
    assert.deepEqual(display.problems, []);
    console.log('PASS', label, display.rows.map(row => row.stamp + ' ' + row.name).join(' | '));
  } catch (error) {
    console.error('FAIL', label, error.message, ...errors);
    process.exitCode = 1;
  } finally {
    await context.close();
  }
}

const args = PAGES_URL ? [] : ['--host-resolver-rules=MAP * ~NOTFOUND'];
if (!PAGES_URL && process.platform === 'linux' && process.env.GITHUB_ACTIONS === 'true') args.push('--no-sandbox');
const browser = await puppeteer.launch({ executablePath, headless: true, args });
try {
  for (const scenario of scenarios) {
    for (const size of sizes) await replay(browser, scenario, size);
  }
} finally {
  await browser.close();
}
