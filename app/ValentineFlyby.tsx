"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { valentinePassDurationMs as passDuration, valentineWaitMs } from "./valentineSeason";
import sequence from "./valentineAnimation.json";
import "./valentine-flyby.css";

type Direction = "ltr" | "rtl";
type Aircraft = { id: number; direction: Direction };
type Sprite = [number, number, number];
type Frame = [Sprite[], Sprite | null];
type Smoke = [number, number, number, number, number];
type Atlas = { aircraft: HTMLImageElement; smoke: HTMLImageElement };

const frames = sequence.frames as Frame[];
const smoke = sequence.smoke as Smoke[];
const alternate = (d: Direction): Direction => d === "ltr" ? "rtl" : "ltr";
const min = Math.min, max = Math.max;

export default function ValentineFlyby({ aircraft, aircraftEligible, enabled, imageBase, night }: {
  aircraft: Aircraft | null; aircraftEligible: boolean; enabled: boolean; imageBase: string; night: boolean;
}) {
  const previous = useRef<Aircraft | null>(null);
  const lastDirection = useRef<Direction | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [atlas, setAtlas] = useState<Atlas | null>(null);
  const [pass, setPass] = useState<Direction | null>(null);
  const nightRef = useRef(night);
  useEffect(() => { nightRef.current = night; }, [night]);

  useEffect(() => {
    if (!enabled) { setAtlas(null); return; }
    let cancelled = false;
    const load = (path: string) => new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = `${imageBase}/assets/valentine/${path}`;
    });
    Promise.all([load("aircraft.png"), load("smoke.png")]).then(([aircraft, smoke]) => {
      if (!cancelled) setAtlas({ aircraft, smoke });
    }).catch(() => { if (!cancelled) setAtlas(null); });
    return () => { cancelled = true; };
  }, [enabled, imageBase]);

  useEffect(() => {
    const departed = previous.current;
    previous.current = enabled ? aircraft : null;
    if (!enabled || aircraft) {
      setPass(null);
      if (!enabled) lastDirection.current = null;
      return;
    }
    if (!atlas || pass) return;
    let pending: number | undefined;
    const cancel = () => window.clearTimeout(pending);
    const regularWait = (continuing: boolean) => valentineWaitMs({ aircraftEligible, afterAircraft: false, continuing });
    const queue = (delay: number) => {
      cancel();
      if (document.hidden) return;
      const queuedAt = performance.now();
      pending = window.setTimeout(() => {
        if (document.hidden) return;
        if (performance.now() - queuedAt > delay + 1400) { queue(regularWait(false)); return; }
        const direction = alternate(lastDirection.current ?? departed?.direction ?? "rtl");
        lastDirection.current = direction;
        setPass(direction);
      }, delay);
    };
    const onVisibility = () => queue(regularWait(false));
    queue(departed ? valentineWaitMs({ aircraftEligible, afterAircraft: true, continuing: false }) : regularWait(lastDirection.current !== null));
    document.addEventListener("visibilitychange", onVisibility);
    return () => { cancel(); document.removeEventListener("visibilitychange", onVisibility); };
  }, [aircraft, aircraftEligible, enabled, atlas, pass]);

  useEffect(() => {
    if (!enabled || aircraft || !atlas || !pass) return;
    const el = canvas.current, ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const lane = el.parentElement;
    const header = el.closest(".display")?.querySelector(".burn-shift > header");
    const mirrored = pass === "rtl";
    let raf = 0, lastPaint = -Infinity;
    const start = performance.now();
    const stop = () => setPass(null);
    const hide = () => { if (document.hidden) stop(); };

    // The approved route uses a 720×405 reference viewport. Preserve the art aspect
    // ratio in portrait and use the full screen for left/right entrances and exits.
    const draw = (now: number) => {
      if (now - start >= passDuration || document.hidden) { stop(); return; }
      if (now - lastPaint >= 1000 / 30 - 1) {
        lastPaint = now;
        const w = max(1, el.clientWidth), h = max(1, el.clientHeight);
        const dpr = min(1.5, window.devicePixelRatio || 1);
        const bw = Math.round(w * dpr), bh = Math.round(h * dpr);
        if (el.width !== bw || el.height !== bh) { el.width = bw; el.height = bh; }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        const t = (now - start) / 1000;
        const kx = w / 720, k = min(kx, h / 405);
        const offset = w <= 700 && header && lane
          ? max(0, min(h - 225 * k, header.getBoundingClientRect().bottom - lane.getBoundingClientRect().top - 22 * k))
          : 0;
        const xAt = (x: number) => x * kx;
        const yAt = (y: number) => offset + y * k;
        const night = nightRef.current;
        const fade = max(0, min(1, (passDuration / 1000 - t) / 2.4));

        for (const [at, x, y, i, third] of smoke) {
          if (t < at + .075) continue;
          const age = t - at;
          const baseX = third && mirrored ? 720 - x : x;
          const driftX = (mirrored && third ? -1 : 1) * (age * 2.4 + Math.sin(i * 1.38 + age) * min(2.2, age * .55));
          const driftY = -age * .68 - Math.cos(i * .91 + age * .28) * min(2.6, age * .61);
          const size = max(7, (3.8 + min(6.1, age * .85)) * 2) * k;
          ctx.globalAlpha = max(.24, 1 - age * .105) * fade;
          ctx.drawImage(atlas.smoke, (i % 11) * 50, night ? 50 : 0, 50, 50,
            xAt(baseX + driftX) - size / 2, yAt(y + driftY) - size / 2, size, size);
        }
        ctx.globalAlpha = night ? .84 : 1;
        const [pair, third] = frames[min(frames.length - 1, Math.floor(t * sequence.fps))];
        const drawJet = ([x, y, index]: Sprite, reflect: boolean) => {
          const tile = sequence.tile, size = tile * k;
          const srcX = (index % sequence.columns) * tile, srcY = Math.floor(index / sequence.columns) * tile;
          ctx.save();
          ctx.translate(xAt(reflect ? 720 - x : x), yAt(y));
          if (reflect) ctx.scale(-1, 1);
          ctx.drawImage(atlas.aircraft, srcX, srcY, tile, tile, -size / 2, -size / 2, size, size);
          ctx.restore();
        };
        for (const jet of pair) drawJet(jet, false);
        if (third) drawJet(third, mirrored);
        ctx.globalAlpha = 1;
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    const deadline = window.setTimeout(stop, passDuration + 100);
    document.addEventListener("visibilitychange", hide);
    return () => { cancelAnimationFrame(raf); window.clearTimeout(deadline); document.removeEventListener("visibilitychange", hide); };
  }, [aircraft, enabled, atlas, pass]);

  if (!enabled || aircraft || !atlas || !pass) return null;
  const display = document.querySelector(".display");
  if (!display) return null;
  return createPortal(<i className="valentine-flight-layer" aria-hidden="true">
    <canvas className="valentine-flight-canvas" data-direction={pass} ref={canvas} />
  </i>, display);
}
