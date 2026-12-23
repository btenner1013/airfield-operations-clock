"use client";
import { useLayoutEffect, useRef } from "react";
import { holidayBounds, type HolidayStage } from "./holidayPlacement";

export type Paint = (c: CanvasRenderingContext2D, w: number, h: number, t: number, stage: HolidayStage) => void;
type Props = { paint: Paint; name: string; duration?: number; done?: () => void; foreground?: boolean; throughHeader?: boolean; direction?: number };

// All artwork, including falling objects, is confined to this backing store.
// No opaque overlay and no changes to the instrument layout or hit testing.
export default function HolidayCanvas({ paint, name, duration = Infinity, done, foreground = false, throughHeader = false, direction }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const current = useRef({ paint, done });
  useLayoutEffect(() => { current.current = { paint, done }; });
  useLayoutEffect(() => {
    const el = canvas.current, c = el?.getContext("2d");
    const screen = el?.closest(".display");
    const header = screen?.querySelector(".burn-shift > header");
    const info = screen?.querySelector(".burn-shift > .info");
    if (!el || !c || !screen || !header || !info) return;
    const time = screen.querySelector(".local time");
    const date = screen.querySelector(".local .clock-foot");
    const zulu = screen.querySelector(".zulu time");
    const zuluFoot = screen.querySelector(".zulu .clock-foot");
    const labels = [...header.querySelectorAll(".brand, .runway-placement")];
    let stage: HolidayStage = { headroom: 0, clockTop: 0, obstacles: [] };
    let area: ReturnType<typeof holidayBounds> = null;
    let id = 0, start = performance.now(), last = -Infinity, finished = false;
    const paintFrame = (now: number) => {
      if (!area || finished || document.hidden) return;
      const ms = Math.max(0, now - start);
      if (ms >= duration) return;
      last = now;
      const {width, height} = area;
      c.clearRect(0, -stage.headroom, width, height + stage.headroom);
      c.save();
      current.current.paint(c, width, height, ms / 1000, stage);
      c.restore();
    };
    const size = () => {
      const bounds = screen.getBoundingClientRect();
      // A short phone can scroll before the information block comes into
      // view. Keep the ground visible even at the top of that page.
      const viewport = window.visualViewport;
      const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
      const next = holidayBounds(screen.clientWidth, header.getBoundingClientRect().bottom - bounds.top,
        Math.min(bottom, info.getBoundingClientRect().top) - bounds.top);
      area = next;
      el.hidden = !area;
      if (!area) return;
      // Keep flight paths and the flag in their original coordinate system.
      // Negative y is the sky behind the header. The lower edge never moves.
      const headroom = throughHeader ? area.top : 0;
      const fullHeight = area.height + headroom;
      const origin = bounds.top + area.top;
      const lt = time?.getBoundingClientRect(), foot = date?.getBoundingClientRect(), zt = zulu?.getBoundingClientRect();
      stage = {
        headroom,
        clockTop: lt ? lt.top - bounds.top : area.top,
        clockBottom: lt ? lt.bottom - bounds.top : undefined,
        zuluFootBottom: zuluFoot ? zuluFoot.getBoundingClientRect().bottom - origin : undefined,
        stacked: lt && foot && zt && zt.top >= lt.bottom ? {
          localBottom: lt.bottom - origin, dateTop: foot.top - origin, dateBottom: foot.bottom - origin,
          zuluTop: zt.top - origin, zuluBottom: zt.bottom - origin,
        } : undefined,
        obstacles: labels.map(label => {
          const box = label.getBoundingClientRect();
          return {left: box.left - bounds.left, right: box.right - bounds.left, bottom: box.bottom - bounds.top};
        }),
      };
      const dp = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(4500000 / (area.width * fullHeight)));
      el.style.height = fullHeight + "px";
      el.style.top = area.top - headroom + "px";
      const bw = Math.round(area.width * dp), bh = Math.round(fullHeight * dp);
      const changed = el.width !== bw || el.height !== bh;
      if (changed) { el.width = bw; el.height = bh; }
      c.setTransform(bw / area.width, 0, 0, bh / fullHeight, 0, headroom * bh / fullHeight);
      // Changing the backing store clears every pixel. Repaint before the
      // browser composites this resize, without creating a second RAF loop.
      if (changed) paintFrame(performance.now());
    };
    const render = (now: number) => {
      if (document.hidden || finished) return;
      const ms = Math.max(0, now - start);
      if (ms >= duration) {
        finished = true;
        if (area) c.clearRect(0, -stage.headroom, area.width, area.height + stage.headroom);
        current.current.done?.();
        return;
      }
      if (now - last >= 1000 / (Number.isFinite(duration) ? 60 : 30) - 1) paintFrame(now);
      id = requestAnimationFrame(render);
    };
    const visible = () => {
      cancelAnimationFrame(id);
      if (document.hidden) {
        if (area) c.clearRect(0, -stage.headroom, area.width, area.height + stage.headroom);
        if (Number.isFinite(duration)) { finished = true; current.current.done?.(); }
      } else if (!finished) {
        start = performance.now();
        size();
        id = requestAnimationFrame(render);
      }
    };
    const observer = new ResizeObserver(size);
    for (const box of [screen, header, info, screen.querySelector(".clocks"), time, date, zulu, zuluFoot, ...labels]) if (box) observer.observe(box);
    window.addEventListener("resize", size);
    window.addEventListener("scroll", size, {passive:true, capture:true});
    window.visualViewport?.addEventListener("resize", size);
    document.addEventListener("visibilitychange", visible);
    size();
    id = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(id);
      observer.disconnect();
      window.removeEventListener("resize", size);
      window.removeEventListener("scroll", size, true);
      window.visualViewport?.removeEventListener("resize", size);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [duration, throughHeader]);
  return <canvas ref={canvas} aria-hidden="true" data-holiday={name}
    data-direction={direction ? direction === 1 ? "ltr" : "rtl" : undefined}
    style={{ position: "absolute", left: 0, width: "100%", pointerEvents: "none",
      zIndex: -1, opacity: foreground ? 1 : .96 }} />;
}
