// Only weather fields needed to replay the December reports. Keep the decoded
// observation in the feed so the Clock exercises its normal snapshot selection.
const dec24Taf = 'TAF KMEM 241455Z 2415/2518 26012G20KT P6SM FEW200 ' +
  'FM250000 24005KT P6SM SKC FM251400 21006KT P6SM SKC';
const dec23Taf = 'TAF KMEM 230522Z 2306/2412 16014G23KT P6SM -SHRA SCT008 OVC014 WS020/18040KT ' +
  'PROB30 2308/2311 4SM -SHRA OVC008 FM231400 20014G22KT P6SM SCT008 OVC012 ' +
  'PROB30 2314/2318 5SM -TSRA BKN008CB FM231800 23017G26KT P6SM SCT025 ' +
  'FM232200 27019G27KT P6SM BKN025 FM240600 30017G27KT P6SM SCT025';

export function observation(time, letter, direction, speed, gust, isDec23 = false) {
  const observed = `2026-12-${time}:00Z`;
  const stamp = time.replace(/\D/g, '') + 'Z';
  const wind = `${direction}${String(speed).padStart(2, '0')}${gust ? 'G' + gust : ''}KT`;
  const body = wind + (isDec23 ? ' 10SM BKN018 OVC023 17/16 A2955' : ' 10SM CLR 03/M08 A3009');
  const shear = { code: 'LLWS', sources: ['TAF'], severity: 'forecast', tafGroupType: 'PREVAILING',
    tafStartIso: '2026-12-23T06:00:00Z', tafEndIso: '2026-12-23T14:00:00Z' };
  return {
    metar: `METAR KMEM ${stamp} ${body}`, atisText: `MEM ATIS INFO ${letter} ${stamp.slice(2)}. ${body}.`,
    taf: isDec23 ? dec23Taf : dec24Taf,
    metarObservedZ: observed, atisObservedZ: observed, allFeedsUpdatedZ: observed,
    metarFetchStatus: 'OK', tafFetchStatus: 'OK', atisFetchStatus: 'OK',
    atisSourceIsCurrent: true, atisReportedLetter: letter, atisReportIdentity: letter + ':' + stamp.slice(2),
    obsSource: 'ATIS', obsFieldSources: {
      wind: 'ATIS', tempDp: 'ATIS', altimeter: 'ATIS', visibility: 'ATIS', ceiling: isDec23 ? 'ATIS' : 'NONE',
    },
    windDisplay: wind, windDirDeg: direction, windSpeedKt: speed, windGustKt: gust,
    tempC: isDec23 ? 17 : 3, dewpointC: isDec23 ? 16 : -8, tempDpDisplay: isDec23 ? '17/16' : '03/M08',
    altimeterRaw: isDec23 ? 29.55 : 30.09, altimeter: isDec23 ? '29.55' : '30.09',
    visibilitySm: 10, visibilityDisplay: '10 SM', ceilingFt: isDec23 ? 1800 : null, ceilingDisplay: isDec23 ? '1800 FT' : 'UNL',
    wxAlerts: isDec23 ? [shear] : [], wxPrimaryAlert: isDec23 ? shear : null,
    wxAlertVisible: isDec23, wxAlertText: isDec23 ? 'LLWS PSBL NOW-14Z' : 'NONE',
  };
}

export const dec24 = observation('24T16:54', 'Q', 280, 13, 24);
// Synthetic current observations isolate the end of the same forecast window.
export const beforeEnd = observation('24T23:54', 'X', 280, 13, 24);
export const afterEnd = observation('25T00:00', 'Y', 240, 5, null);
export const dec23 = observation('23T08:54', 'A', 190, 8, 20, true);

// Exercise the temperature column at its normal width without a live model.
export function modelWeather(now) {
  const hour = Math.floor(now / 3600000) * 3600;
  const time = Array.from({ length: 24 }, (_, i) => hour + i * 3600);
  return {
    current: { time: hour, temperature_2m: 40, apparent_temperature: 38, relative_humidity_2m: 60,
      weather_code: 0, wind_speed_10m: 5, wind_direction_10m: 210 },
    hourly: { time, temperature_2m: time.map(() => 40), weather_code: time.map(() => 0),
      precipitation_probability: time.map(() => 0) },
    daily: { time: [], sunrise: [], sunset: [] },
  };
}
