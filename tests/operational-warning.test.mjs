import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import * as alerts from "../app/alertPresentation.ts";
const require = createRequire(import.meta.url);
const css = readFileSync(new URL("../app/operational-warnings.css", import.meta.url), "utf8");
const cohesion = readFileSync(new URL("../app/board-cohesion.css", import.meta.url), "utf8");
const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
const componentSource = name => readFileSync(new URL(`../app/${name}.tsx`, import.meta.url), "utf8");
const source = componentSource("OperationalWarning");
function loadComponent(source, imports = {}) {
  const mod = { exports: {} };
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function("require", "module", "exports", compiled)(id => imports[id] ?? require(id), mod, mod.exports);
  return mod.exports;
}
const icons = loadComponent(componentSource("WeatherIcon"));
const Warning = loadComponent(source, { "./alertPresentation": alerts, "./WeatherIcon": icons }).default;
const render = (props = {}) => renderToStaticMarkup(React.createElement(Warning, { kind: "weather", text: "-RA PSBL 12-13Z", tone: "blue", pulse: false, flash: false, ...props }));
const visibleText = html => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

test("wind alerts and squalls use the cyan wind symbol while smoke retains its original icon", () => {
  for (const text of ["SQ", "SQUALLS", "LLWS", "WS", "💨 SQ", "🌬️ LLWS", "GUSTY WINDS", "WIND GUSTS 28 KT", "GUSTS 32 KT", "PSBL HIGH WINDS", "STRONG WINDS", "WIND SHEAR", "PSBL LWR LVL WINDSHEAR"]) {
    const html = render({ segments: [alerts.resolveWxAlertDisplay({ text })] });
    assert.match(html, /stroke="#72DDFF"/);
    assert.doesNotMatch(html, /💨|🌬/);
  }
  const smoke = render({ segments: [alerts.resolveWxAlertDisplay({ text: "FU" })] });
  assert.match(smoke, /💨/);
  assert.doesNotMatch(smoke, /#72DDFF/);
});

test("Future WX wind rows and SQ pictograms use the same three strokes", () => {
  const Card = loadComponent(componentSource("FutureWxCard"), { "./WeatherIcon": icons }).default;
  const row = { id: "wind", stamp: "10–11", label: "GUSTS", windIcon: true, detail: "" };
  const rows = [{ ...row, tempo: [{ ...row, id: "tempo" }], chances: [{ ...row, id: "prob" }] }];
  const html = renderToStaticMarkup(React.createElement(Card, { rows, temperatureAt: () => null }));
  const squall = renderToStaticMarkup(React.createElement(icons.default, { condition: "neutral", codes: ["SQ"] }));
  assert.equal(html.match(/class="future-wx-wind"/g)?.length, 3);
  assert.equal(html.match(/<path /g)?.length, 9);
  assert.match(squall, /stroke="#72DDFF"/);
  assert.equal(squall.match(/<path /g)?.length, 3);
});

test("mixed forecast keeps rain or storm and marks wind once in prevailing, TEMPO, and PROB rows", () => {
  const Card = loadComponent(componentSource("FutureWxCard"), { "./WeatherIcon": icons }).default;
  const row = { id: "mixed", start: 0, stamp: "10–11", label: "SQUALL & RAIN", detail: "", theme: "rain",
    codes: ["SQ", "RA"], windSignificant: true, windLabel: "230 @ 18 G28 kts" };
  const renderCard = rows => renderToStaticMarkup(React.createElement(Card, { rows, temperatureAt: () => null, nightAt: () => false }));
  const html = renderCard([{ ...row, tempo: [{ ...row, id: "tempo", temporary: true }], chances: [{ ...row, id: "prob", probability: 30 }] }]);
  assert.equal(html.match(/data-family="rain"/g)?.length, 3);
  assert.equal(html.match(/stroke="#72DDFF"/g)?.length, 3);
  assert.equal(html.match(/class="future-wx-surface-wind"[^>]*><svg/g)?.length, 3);
  assert.match(html, /TEMPO/);
  assert.match(html, /PROB30/);

  const shear = renderCard([{ ...row, codes: ["SQ", "TSRA"], shearLabel: "170 @ 45 kts at 2,000 ft AGL" }]);
  assert.match(shear, /data-family="thunderstorm"/);
  assert.match(shear, /future-wx-shear[^>]+><strong><svg/);
  assert.equal(shear.match(/stroke="#72DDFF"/g)?.length, 1);

  const squallWithoutWind = renderCard([{ ...row, windLabel: undefined }]);
  assert.match(squallWithoutWind, /data-family="rain"/);
  assert.match(squallWithoutWind, /future-wx-event-name"><svg/);
  assert.equal(squallWithoutWind.match(/stroke="#72DDFF"/g)?.length, 1);
  const reversed = renderCard([{ ...row, codes: ["RA", "SQ"], label: "RAIN & SQUALL", windLabel: undefined }]);
  assert.match(reversed, /RAIN &amp; <svg[^>]+>.*<\/svg>SQUALL/);
  assert.deepEqual(icons.squallPrecipitationCodes("thunderstorm", ["SQ", "-RA"]), ["-RA"]);
  assert.deepEqual(icons.squallPrecipitationCodes("thunderstorm", ["TSRA", "SQ"]), ["TSRA"]);
  assert.equal(icons.squallPrecipitationCodes("thunderstorm", ["SQ"]), null);
  assert.equal(icons.squallPrecipitationCodes("thunderstorm", ["SQ", "FU"]), null);
  assert.match(page, /codes=\{squallWeatherCodes\?\?currentPresentation.codes\}/);
  assert.match(page, /<WindDetailLabel text=\{currentPresentation.label\} detail=\{currentSquallLabel\}/);
});

test("mixed legacy weather warnings keep their own pictogram and mark the wind words without changing alert timing", () => {
  for (const [text, weatherIcon, windText] of [
    ["🌧️ RAIN + HIGH WINDS", "🌧️", "HIGH WINDS"],
    ["RAIN WITH GUSTY WINDS", "🌧️", "GUSTY WINDS"],
    ["⛈️ TSTMS AND LLWS", "⛈️", "LLWS"],
    ["🌧️ RAIN / 💨 LLWS", "🌧️", "LLWS"],
    ["🌧️ RAIN + 🌬️ GUSTY WINDS", "🌧️", "GUSTY WINDS"],
    ["💨 SMOKE / SQUALLS", "💨", "SQUALLS"],
  ]) {
    const alert = alerts.resolveWxAlertDisplay({ text, tone: "red", flash: true });
    const html = render({ segments: [alert], placement: "current", sourceStamp: "151740Z" });
    assert.equal(alert.icon, weatherIcon);
    assert.match(html, new RegExp(`</svg>${windText}`));
    assert.equal(html.match(/stroke="#72DDFF"/g)?.length, 1);
    assert.doesNotMatch(alert.text, /💨|🌬/);
    assert.match(html, /alert-flash/);
    assert.match(html, /OBS 151740Z/);
  }
  for (const text of ["💨 SMOKE", "🌬️ MICROBURST ALERT", "🌧️ RAIN / 🌬️ MICROBURST ALERT", "NO WIND SHEAR ADVISORIES"]) {
    const html = render({ segments: [alerts.resolveWxAlertDisplay({ text })] });
    assert.doesNotMatch(html, /#72DDFF|🌬/);
  }
});

test("wind header and ATIS shear strip use the wind symbol and preserve separate microburst wording", () => {
  const windPanel = page.slice(page.indexOf('<article className="wind-card panel">'),page.indexOf('bird-card panel'));
  assert.match(windPanel, /<WindSymbol [^>]*\/>WIND & FLIGHT CAT/);
  assert.match(windPanel, /!windShear\.microburst&&<WindSymbol [^>]*\/>/);
  assert.match(windPanel, /"MICROBURST":"WIND SHEAR"/);
});

test("Future WX uses one wind glyph for shear and gusts and preserves the main rain pictogram", () => {
  const Card = loadComponent(componentSource("FutureWxCard"), { "./WeatherIcon": icons }).default;
  const row = { id: "event", start: 0, stamp: "10–11", label: "GUSTY WINDS", windIcon: true,
    windLabel: "300 @ 14 G20 kts", windSignificant: true, codes: [], theme: "clear", detail: "" };
  const shear = { ...row, windIcon: false, label: "LOW-LEVEL WIND SHEAR", shearLabel: "170 @ 45 kts at 2,000 ft AGL" };
  const rain = { windIcon: false, label: "RAIN", theme: "rain", codes: ["RA"] };
  for (const event of [row, shear, { ...row, ...rain }, { ...shear, ...rain }]) {
    const html = renderToStaticMarkup(React.createElement(Card, { rows: [event], nightAt: () => false, temperatureAt: () => null }));
    assert.equal(html.match(/stroke="#72DDFF"/g)?.length, 1);
    assert.equal(html.includes("wx-pictogram"), !!event.codes.length);
    assert.equal(html.includes("future-wx-wind"), !event.codes.length);
    assert.ok(html.includes(event.windLabel));
    if (event.shearLabel) assert.ok(html.includes(event.shearLabel));
  }
});

test("shared warning preserves source message words and Zulu windows without parsing or relabeling as forecast", () => {
  for (const text of ["-RA PSBL 12-13Z", "TSRA WARNING 15 OCT 21–22Z", "VCSH PSBL 29 JUL 05–06Z", "UNCLASSIFIED SOURCE MESSAGE +RAW/123Z", "TS OVER FIELD"]) {
    const html = render({ text });
    assert.ok(visibleText(html).includes(text), text);
    assert.match(html, /WEATHER ALERT/);
    assert.match(html, /OPS BOARD/);
    assert.doesNotMatch(html, /FORECAST|CURRENT WX/);
  }
  assert.doesNotMatch(source, /\.match\(|\.replace\(|\.split\(|Date\.parse|new Date|setInterval|fetch\(/);
});

test("current observed warning exposes its source time without changing the alert content", () => {
  const html = render({ kind: "current", text: "TS OVER FIELD", tone: "red", flash: true, sourceTime: "2026-10-15T17:40:00Z", sourceStamp: "151740Z" });
  assert.match(html, /CURRENT WX/);
  assert.match(html, /OBS 151740Z/);
  assert.match(html, /data-source-time="2026-10-15T17:40:00Z"/);
  assert.match(html, /data-kind="current"/);
  assert.match(html, /ops-warning alert-flash/);
});

test("stale current warnings visibly identify retained reports and retain original animation flags", () => {
  const html = render({ kind: "current", text: "TS OVER FIELD", tone: "red", stale: true, flash: true, sourceStamp: "151500Z" });
  assert.match(html, /REPORTED WX/);
  assert.match(html, /STALE REPORT/);
  assert.match(html, /OBS 151500Z/);
  assert.match(html, /data-stale="true"/);
  assert.match(html, /alert-flash/);
  assert.doesNotMatch(html, /CURRENT WX|FRESH|LIVE/);
});

test("unknown-time current warning never invents a source timestamp or freshness", () => {
  for (const sourceStamp of [undefined, "—"]) {
    const html = render({ kind: "current", text: "VCTS", tone: "yellow", pulse: true, sourceStamp });
    assert.match(html, /TIME UNVERIFIED/);
    assert.doesNotMatch(html, /OBS |FRESH|LIVE|data-source-time/);
  }
});

test("weather warnings expose degraded or offline feed status without inventing a forecast cutoff", () => {
  for (const feedStatus of ["DEGRADED", "OFFLINE"]) {
    const html = render({ feedStatus });
    assert.ok(html.includes(`FEED ${feedStatus}`));
    assert.match(html, /OPS BOARD/);
    assert.match(html, /-RA PSBL 12-13Z/);
    assert.doesNotMatch(html, /CURRENT|FORECAST|STALE/);
  }
  assert.doesNotMatch(render({ feedStatus: "OK" }), /FEED OK|FRESH|LIVE/);
});

test("preview overrides are labeled rather than impersonating a live report", () => {
  for (const kind of ["current", "weather"]) {
    const html = render({ kind, preview: true, sourceStamp: "151740Z", feedStatus: "OFFLINE" });
    assert.match(html, /data-preview="true"/);
    assert.match(html, /PREVIEW/);
    assert.doesNotMatch(html, /OBS 151740Z|OPS BOARD|FEED OFFLINE/);
  }
});

test("source icons remain optional and exact message text is safely escaped", () => {
  assert.match(render({ icon: "⚡" }), /ops-warning-icon/);
  assert.doesNotMatch(render(), /ops-warning-icon/);
  const html = render({ text: "<SOURCE> & TS +RA" });
  assert.match(html, /&lt;SOURCE&gt; &amp; TS \+RA/);
  assert.doesNotMatch(html, /<SOURCE>/);
});

test("blue, yellow and red reuse the Ops Board palette and supplied normalized motion flags", () => {
  for (const [tone, hex] of Object.entries(alerts.OPS_ALERT_COLORS)) assert.ok(render({ tone }).includes(hex));
  for (const tone of ["blue", "yellow", "red"]) {
    const d = alerts.resolveWxAlertDisplay({ text: "-RA PSBL 12-13Z", tone, pulse: tone === "yellow", flash: tone === "red", visible: true });
    const html = render({ text: d.text, tone: d.colorClass.replace("alert-", ""), pulse: d.shouldPulse, flash: d.shouldFlash });
    assert.equal(html.includes("alert-pulse"), d.shouldPulse);
    assert.equal(html.includes("alert-flash"), d.shouldFlash);
  }
});

test("legacy alert cadence is retained only on the message body; source/status stay steady", () => {
  assert.match(css, /data-kind="current"\]\.alert-pulse \.ops-warning-body \{ animation: opsAlertPulse \.95s/);
  assert.match(css, /data-kind="weather"\]\.alert-pulse \.ops-warning-body \{ animation: opsAlertPulse \.82s/);
  assert.match(css, /\.ops-warning\.alert-flash \.ops-warning-body \{ animation: opsAlertFlash 1s step-start/);
  assert.doesNotMatch(css, /[^{}]*(?:ops-warning-heading|ops-warning-status|ops-warning-note)[^{}]*\{[^}]*animation:/);
  assert.doesNotMatch(css, /@keyframes/);
});

test("OS and debug reduced motion disable warning animation; normalized reduced flags also stay off", () => {
  assert.match(css, /\[data-reduced-motion="1"\] \.ops-warning \.ops-warning-body \{ animation: none !important/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none !important/);
  const d = alerts.resolveWxAlertDisplay({ text: "TSRA WARNING 21-22Z", tone: "red", flash: true, reducedMotion: true });
  assert.doesNotMatch(render({ pulse: d.shouldPulse, flash: d.shouldFlash }), /alert-pulse|alert-flash/);
});

test("production wiring keeps original no-alert gates and passes normalized text/flags/metadata directly", () => {
  assert.match(page, /lightningDisplay\.severity!=="none"&&\(\s*<OperationalWarning kind="current" text=\{lightningDisplay.text\}/);
  assert.match(page, /pulse=\{lightningDisplay.shouldPulse\} flash=\{lightningDisplay.shouldFlash\} stale=\{lightningDisplay.isStale\}/);
  assert.match(page, /const hasHazard=alertSegments.length>0/);
  assert.match(page, /hasHazard && \(\s*<OperationalWarning kind="weather" placement="forecast" segments=\{alertSegments\} text=\{alertDisplay.text\} icon=\{alertDisplay.icon\} tone=\{hazardTone\}/);
  assert.match(page, /pulse=\{alertDisplay.shouldPulse\} flash=\{alertDisplay.shouldFlash\}/);
  assert.match(page, /sourceTime=\{lightningDisplay.sourceTime\} sourceStamp=\{aviationStamp\(lightningDisplay.sourceTime\)\}/);
});

test("responsive warning and cohesion styles avoid clipping fields or changing clock/wind internals", () => {
  assert.match(source, /whiteSpace: "normal", overflowWrap: "anywhere"/);
  assert.doesNotMatch(css, /overflow:\s*hidden|white-space:\s*nowrap|text-overflow:\s*ellipsis/);
  assert.match(css, /max-height: 700px/);
  assert.match(css, /min-width: 2560px/);
  assert.match(cohesion, /@media \(max-height: 700px\)[\s\S]*\.info \{ max-height: none; \}/);
  assert.match(cohesion, /\.bird-watch-glyph \{ max-width: 100%; height: auto; \}/);
  assert.doesNotMatch(css + cohesion, /\.(?:clock[\w-]*|clocks|burn-shift|wind-(?:dial|needle|bearing|speed|instrument)[\w-]*)\s*[{,:]/);
});

test('structured current and forecast keep independent colors and effects in one warning', () => {
  const html = render({segments:[
    {text:'-RA ATIS',icon:'🌧️',colorClass:'alert-blue',severity:'informational',shouldPulse:false,shouldFlash:false},
    {text:'-TSRA PSBL 04 NOV 00-04Z',icon:'⛈️',colorClass:'alert-yellow',severity:'caution',shouldPulse:true,shouldFlash:false},
  ]});
  assert.equal((html.match(/class="ops-warning"/g)||[]).length,1);
  assert.ok(html.indexOf('-RA ATIS') < html.indexOf('-TSRA PSBL'));
  assert.match(html,/class="ops-warning-body" data-segment="0" data-tone="blue"/);
  assert.match(html,/class="ops-warning-body segment-pulse" data-segment="1" data-tone="yellow"/);
  assert.match(html,/color:#35b7ff/); assert.match(html,/color:#ffcc00/);
});

test('single structured segment supplies its own tone and motion, not legacy summary', () => {
 const html=render({tone:'blue',pulse:false,segments:[{text:'TS ATIS',icon:'⛈️',colorClass:'alert-red',severity:'warning',shouldPulse:false,shouldFlash:true}]});
 assert.match(html,/class="ops-warning alert-flash"/);assert.match(html,/data-tone="red"/);assert.match(html,/color:#ff4444/);
});

test('structured METAR label and blue static presentation reach the rendered warning unchanged', () => {
 const d=alerts.resolveWxAlertDisplay({text:'🌧️ RA METAR',tone:'blue',pulse:false,flash:false});
 const html=render({segments:[d]});
 assert.ok(visibleText(html).includes('RA METAR'));
 assert.match(html,/data-segment="0" data-tone="blue"/);assert.match(html,/color:#35b7ff/);
 assert.doesNotMatch(html,/alert-pulse|alert-flash|segment-pulse|segment-flash/);
});


test('moved current weather retains weather cadence and exact source observation while unverified stays neutral', () => {
 const current=render({placement:'current',text:'RA METAR',sourceTime:'2026-11-03T23:53:00Z',sourceStamp:'032353Z'});
 assert.match(current,/WX ALERT/);assert.match(current,/OBS 032353Z/);assert.match(current,/data-kind="weather"/);assert.match(current,/data-placement="current"/);
 const stale=render({placement:'current',text:'TS ATIS',sourceStamp:'032100Z',stale:true,flash:true});
 assert.match(stale,/WX ALERT/);assert.match(stale,/STALE REPORT/);assert.match(stale,/OBS 032100Z/);
 const unknown=render({placement:'unverified',text:'MANUAL WARNING'});assert.match(unknown,/TIME UNVERIFIED/);assert.doesNotMatch(unknown,/CURRENT WX|FORECAST WX/);
 const future=render({placement:'forecast'});assert.match(future,/WX ALERT/);assert.match(future,/OPS BOARD/);
});

test('production places observed reports only in current card and forecast reports only in future card',()=>{
 const current=page.slice(page.indexOf('<article className="weather-card panel">'),page.indexOf('<article className="wind-card panel">'));
 const forecast=page.slice(page.indexOf('<article className={`forecast-card panel'));
 assert.match(current,/currentAlertSegments.map/);assert.match(current,/placement=\{alert.scope\}/);assert.match(current,/lightningDisplay.text/);
 assert.doesNotMatch(forecast,/placedAlerts.current|lightningDisplay.text/);
 assert.match(page,/const alertSegments=!debugAlert&&weather\.tafFetchStatus===OUT_OF_ORDER_TAF\?\[\]:forecastAlerts/);
 assert.match(page,/const forecastAlertRecords=weather\.pagesAlerts\?\[weather\.pagesAlerts\.primary,weather\.pagesAlerts\.secondary\]/);
});


test('simulated current weather isolates live hazards without hiding forecast or lightning-only previews',()=>{
 const expression=page.match(/const currentAlertSegments=([^;]+);/)[1];
 const resolve=new Function('currentPresentation','debugAlert','placedAlerts',`return ${expression};`);
 const live=[{text:'RA METAR'}];
 for(const [simulated,debugAlert,expected] of [[false,null,live],[true,null,[]],[true,{text:'EXPLICIT PREVIEW'},live],[false,{text:'EXPLICIT PREVIEW'},live]]) assert.deepEqual(resolve({simulated},debugAlert,{current:live}),expected);
 assert.match(page,/const forecastAlerts=!debugAlert&&weather\.pagesAlerts[\s\S]+?: placedAlerts\.future/);
 const simulation=page.slice(page.indexOf('const currentPresentation='),page.indexOf('const lightning=currentLightningPresentation'));
 assert.doesNotMatch(simulation,/debugLightning/);
});

test("clock renders matching alert body and a steady badge in the alert color", () => {
 const a = {text:"-RA ATIS", presentationText:"LIGHT RAIN", observationSource:"ATIS", colorClass:"alert-blue", icon:"🌧️", shouldPulse:false, shouldFlash:false};
 const html = render({placement:"current",segments:[a],sourceStamp:"252054Z"});
 assert.match(html, /WX ALERT<strong class="ops-warning-source" data-source="ATIS" style="color:#35b7ff/);
 assert.match(visibleText(html), /LIGHT RAIN/);
 assert.doesNotMatch(visibleText(html), /-RA ATIS|\bTAF\b/);
 assert.doesNotMatch(render({placement:"forecast",segments:[a]}),/ops-warning-source/);
 const metar = render({placement:"current",segments:[{...a, observationSource:"METAR", colorClass:"alert-red"}]});
 assert.match(metar, /data-source="METAR" style="color:#/);
});
