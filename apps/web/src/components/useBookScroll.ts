import { useEffect, useRef, useState } from "react";

const clamp = (value: number) => Math.max(0, Math.min(1, value));

function ease(value: number, start: number, end: number) {
  const t = clamp((value - start) / (end - start));
  return t * t * (3 - 2 * t);
}

export function useBookScroll(enabled: boolean) {
  const story = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [chapter, setChapter] = useState(0);
  const [showChapters, setShowChapters] = useState(true);

  useEffect(() => {
    const region = story.current;
    const scene = stage.current;
    if (!region || !scene) return;

    const sections = Array.from(region.querySelectorAll<HTMLElement>(".landing-chapter"));
    let frame: number | undefined;
    let start = 0;
    let travel = 1;
    let end = 1;
    let stops: number[] = [];
    let readingLine = 0;
    let current = 0;
    let target = 0;
    let last = 0;
    let active = -1;
    let railVisible: boolean | undefined;

    const paint = (progress: number) => {
      const opened = ease(progress, .05, .44);
      const firstLeaf = ease(progress, .16, .51);
      const lastLeaf = ease(progress, .57, .82);
      const centered = ease(progress, .15, .5);
      const finale = ease(progress, .63, .98);
      const burst = ease(progress, .55, .61) * (1 - ease(progress, .69, .8));
      const light = ease(progress, .23, .49) * (1 - ease(progress, .66, .89));
      const style = scene.style;
      style.setProperty("--book-cover-angle", `${-180 * opened}deg`);
      style.setProperty("--book-leaf-angle", `${-180 * firstLeaf}deg`);
      style.setProperty("--book-last-angle", `${-180 * lastLeaf}deg`);
      style.setProperty("--intro-page-shade", String(Math.sin(firstLeaf * Math.PI)));
      style.setProperty("--last-page-shade", String(Math.sin(lastLeaf * Math.PI)));
      style.setProperty("--ribbon-sway", `${Math.sin(opened * Math.PI) * -22 - 5}deg`);
      style.setProperty("--book-mobile-shift", `${-24 * (1 - centered)}%`);
      style.setProperty("--book-shift", `${15 * (1 - centered) - 22 * finale}%`);
      style.setProperty("--book-tilt", `${8 + 4 * opened + 5 * finale}deg`);
      style.setProperty("--book-roll", `${-3 + 3 * opened - 5 * finale}deg`);
      style.setProperty("--book-scale", String(.86 + .16 * opened - .26 * finale));
      style.setProperty("--book-glow", String(.48 + .44 * opened));
      style.setProperty("--reading-light", light.toFixed(3));
      style.setProperty("--paper-burst", burst.toFixed(3));
      style.setProperty("--paper-drift", `${(progress - .63) * 230}vw`);
      style.setProperty("--scene-turn", `${progress * 35 - 17}deg`);
    };

    function tick(now: number) {
      frame = undefined;
      const remaining = target - current;
      // Ease only the artwork. Scrolling, focusing, and following links stay native.
      if (Math.abs(remaining) < .00045) {
        current = target;
      } else {
        const elapsed = last ? Math.min(50, now - last) : 16;
        current += remaining * (1 - Math.exp(-elapsed / 82));
        frame = requestAnimationFrame(tick);
      }
      last = frame === undefined ? 0 : now;
      paint(current);
    }

    function onScroll() {
      const top = window.scrollY;
      target = clamp((top - start) / travel);
      const visible = top + readingLine < end;
      if (visible !== railVisible) {
        railVisible = visible;
        setShowChapters(visible);
      }
      const upcoming = stops.findIndex(stop => stop > top + readingLine);
      const next = upcoming === -1 ? stops.length - 1 : Math.max(0, upcoming - 1);
      if (active !== next) {
        active = next;
        setChapter(next);
      }
      if (enabled && frame === undefined && current !== target) {
        frame = requestAnimationFrame(tick);
      }
    }

    const measure = () => {
      const top = window.scrollY;
      const bounds = region.getBoundingClientRect();
      start = bounds.top + top;
      end = start + bounds.height;
      travel = Math.max(1, bounds.height - scene.clientHeight);
      stops = sections.map(section => section.getBoundingClientRect().top + top);
      readingLine = Math.min(scene.clientHeight * .48, 340);
      onScroll();
    };

    measure();
    current = target;
    if (enabled) paint(current);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", measure);
    const observer = new ResizeObserver(measure);
    observer.observe(region);
    observer.observe(scene);

    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", measure);
    };
  }, [enabled]);

  return { story, stage, chapter, showChapters };
}
