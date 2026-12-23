"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { stPatrickPassDurationMs as duration, stPatrickWaitMs, stPatrickPose, stPatrickRainbowProgress } from "./stPatrickSeason";
import "./st-patrick-flyby.css";

type Direction = "ltr" | "rtl";
type Aircraft = { id: number; direction: Direction };
const alternate = (d: Direction): Direction => d === "ltr" ? "rtl" : "ltr";
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const ease = (n: number) => { const x = clamp(n); return x * x * (3 - 2 * x); };
const colors = ["#a956e4","#4e71f6","#41baf4","#3ee672","#f4e44c","#ffa53f","#ef4b54"];
// Deterministic small clovers, not additional coin particles: original GIF supplies the toss.
const clovers = Array.from({ length: 15 }, (_, i) => ({
  x: 55 + (i * 71 % 116), y: 58 + (i * 41 % 180), size: 6 + (i * 7 % 10), phase: i * 1.83
}));

export default function StPatrickFlyby({ aircraft, aircraftEligible, enabled, cadence, imageBase, night }: {
  aircraft: Aircraft | null; aircraftEligible: boolean; enabled: boolean; cadence: number; imageBase: string; night: boolean;
}) {
  const previous = useRef<Aircraft | null>(null);
  const lastDirection = useRef<Direction | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [atlas, setAtlas] = useState<HTMLImageElement | null>(null);
  const [pass, setPass] = useState<Direction | null>(null);
  const nightRef = useRef(night);
  useEffect(() => { nightRef.current = night; }, [night]);
  useEffect(() => {
    if (!enabled) { setAtlas(null); return; }
    let cancelled = false;
    const img = new Image();
    img.onload = () => { if (!cancelled) setAtlas(img); };
    img.onerror = () => { if (!cancelled) setAtlas(null); };
    img.src = `${imageBase}/assets/st-patrick/leprechaun-atlas.webp`;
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
    let timeout: number | undefined;
    const cancel = () => window.clearTimeout(timeout);
    const regular = (continuing: boolean) => stPatrickWaitMs({ aircraftEligible, afterAircraft: false, continuing, cadence });
    const queue = (delay: number) => {
      cancel();
      if (document.hidden) return;
      const queuedAt = performance.now();
      timeout = window.setTimeout(() => {
        if (document.hidden) return;
        if (performance.now() - queuedAt > delay + 1400) { queue(regular(false)); return; }
        const direction = alternate(lastDirection.current ?? "rtl");
        lastDirection.current = direction;
        setPass(direction);
      }, delay);
    };
    const visible = () => queue(regular(false));
    queue(departed ? stPatrickWaitMs({ aircraftEligible, afterAircraft: true, continuing: false, cadence }) : regular(lastDirection.current !== null));
    document.addEventListener("visibilitychange", visible);
    return () => { cancel(); document.removeEventListener("visibilitychange", visible); };
  }, [aircraft, aircraftEligible, atlas, enabled, cadence, pass]);

  useEffect(() => {
    if (!enabled || aircraft || !atlas || !pass) return;
    const el = canvas.current, ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const start = performance.now(), mirrored = pass === "rtl";
    let raf = 0, lastPaint = -Infinity;
    const stop = () => setPass(null);
    const hide = () => { if (document.hidden) stop(); };
    function draw(now: number) {
      if (now - start >= duration || document.hidden) { stop(); return; }
      if (now - lastPaint >= 1000 / 60 - 1) {
        lastPaint = now;
        const w = Math.max(1, el!.clientWidth), h = Math.max(1, el!.clientHeight);
        const dp = Math.min(1.5, window.devicePixelRatio || 1);
        if (el!.width !== Math.round(w * dp) || el!.height !== Math.round(h * dp)) {
          el!.width = Math.round(w * dp); el!.height = Math.round(h * dp);
        }
        ctx!.setTransform(dp,0,0,dp,0,0);
        ctx!.clearRect(0,0,w,h);
        const t = (now - start) / 1000, kx = w / 720, k = Math.min(kx,h/405);
        // Keep the ground anchor proportional to viewport height and avoid stretched characters.
        const floor = h * (270 / 405), oy = floor - 270 * k;
        ctx!.save();
        if (mirrored) { ctx!.translate(w,0); ctx!.scale(-1,1); }
        const reveal = stPatrickRainbowProgress(t), fade = 1 - ease((t - 10.4) / 2.6);
        if (reveal > 0 && fade > 0) {
          ctx!.save(); ctx!.translate(392 * kx, floor);
          ctx!.scale(kx,k);
          ctx!.lineWidth = 4.2; ctx!.lineCap = "round";
          ctx!.globalAlpha = (nightRef.current ? .59 : .49) * fade;
          ctx!.shadowBlur = 2.6;
          for (const [i,c] of colors.entries()) {
            ctx!.strokeStyle = c; ctx!.shadowColor = c;
            const r = .922 + i * .016;
            ctx!.beginPath(); ctx!.ellipse(0,0,205*r,237*r,0,Math.PI,Math.PI + Math.PI*reveal); ctx!.stroke();
          }
          ctx!.restore();
        }
        const pose = stPatrickPose(t);
        if (t < 12.65) {
          // The exact source animation throws left. Reflect it relative to travel,
          // so the coins always fly toward the rainbow's center.
          const bob = pose.walking ? Math.abs(Math.sin(t * Math.PI * 6.3)) * 3 * k : 0;
          const fw=284, fh=183, sx=(pose.frame%8)*fw, sy=Math.floor(pose.frame/8)*fh;
          ctx!.save();ctx!.translate(pose.x*kx,floor-bob);ctx!.scale(-1,1);
          ctx!.drawImage(atlas!,sx,sy,fw,fh,-190*.65*k,-116*k,190*k,122*k);
          ctx!.restore();
        }
        clovers.forEach(({x,y,size,phase},i) => {
          const age = t - 5.65 - i*.08;
          if (age <= 0 || age >= 6.8) return;
          const alpha = clamp(age*2)*clamp((6.8-age)/1.2)*.68;
          ctx!.save();
          ctx!.translate((170+x+22*Math.sin(age*.6+phase))*kx,oy+(270-y+9*age)*k);
          ctx!.scale(k,k); ctx!.rotate(.35*Math.sin(age*1.5+phase));
          ctx!.globalAlpha=alpha;ctx!.strokeStyle="#398249";ctx!.lineWidth=1.2;
          ctx!.beginPath();ctx!.moveTo(0,0);ctx!.lineTo(size*.2,size*.6);ctx!.stroke();
          ctx!.fillStyle="#3bae54";
          for (const [lx,ly] of [[0,-.3],[-.27,.04],[.27,.04]]) {
            ctx!.beginPath();ctx!.ellipse(lx*size,ly*size,size*.23,size*.25,0,0,Math.PI*2);ctx!.fill();
          }
          ctx!.restore();
        });
        ctx!.restore();
      }
      raf = requestAnimationFrame(draw);
    }
    raf = requestAnimationFrame(draw);
    const end = window.setTimeout(stop,duration+100);
    document.addEventListener("visibilitychange",hide);
    return () => { cancelAnimationFrame(raf); window.clearTimeout(end); document.removeEventListener("visibilitychange",hide); };
  }, [aircraft, enabled, atlas, pass]);

  if (!enabled || aircraft || !atlas || !pass) return null;
  const display = document.querySelector(".display");
  if (!display) return null;
  return createPortal(<i className="st-patrick-layer" aria-hidden="true"><canvas className="st-patrick-canvas" data-direction={pass} ref={canvas}/></i>,display);
}
