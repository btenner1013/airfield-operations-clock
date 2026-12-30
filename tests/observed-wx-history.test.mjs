import test from 'node:test';
import assert from 'node:assert/strict';
import { selectOpsWeatherSnapshot, restoreOpsWeatherSnapshot } from '../app/opsWeatherFeed.ts';
import { resolveCurrentWind, resolveCurrentWindDisplay, windAtDisplayTime } from '../app/currentWind.ts';
import { buildWindCompassModel } from '../app/windCompass.ts';
import { hasCurrentFlightSources, normalizeCurrentOpsWeather, resolveCurrentWeatherReadings, resolveReportedFlight } from '../app/currentWeatherTrends.ts';
import { flybyPolicy } from '../app/flyby.ts';
import { classifyPublishedMetarFreshness } from '../app/weatherRefresh.ts';
import { resolveOperationalWeather } from '../app/aviationWeatherPriority.ts';
import { observedSceneWeather } from '../app/observedSceneWeather.ts';
import { resolveWeatherAlertPlacement } from '../app/weatherAlertPlacement.ts';
import { currentRvr, readRvrObservations } from '../app/runwayVisualRange.ts';
import {
  drizzle, papaSplit, papaRecovered, delayedAtis, calmWind, observedMvfr, tango,
  freshVisibility, fallbackVisibility, retainedVisibility, delayedMetar, midnight, stormDay, golf, hotel, gustyQuebec, romeo,
} from './fixtures/observed-wx-history.mjs';

// Each observation enters through the same snapshot validator as a live refresh.
// Replay late delivery after cache restore as well as the forward transition.
function replay(candidate, time, previous = null) {
  const now = Date.parse(`2026-12-${time}Z`);
  const data = selectOpsWeatherSnapshot(previous, candidate, now);
  assert.equal(data, candidate, `expected the incoming snapshot at ${time}`);
  if (previous) {
    const cached = restoreOpsWeatherSnapshot(JSON.stringify(data), now);
    assert.deepEqual(cached, data);
    assert.equal(selectOpsWeatherSnapshot(cached, previous, now), cached, 'late publication rolled back the cache');
  }
  const snapshot = normalizeCurrentOpsWeather(data);
  const wind = resolveCurrentWind({
    now,
    atis: { text: data.atisText, observedAt: data.atisObservedZ, fetchStatus: data.atisFetchStatus,
      ageMinutes: data.atisAgeMinutes, sourceIsCurrent: !data.lastKnownGoodUsed.atis && data.atisSourceIsCurrent },
    metar: { text: data.metar, observedAt: data.metarObservedZ, fetchStatus: data.metarFetchStatus,
      ageMinutes: data.metarAgeMinutes, sourceIsCurrent: !data.lastKnownGoodUsed.metar },
  });
  const weather = {
    currentOpsWeather: snapshot, rawMetar: data.metar, metarObsIso: data.metarObservedZ,
    metarFetchStatus: data.metarFetchStatus, wxPrimaryAlert: data.wxPrimaryAlert,
    wxAlertSourceContext: {
      rawAtis: data.atisText, atisObservedAt: data.atisObservedZ, atisStatus: data.atisFetchStatus,
      atisSourceIsCurrent: data.atisSourceIsCurrent, rawMetar: data.metar,
      metarObservedAt: data.metarObservedZ, metarStatus: data.metarFetchStatus,
    },
  };
  return {
    now, weather, wind, windText: resolveCurrentWindDisplay(wind).primary,
    current: resolveCurrentWeatherReadings(weather, now), reported: resolveReportedFlight(snapshot, now),
    metar: classifyPublishedMetarFreshness(data.metarObservedZ, data.metarFetchStatus, now),
  };
}

test('Dec 14 SPECI preserves light drizzle and mist from the same special ATIS', () => {
  const { weather, now, reported } = replay(drizzle, '14T21:47');
  const placed = resolveWeatherAlertPlacement(weather.wxPrimaryAlert, null, {}, weather.wxAlertSourceContext, now);
  assert.equal(placed.current[0].presentationText, 'LT DRIZZLE + MIST NOW');
  assert.equal(placed.current[0].sourceTime, drizzle.atisObservedZ);
  assert.equal(placed.future.length, 0);
  assert.equal(reported.category.cat, 'MVFR');
  assert.equal(reported.visibility.display, '6 SM');
});

test('Dec 15 Papa confirms UNL over a warned BKN200 until the matching METAR arrives', () => {
  const split = replay(papaSplit, '15T11:04');
  assert.deepEqual(split.metar, { state: 'STALE', ageMinutes: 70 });
  assert.equal(split.current.ceiling.display, 'UNL');
  assert.match(split.current.ceiling.title, /ATIS 2026-12-15T10:54/);
  assert.equal(split.weather.currentOpsWeather.atisSky.cloudCoverage, 'FEW');
  const recovered = replay(papaRecovered, '15T11:07', papaSplit);
  assert.equal(recovered.metar.state, 'CURRENT');
  assert.equal(recovered.current.ceiling.display, 'UNL');
  assert.match(recovered.current.ceiling.title, /METAR 2026-12-15T10:54/);
  for (const row of [split, recovered]) assert.equal(row.reported.category.cat, 'VFR');
});

test('Synthetic Papa controls distinguish CAVOK from missing or contradictory sky evidence', () => {
  for (const [body, category] of [['CAVOK', 'VFR'], ['10SM', 'UNAVAILABLE'], ['10SM BKN///', 'UNAVAILABLE']]) {
    const data = { ...papaSplit, atisText: papaSplit.atisText.replace('10SM FEW047 FEW200', body) };
    const { current, reported } = replay(data, '15T11:04');
    assert.equal(current.ceiling?.display ?? null, body === 'CAVOK' ? 'UNL' : null, body);
    assert.equal(reported.category.cat, category, body);
  }
});

test('Dec 15 retained Quebec calm yields to the METAR before Sierra recovers', () => {
  const [prior, split, recovered] = delayedAtis;
  assert.equal(replay(prior, '15T12:46').windText, 'CALM');
  const middle = replay(split, '15T13:04', prior);
  const after = replay(recovered, '15T13:07', split);
  assert.deepEqual([middle.wind.source, after.wind.source], ['METAR', 'ATIS']);
  for (const row of [middle, after]) {
    assert.equal(row.windText, '230 @ 04');
    assert.equal(row.wind.observedAt, '2026-12-15T12:54:00.000Z');
  }
});

test('Dec 16 current Mike calm replaces older moving wind, including the direction arrow', () => {
  const [prior, next] = calmWind;
  assert.equal(replay(prior, '16T02:47').windText, '190 @ 04');
  const row = replay(next, '16T03:04', prior);
  assert.equal(row.wind.source, 'ATIS');
  assert.equal(row.windText, 'CALM');
  assert.equal(resolveCurrentWindDisplay(row.wind).showArrow, false);
});

test('Dec 17 the observed 2,900 ft ceiling remains MVFR with last-known ATIS', () => {
  const { current, reported, wind } = replay(observedMvfr, '17T21:04');
  assert.equal(current.ceiling.display, '2,900 FT');
  assert.equal(reported.category.cat, 'MVFR');
  assert.equal(wind.source, 'METAR');
  assert.equal(wind.raw, '32009KT');
});

test('Dec 18 Tango replaces the prior day’s FEW sky while preserving the raw METAR', () => {
  const { weather, now, current } = replay(tango, '18T01:04');
  const metar = resolveOperationalWeather({ text: tango.metar, sourceKind: 'METAR' });
  const scene = observedSceneWeather({ ...weather, operationalWeather: metar, cloudCoverage: metar.cloudCoverage }, now);
  assert.equal(metar.cloudCoverage, 'FEW');
  assert.equal(scene.cloudCoverage, 'CLR');
  assert.equal(scene.operationalWeather.sourceKind, 'ATIS');
  assert.equal(scene.rawMetar, tango.metar);
  assert.equal(current.ceiling.display, 'UNL');
});

test('Dec 18 Whiskey uses current 10 SM and keeps fallback or retained 8 SM separate from RVR', () => {
  const fresh = replay(freshVisibility, '18T03:04');
  assert.equal(fresh.current.visibility.display, '10 SM');
  assert.equal(fresh.reported.visibility.title, 'ATIS 2026-12-18T02:54:00.000Z');
  for (const data of [fallbackVisibility, retainedVisibility]) {
    const { now, current, reported } = replay(data, '18T03:04');
    assert.equal(current.visibility, null);
    assert.equal(reported.visibility.display, '8 SM');
    assert.equal(reported.visibility.title, 'METAR 2026-12-18T01:54:00.000Z');
    assert.deepEqual(currentRvr(readRvrObservations(data), now).map(r => [r.runway, r.range, r.source]),
      [['36L', '1,200–2,200 FT', 'ATIS'], ['36R', '1,400 FT', 'ATIS']]);
  }
});

test('Dec 22 15:04Z Mike clears the older SPECI gust before the matching METAR arrives', () => {
  const [prior, split, recovered] = delayedMetar;
  assert.equal(replay(prior, '22T14:47').windText, '170 @ 12 G19');
  for (const row of [replay(split, '22T15:04', prior), replay(recovered, '22T15:07', split)]) {
    assert.equal(row.wind.source, 'ATIS');
    assert.equal(row.wind.observedAt, '2026-12-22T14:54:00.000Z');
    assert.equal(row.windText, '170 @ 10');
    assert.equal(row.wind.gustKt, null);
    assert.equal(row.current.ceiling.display, '2,900 FT');
  }
});

test('Dec 22 Bravo ages at 60 minutes but keeps reported VIS through Charlie and midnight recovery', () => {
  const [bravo, charlie, caughtUp] = midnight;
  assert.equal(replay(bravo, '22T23:53:59.999').current.visibility.display, '10 SM');
  assert.equal(replay(bravo, '22T23:54').current.visibility, null);
  const old = replay(bravo, '22T23:56');
  const split = replay(charlie, '22T23:56', bravo);
  const after = replay(caughtUp, '23T00:07', charlie);
  assert.equal(old.current.visibility, null);
  assert.equal(split.current.visibility.display, '10 SM');
  assert.equal(split.metar.state, 'STALE');
  assert.equal(after.metar.state, 'CURRENT');
  assert.equal(split.current.ceiling.display, '4,500 FT');
  assert.equal(after.current.ceiling.display, '6,000 FT');
  for (const row of [old, split, after]) {
    assert.equal(row.reported.visibility.display, '10 SM');
    assert.equal(row.reported.category.cat, 'VFR');
  }
});

test('Dec 23 Alpha to Kilo changes observed MVFR and G20 to VFR and steady wind', () => {
  const [alpha, kilo] = stormDay;
  const before = replay(alpha, '23T09:04');
  const after = replay(kilo, '23T12:09', alpha);
  assert.deepEqual([before.reported.category.cat, before.windText], ['MVFR', '190 @ 08 G20']);
  assert.deepEqual([after.reported.category.cat, after.windText], ['VFR', '180 @ 14']);
  assert.equal(after.current.ceiling.display, '3,900 FT');
});

test('Dec 26 09:04Z keeps the reported 07:54Z Golf ceiling beyond trend expiry, then accepts Hotel', () => {
  const old = replay(golf, '26T09:04');
  assert.deepEqual(old.reported.ceiling, {
    value: {kind: 'unlimited'}, display: 'UNL', title: 'ATIS 2026-12-26T07:54:00.000Z',
  });
  assert.equal(old.reported.category.cat, 'VFR');
  assert.equal(old.reported.visibility.display, '10 SM');
  assert.equal(old.current.ceiling, null);
  assert.equal(old.current.trends.ceiling, null);
  assert.equal(old.metar.state, 'STALE');
  assert.equal(hasCurrentFlightSources(old.weather, old.now), true);
  const recovered = replay(hotel, '26T09:11', golf);
  assert.equal(recovered.reported.ceiling.display, 'UNL');
  assert.equal(recovered.reported.ceiling.title, 'METAR 2026-12-26T08:54:00.000Z');
  assert.equal(recovered.current.ceiling.display, 'UNL');
  assert.equal(recovered.metar.state, 'CURRENT');
});

test('aged clear and non-ceiling layers need positive evidence from the selected weather body', () => {
  for (const [source, data, key] of [['METAR', hotel, 'metar'], ['ATIS', golf, 'atisText']]) {
    for (const sky of ['SKC','CLR','FEW019','SCT250','FEW030 SCT190','','FEW///','SCT///','CLR///','SKC///','VV///','FEW019 BKN///']) {
      const row = replay({...data,[key]:data[key].replace('SCT250',sky)},'26T17:00');
      const valid = !!sky && !sky.includes('/');
      assert.equal(row.reported.ceiling?.display ?? null, valid ? 'UNL' : null, source + ' ' + sky);
      assert.equal(row.reported.category.cat, valid ? 'VFR' : 'UNAVAILABLE');
      assert.equal(hasCurrentFlightSources(row.weather, row.now), false);
    }
  }
});

test('Dec 26 18:10Z ATIS Quebec is valid for a VFR pass even though strict visibility has expired', () => {
  const row = replay(gustyQuebec, '26T18:10');
  assert.equal(row.wind,null,'neither source is operationally current');
  const lastWind=windAtDisplayTime(row.wind,{text:gustyQuebec.metar,observedAt:gustyQuebec.metarObservedZ},row.now,
    {text:gustyQuebec.atisText,observedAt:gustyQuebec.atisObservedZ,fetchStatus:gustyQuebec.atisFetchStatus});
  assert.equal(buildWindCompassModel(lastWind,row.now).state,'stale');
  assert.deepEqual([row.reported.category.cat,row.reported.visibility.display,row.reported.ceiling.display,resolveCurrentWindDisplay(lastWind).primary],
    ['VFR','10 SM','25,000 FT','190 @ 15 G25']);
  assert.equal(row.current.visibility, null);
  assert.equal(row.current.trends.visibility, null);
  const eligible = (weather, at) => flybyPolicy({
    category:hasCurrentFlightSources(weather, at) ? resolveReportedFlight(weather.currentOpsWeather, at).category.cat : 'UNAVAILABLE',
    currentAtis:true, reducedMotion:false, alerts:[], windShear:null,
    lightning:{level:'none',sourceTime:null,isStale:false,isUnavailable:false},
  }).eligible;
  assert.equal(eligible(row.weather,row.now), true);
  const expiry = Date.parse('2026-12-26T18:24Z');
  assert.equal(eligible(row.weather,expiry-1), true);
  assert.equal(eligible(row.weather,expiry), false);
  assert.equal(resolveReportedFlight(row.weather.currentOpsWeather,expiry).ceiling.display, '25,000 FT');
  const fresh = replay(romeo,'26T18:25',gustyQuebec);
  assert.equal(eligible(fresh.weather,fresh.now), true);
  assert.equal(fresh.current.visibility.display,'10 SM');
  for (const change of [{feedStatus:'OFFLINE'},{requestStatus:'ERROR'},{currentOpsWeather:null},
    {wxAlertSourceContext:{retained:true,atisSourceIsCurrent:true}},{wxAlertSourceContext:{}}]) {
    assert.equal(eligible({...row.weather,...change},row.now),false);
  }
  for (const change of [{atisAgeMinutes:90},{atisFetchStatus:'STALE_SOURCE'},{atisSourceIsCurrent:false},
    {lastKnownGoodUsed:{atis:true}},{atisFetchStatus:'USED_LAST_GOOD'},{atisVisibilitySm:2},
    {visibilitySm:3,atisVisibilitySm:3,visibilityDisplay:'3 SM'},{ceilingFt:900,ceilingDisplay:'900 FT',atisCeilingFt:900}]) {
    assert.equal(eligible(replay({...gustyQuebec,...change},'26T18:10').weather,row.now),false,JSON.stringify(change));
  }
});

test('a mixed VFR pair expires with its first source, and a VIS fallback cannot qualify', () => {
  for (const key of ['visibility','ceiling']) {
    const data = {...gustyQuebec,obsSource:'MIXED',obsFieldSources:{...gustyQuebec.obsFieldSources,[key]:'METAR'}};
    const row = replay(data,'26T18:08');
    const expiry = Date.parse('2026-12-26T18:09Z');
    assert.equal(hasCurrentFlightSources(row.weather,expiry-1),true);
    assert.equal(hasCurrentFlightSources(row.weather,expiry),false);
    assert.equal(resolveReportedFlight(row.weather.currentOpsWeather,expiry).category.cat,'VFR');
  }
  const fallback=replay(retainedVisibility,'18T03:04');
  assert.equal(fallback.reported.category.cat,'VFR');
  assert.equal(hasCurrentFlightSources(fallback.weather,fallback.now),false);
});
