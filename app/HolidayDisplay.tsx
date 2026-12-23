"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import HolidayCanvas, { type Paint } from "./HolidayCanvas";
import { holidayProgram, type HolidayPass } from "./holidayCalendar";
import { nextDirection, nextPassAt, playbackDuration, type Direction } from "./holidayPlayback";
import NewYearFireworks from "./NewYearFireworks.tsx";
import { newYearFireworksMode } from "./newYearFireworks.ts";
import { drawSanta } from "./SantaFlyby";
import { drawPatrick } from "./StPatrickFlyby";
import { drawThanksgiving } from "./ThanksgivingFlyby";
import { drawMemorial, memorialImages } from "./MemorialFlyby";
import { drawVeterans, veteranImages } from "./VeteransFlyby";
import { drawEaster, drawHalloween, easterImages } from "./SeasonalFlybys";
import { drawValentine } from "./ValentineFlyby";
import { santaPassDurationMs } from "./santaCadence";
import { stPatrickPassDurationMs } from "./stPatrickSeason";
import { valentinePassDurationMs } from "./valentineSeason";

type Props = {
  now: number; enabled: boolean; allowPasses: boolean; night: boolean; imageBase: string;
  aircraft: {id: number} | null; aircraftEligible: boolean;
};
type Show = {
  duration: number;
  images: readonly string[] | ((night:boolean,reverse:boolean) => readonly string[]);
  throughHeader?: boolean;
  draw: (images: HTMLImageElement[], direction: Direction, night: boolean) => Paint;
};

const shows: Record<HolidayPass, Show> = {
  memorial: {
    duration: 20_500, images: memorialImages, throughHeader: true,
    draw: (images, dir, night) => (c,w,h,t,stage) => drawMemorial(c,w,h,t,dir < 0,night,images,stage),
  },
  veterans: {
    duration: 20_000, images: veteranImages, throughHeader: true,
    draw: (images, dir, night) => (c,w,h,t,stage) => drawVeterans(c,w,h,t,dir < 0,night,images,stage),
  },
  easter: {
    duration: 15_000, images: easterImages, throughHeader: true,
    draw: (images, dir, night) => (c,w,h,t,stage) => drawEaster(c,w,h,t,dir < 0,night,images,stage),
  },
  halloween: {
    duration: 14_000, images: [],
    draw: (_, dir, night) => (c,w,h,t) => drawHalloween(c,w,h,t,dir < 0,night),
  },
  thanksgiving: {
    duration: 14_000, images: [],
    draw: (_, dir, night) => (c,w,h,t) => drawThanksgiving(c,w,h,t,dir < 0,night),
  },
  patrick: {
    duration: stPatrickPassDurationMs,
    images: ["st-patrick/leprechaun-atlas.webp"],
    draw: ([atlas], dir, night) => (c,w,h,t) => drawPatrick(c,w,h,t,dir < 0,night,atlas),
  },
  valentine: {
    duration: valentinePassDurationMs,
    images: ["valentine/aircraft.png", "valentine/smoke.png"],
    throughHeader: true,
    draw: ([aircraft, smoke], dir, night) => (c,w,h,t,stage) =>
      drawValentine(c,w,h,t,dir < 0,night,{aircraft, smoke},stage),
  },
  santa: {
    duration: santaPassDurationMs, images: [],
    draw: (_, dir) => (c,w,h,t,stage) => drawSanta(c,w,h,t,dir,stage),
  },
};

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => img.decode ? img.decode().then(() => resolve(img), reject) : resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

type PassProps = Pick<Props, "aircraft" | "aircraftEligible" | "imageBase" | "night"> & {
  kind: HolidayPass; cadence: number; show: Show;
};

function HolidayFlight({kind, cadence, show, aircraft, aircraftEligible, imageBase, night}: PassProps) {
  const [loadedArt, setLoadedArt] = useState<{paths:readonly string[]; images:HTMLImageElement[]} | null>(null);
  const [active, setActive] = useState<{dir:Direction; length:number; images:HTMLImageElement[]; night:boolean} | null>(null);
  const [direction, setDirection] = useState<Direction>(1);
  // Load only the current holiday. Directional sheets are paired with their
  // own frame coordinates so a light change cannot swap art in mid-flight.
  const paths = useMemo(() => typeof show.images === "function"
    ? show.images(night,direction < 0) : show.images, [show,night,direction]);
  const images = loadedArt?.paths === paths ? loadedArt.images : null;
  const state = useRef({
    lastStart: null as number | null,
    departedAt: null as number | null, airborne: false,
  });
  useEffect(() => {
    let current = true, pending = false, loaded = false;
    let retry: number | undefined;
    const load = async (again = true) => {
      if (!current || pending || loaded) return;
      pending = true;
      try {
        const images = await Promise.all(paths.map(path => loadImage(`${imageBase}/assets/${path}`)));
        loaded = true;
        if (current) setLoadedArt({paths, images});
      } catch {
        if (current && again) retry = window.setTimeout(() => load(false), 5_000);
      } finally { pending = false; }
    };
    const online = () => { window.clearTimeout(retry); void load(); };
    void load();
    window.addEventListener("online", online);
    return () => {
      current = false;
      window.clearTimeout(retry);
      window.removeEventListener("online", online);
    };
  }, [imageBase, paths]);

  useEffect(() => {
    const s = state.current;
    if (aircraft) {
      s.airborne = true;
      s.departedAt = null;
      setActive(null);
      return;
    }
    if (s.airborne) {
      s.airborne = false;
      s.departedAt = document.hidden ? null : performance.now();
    }
    if (active || !images) return;
    const readyImages = images;
    let timer: number | undefined;
    function queue() {
      window.clearTimeout(timer);
      if (document.hidden) {
        s.departedAt = null;
        s.lastStart = null;
        return;
      }
      const now = performance.now();
      const due = nextPassAt(now, aircraftEligible, s.departedAt, s.lastStart, cadence);
      if (due === null) return;
      timer = window.setTimeout(() => {
        if (document.hidden) return;
        const start = performance.now();
        const late = Math.max(0, start - due);
        const length = playbackDuration(show.duration, aircraftEligible);
        // Never catch up on a suspended timer or squeeze a delayed start
        // into a gap that no longer fits before the next aircraft.
        if (late > 1400 || (aircraftEligible && late > 200)) {
          s.departedAt = s.lastStart = null;
          queue();
          return;
        }
        s.departedAt = null;
        s.lastStart = start;
        setActive({dir: direction, length, images:readyImages, night});
        setDirection(nextDirection(direction));
      }, Math.max(0, due - now));
    }
    queue();
    document.addEventListener("visibilitychange", queue);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", queue);
    };
  }, [aircraft, aircraftEligible, cadence, active, images, show, direction, night]);

  if (aircraft || !active) return null;
  const draw = show.draw(active.images,active.dir,typeof show.images === "function" ? active.night : night);
  return <HolidayCanvas foreground name={kind} throughHeader={show.throughHeader}
    direction={active.dir} duration={active.length} done={() => setActive(null)}
    paint={(c,w,h,t,stage) => draw(c,w,h,t * show.duration / active.length,stage)} />;
}

export default function HolidayDisplay(props: Props) {
  const { enabled, now, allowPasses, night } = props;
  if (!enabled) return null;
  const {pass,background} = holidayProgram(now);
  const show = allowPasses && pass ? shows[pass.kind] : undefined;
  const mode = background?.kind === "new-year" ? newYearFireworksMode(now,true,false) : "off";
  return <>
    {background?.kind === "july" && <NewYearFireworks mode="regular" night={night} year={null} />}
    {background?.kind === "new-year" && mode !== "off" &&
      <NewYearFireworks mode={mode} night={night} year={background.year} />}
    {pass && show && <HolidayFlight key={pass.kind} {...props} {...pass} show={show} />}
  </>;
}
