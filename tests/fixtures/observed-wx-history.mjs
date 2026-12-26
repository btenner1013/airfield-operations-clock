// December 2026 KMEM replay extracts. Keep the weather bodies and the producer's
// selected fields, without remarks, operational notices, or unrelated feed data.
const utc = time => `2026-12-${time}:00Z`;
const report = (time, body, ceilingFt = null, visibilitySm = 10) => ({
  time, body, ceilingFt, visibilitySm,
});

function snapshot({
  published, letter, metar, atis = metar, speci = false, special = false,
  ages, metarStatus = 'OK', retainedAtis = false, source = 'ATIS',
  visibilitySource = source, ceilingSource = source, wind, alert,
}) {
  const stamp = metar.time.replace(/\D/g, '') + 'Z';
  const hhmm = atis.time.slice(3).replace(':', '') + 'Z';
  const reports = { METAR: metar, ATIS: atis };
  const visibilitySm = reports[visibilitySource]?.visibilitySm ?? null;
  const ceilingFt = reports[ceilingSource]?.ceilingFt ?? null;
  const mixed = [visibilitySource, ceilingSource].some(s => s !== 'NONE' && s !== source);
  const [windDirDeg, windSpeedKt, windGustKt = null] = wind;
  return {
    allFeedsUpdatedZ: utc(published),
    metar: `${speci ? 'SPECI' : 'METAR'} KMEM ${stamp} ${metar.body}`,
    metarObservedZ: utc(metar.time), metarAgeMinutes: ages[0], metarFetchStatus: metarStatus,
    atisText: `MEM ATIS INFO ${letter} ${hhmm}${special ? ' SPECIAL' : ''}. ${atis.body}. ADVS YOU HAVE INFO ${letter}.`,
    atisObservedZ: utc(atis.time), atisAgeMinutes: ages[1],
    atisReportIdentity: `${letter}:${hhmm}`, atisReportedLetter: letter,
    atisFetchStatus: retainedAtis ? 'WARN_LAST_GOOD' : 'OK', atisSourceIsCurrent: !retainedAtis,
    lastKnownGoodUsed: { atis: retainedAtis, metar: false },
    obsSource: mixed ? 'MIXED' : source,
    obsFieldSources: { wind: source, visibility: visibilitySource, ceiling: ceilingSource, tempDp: 'NONE', altimeter: 'NONE' },
    windDirDeg, windSpeedKt, windGustKt,
    windDisplay: windSpeedKt === 0 ? 'CALM' : reports[source].body.split(' ')[0],
    metarCeilingFt: metar.ceilingFt, atisCeilingFt: atis.ceilingFt,
    metarVisibilitySm: metar.visibilitySm, atisVisibilitySm: atis.visibilitySm,
    ceilingFt, ceilingDisplay: ceilingFt === null ? 'UNL' : `${ceilingFt} FT`,
    visibilitySm, visibilityDisplay: visibilitySm === null ? '--' : `${visibilitySm} SM`,
    wxAlerts: alert ? [alert] : [], wxPrimaryAlert: alert ?? null,
    wxAlertVisible: !!alert, wxAlertText: alert?.displayText ?? '',
    // The snapshot validator requires these fields even in observation-only tests.
    taf: 'TAF UNAVAILABLE', tempC: null, dewpointC: null, tempDpDisplay: '--',
    altimeterRaw: null, altimeter: '--',
  };
}

export const drizzle = snapshot({
  published: '14T21:45', letter: 'U', ages: [9, 9], speci: true, special: true,
  metar: report('14T21:37', '32010G15KT 6SM -DZ BR SCT009 BKN015 OVC019', 1500, 6),
  wind: [320, 10, 15],
  alert: { code: 'BR', label: 'MIST / MIST', sources: ['ATIS', 'METAR'], displayText: 'BR ATIS', displayTone: 'blue' },
});

const papa = report('15T10:54', '24003KT 10SM FEW047 FEW200');
export const papaSplit = snapshot({
  published: '15T10:55', letter: 'P', ages: [62, 2], metarStatus: 'WARN_SOURCE',
  metar: report('15T09:54', '29004KT 10SM FEW015 BKN200', 20000), atis: papa, wind: [240, 3],
});
export const papaRecovered = snapshot({
  published: '15T11:05', letter: 'P', ages: [12, 12], metar: papa, ceilingSource: 'NONE', wind: [240, 3],
});

const quebec = report('15T11:54', '00000KT 10SM FEW045 FEW200');
const sierra = report('15T12:54', '23004KT 10SM FEW040 FEW180');
export const delayedAtis = [
  snapshot({ published: '15T12:45', letter: 'Q', ages: [52, 52], metar: quebec, ceilingSource: 'NONE', wind: [null, 0] }),
  snapshot({ published: '15T12:55', letter: 'Q', ages: [2, 62], metar: sierra, atis: quebec,
    retainedAtis: true, source: 'METAR', ceilingSource: 'NONE', wind: [230, 4] }),
  snapshot({ published: '15T13:05', letter: 'S', ages: [12, 12], metar: sierra, ceilingSource: 'NONE', wind: [230, 4] }),
];

const lima = report('16T01:54', '19004KT 10SM CLR');
export const calmWind = [
  snapshot({ published: '16T02:45', letter: 'L', ages: [52, 52], metar: lima, ceilingSource: 'NONE', wind: [190, 4] }),
  snapshot({ published: '16T02:55', letter: 'M', ages: [62, 2], metar: lima, metarStatus: 'WARN_SOURCE',
    atis: report('16T02:54', '00000KT 10SM CLR'), wind: [null, 0] }),
];

export const observedMvfr = snapshot({
  published: '17T20:55', letter: 'L', ages: [2, 62], source: 'METAR', retainedAtis: true,
  metar: report('17T20:54', '32009KT 10SM BKN029', 2900),
  atis: report('17T19:54', '33011KT 10SM BKN028', null, null), wind: [320, 9],
});
export const tango = snapshot({
  published: '18T00:55', letter: 'T', ages: [62, 2], metarStatus: 'WARN_SOURCE',
  metar: report('17T23:54', '33006KT 10SM FEW036'), atis: report('18T00:54', '34003KT 10SM CLR'), wind: [340, 3],
});

const whiskey = {
  published: '18T02:55', letter: 'W', ages: [62, 2], metarStatus: 'WARN_SOURCE',
  metar: report('18T01:54', '00000KT 8SM CLR', null, 8), wind: [null, 0],
};
export const freshVisibility = snapshot({ ...whiskey, atis: report('18T02:54', '00000KT 10SM CLR') });
// Producer replay controls for omitted prevailing visibility and persisted VIS.
const rvrOnly = report('18T02:54', '00000KT R36L/1200V2200FT R36R/1400FT CLR', null, null);
export const fallbackVisibility = snapshot({ ...whiskey, atis: rvrOnly, visibilitySource: 'METAR' });
export const retainedVisibility = {
  ...snapshot({ published: '18T02:55', letter: 'W', ages: [2, 2], wind: [null, 0],
    metar: report('18T02:54', '00000KT ////SM CLR', null, null), atis: rvrOnly,
    visibilitySource: 'NONE', ceilingSource: 'NONE' }),
  visibilityLastKnown: { value: 8, display: '8 SM', source: 'METAR', observedZ: utc('18T01:54') },
};

const gustySpeci = report('22T14:29', '17012G19KT 10SM BKN027 OVC036', 2700);
const mike = report('22T14:54', '17010KT 10SM BKN029 OVC034', 2900);
export const delayedMetar = [
  snapshot({ published: '22T14:45', letter: 'L', ages: [17, 17], metar: gustySpeci,
    speci: true, special: true, wind: [170, 12, 19] }),
  snapshot({ published: '22T14:55', letter: 'M', ages: [27, 2], metar: gustySpeci,
    speci: true, atis: mike, wind: [170, 10] }),
  snapshot({ published: '22T15:05', letter: 'M', ages: [12, 12], metar: mike, wind: [170, 10] }),
];

const bravo = report('22T22:54', '12008KT 10SM BKN045 OVC050', 4500);
const charlie = report('22T23:54', '13015G21KT 10SM OVC060', 6000);
export const midnight = [
  snapshot({ published: '22T23:45', letter: 'B', ages: [52, 52], metar: bravo, wind: [120, 8] }),
  snapshot({ published: '22T23:55', letter: 'C', ages: [62, 2], metar: bravo, atis: charlie,
    metarStatus: 'WARN_SOURCE', ceilingSource: 'METAR', wind: [130, 15, 21] }),
  snapshot({ published: '23T00:05', letter: 'C', ages: [12, 12], metar: charlie, wind: [130, 15, 21] }),
];
export const stormDay = [
  snapshot({ published: '23T08:55', letter: 'A', ages: [2, 2], wind: [190, 8, 20],
    metar: report('23T08:54', '19008G20KT 10SM BKN018 OVC023', 1800) }),
  snapshot({ published: '23T12:05', letter: 'K', ages: [12, 12], wind: [180, 14],
    metar: report('23T11:54', '18014KT 10SM FEW013 BKN039 OVC050', 3900) }),
];

// Dec 26 selected weather bodies from eda92270 → 63bf104e and c594410e → 5f51d2a8.
export const golf = snapshot({
  published: '26T08:52', letter: 'G', ages: [59, 59], metarStatus: 'WARN_SOURCE',
  metar: report('26T07:54', '17007KT 10SM SCT250 03/M03 A3031'), wind: [170, 7],
});
export const hotel = snapshot({
  published: '26T09:10', letter: 'H', ages: [16, 16], ceilingSource: 'NONE',
  metar: report('26T08:54', '17008KT 10SM SCT250 03/M04 A3031'), wind: [170, 8],
});
export const gustyQuebec = snapshot({
  published: '26T17:53', letter: 'Q', ages: [59, 59], metarStatus: 'WARN_SOURCE',
  metar: report('26T16:54', '19015G25KT 10SM FEW048 BKN250 11/00 A3030', 25000), wind: [190, 15, 25],
});
export const romeo = snapshot({
  published: '26T18:10', letter: 'R', ages: [16, 16],
  metar: report('26T17:54', '20018G28KT 10SM SCT050 BKN250 12/02 A3026', 25000), wind: [200, 18, 28],
});
