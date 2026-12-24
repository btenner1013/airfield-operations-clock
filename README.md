# KMEM Airfield Operations Clock

A full-screen, 24-hour local/Zulu clock for wall displays, with live Memphis weather, independent dates, four-digit aviation Julian date (`YDDD`), solar times, offline weather fallback, reduced motion, burn-in protection, and condition-responsive visuals.

## Deploy to GitHub Pages

1. Create a GitHub repository and push this folder to its `main` branch.
2. In **Settings → Pages**, choose **GitHub Actions** as the source.
3. The included workflow runs the regression suite, builds the site and checks the exported Clock in Chrome before uploading it to Pages. A failed check stops publication.
4. Use the browser's full-screen or kiosk mode. F11 enters full screen on most Windows browsers.

The project uses no secret API keys and no backend. Local time is formatted in `America/Chicago`, including automatic CST/CDT handling; Zulu is independently formatted in UTC. Both clocks and their dates use one shared instant.

### Future WX release checks

Run `npm test` for the weather and operational tests. After a Pages export,
run `npm run test:future-wx-browser` with Chrome available. Both checks run
offline against recorded inputs and synthetic controls. The browser test
uses `out/` by default and accepts `CLOCK_OUT` and `CHROME_PATH`.

For each incident, add the KMEM TAF and its UTC issue time to
`tests/fixtures/future-wx-history.json`, then add a focused assertion for the
reported conditions. The boundary sweep checks each issue independently,
including the instants immediately around FM, TEMPO, probability and expiration
boundaries. Keep forecasts and observations separate. Matching weather does
not end a forecast group. Use `tests/fixtures/observed-wx-history.mjs` for
observation regressions and keep unrelated feed fields out of fixtures.

### Display time correction

On load, every five minutes, and after wake/reconnection, the display checks three same-origin GitHub HTTP Date responses. It anchors the display to absolute network UTC, regardless of the size of the PC clock offset (including ±1 hour), only when at least two fresh, low-latency samples agree and the server seconds advance. Failed/redirected responses, frozen Date headers, malformed cache metadata, invalid dates, slow requests, system-clock jumps during sampling are rejected. GitHub can regenerate its Date header even when the object is cached; Date must advance with elapsed time across samples, and the object’s Age is never added to it. The whole-second Date bucket and request latency are included in the displayed estimated uncertainty. This is a coarse HTTP estimate, not NTP or certified aviation time; the original system offset cannot be diagnosed from the footer alone.

`SRC GITHUB HTTP` identifies a corrected display. `CORR` is the correction relative to the computer; `EST ±` is estimated timing uncertainty, not a guaranteed accuracy bound. If a check fails, `HTTP HOLDOVER` continues the last accepted estimate for at most 20 minutes from that sample. After expiry, or a wall/monotonic clock discontinuity, `SYSTEM CLOCK · TIME UNVERIFIED` is the fallback and the failure remains visible. Offline startup uses system time. Corrections are never saved across page reloads and never change Windows or other system settings. Seconds are derived from an absolute anchor rather than incremented counters; local, Zulu, and Julian dates roll from the same corrected instant.

## Weather source and resilience

The public KMEM Ops Board feed supplies current METAR conditions, ATIS/METAR wind and lightning, TAF future weather, and AHAS bird risk. Open-Meteo supplies supporting temperature, humidity, solar times, and model fallback data. Hourly precipitation probability prefers the NWS KMEM gridpoint, with explicitly labeled Open-Meteo fallback. TAF forecasts never trigger current weather effects.

Provider normalization lives in `app/page.tsx`. Weather refreshes every two minutes and on wake/reconnection, with independent last-valid observations retained in browser storage. Feed failures remain visible in the diagnostics while both clocks continue. The cinematic renderer reads normalized observations without changing the fetch, cache, or clock lifecycles.

## Four-digit Julian date

The status panel uses the common aviation `YDDD` form: the final digit of the local year followed by the zero-padded local day of year. Thus 18 July 2026 is `6199`. The date rolls at local midnight in Memphis.

## Debug and display controls

For complete details on supported query parameters, presets, and interactive testing controls, see the **[Preview Lab & Simulator Guide](docs/PREVIEW-LAB.md)**.

Open `?weatherDemo=1` for the cinematic weather comparison buttons, quality switch, and rendering diagnostics. See **[Cinematic Weather](docs/CINEMATIC-WEATHER.md)** for architecture, condition examples, performance limits, and verification notes.

Append one of these query strings to simulate a theme:

`?debugWeather=clear`, `partly-cloudy`, `overcast`, `rain`, `heavy-rain`, `thunderstorm`, `snow`, `fog`, `night`, `sunrise`, or `sunset`.

Remove the query string or use the Preview Lab's LIVE link to return to live weather. Demo controls appear only when requested. Operating-system reduced-motion preferences stop weather motion and lightning. The full surface shifts by one pixel on a long interval for burn-in protection.

## Bottom information instruments

The solar/lunar, current weather, bird watch and future-weather cards now have clearer readings and grouping alongside the accepted wind instrument. The original circular solar-lunar dial is restored with clearer markings and depth. The moon graphic and all phase information appear only at night, with correct waxing/waning geometry. See the **[Information Bar guide](docs/INFORMATION-BAR.md)** for data boundaries and preview examples, plus the **[scenario audit](docs/SCENARIO-VERIFICATION.md)** for supported-phenomenon fixes and verification limits.

### Future WX at a glance

The live clock shows up to three meaningful KMEM TAF changes, in chronological order, looking ahead up to 24 hours within forecast validity. Higher-impact events get a slot before routine changes. A quiet verified VFR window gets a single summary instead of hourly filler. Times are UTC (HH:mmz), including dates when needed. Conditional groups retain their probability or TEMPO label even after the window starts. Colors reinforce, never replace, the hazard labels: blue precip, amber conditional weather, red high-impact prevailing hazards, magenta LIFR, green VFR or recovery.

Future WX does not drive observation badges, alerts, or weather animation. Current weather, lightning, wind shear and microburst alerts retain their separate source and freshness rules. The Ops Board forecast is unchanged.

## Local testing

Install Node.js 22 or newer, run `npm ci`, then `npm run dev`. For a GitHub Pages production check, run `npx next build`; the static site is written to `out/`. Test at 1920×1080 and 1024×768, confirm local and Zulu dates around UTC midnight, disable the network to verify cached weather behavior, and exercise each debug theme.

## Configuration

Site/location settings are grouped in the `CONFIG` object near the top of `app/page.tsx`. Update the airport code, display name, coordinates, IANA time zone, or weather refresh interval there. Observation normalization remains separate from visual behavior in `app/weatherController.ts` and the CSS `theme-*` classes.

### Frozen precipitation motion

Hail/pellet arrivals now remain steady through separate small decaying impacts, with depth-scattered contact points and compact ice shapes. Full-height snow/precipitation starts at distributed cycle positions. See `docs/FROZEN-PRECIPITATION-MOTION.md` for tests, bounded resources, actual native temporal review and limitations.

### Foreground windsock
The left-edge windsock uses the same current observed wind and freshness gate as the wind instrument; model-only, stale and unavailable observations never animate directional fabric. VRB shows no invented bearing. North-up projection is illustrative, not calibrated to the background runway photo (no surveyed camera heading is available). Gust readings remain on the numerical instrument; fabric flutter is illustrative rather than fabricated live gust measurements. Reduced motion and hidden tabs stop flutter.

FAA AC 150/5345-27F §§3.2.2–3.3 informs full extension at 15 kt, the open mouth and supported first 3/8 length. Intermediate folding is illustrative. https://www.faa.gov/documentLibrary/media/Advisory_Circular/150-5345-27F-Wind-Cone.pdf
