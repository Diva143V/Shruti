import { useEffect, useRef, useState } from "react";
import { clamp, computeBookFrame } from "./bookScrollMath";

export function useBookScroll(enabled: boolean) {
  const story = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [chapter, setChapter] = useState("cover");
  const [showChapters, setShowChapters] = useState(true);

  useEffect(() => {
    const region = story.current;
    const scene = stage.current;
    if (!region || !scene) return;

    const sections = Array.from(region.querySelectorAll<HTMLElement>(".landing-chapter"));
    const supportsParallax = window.matchMedia("(pointer: fine)").matches;
    let frame: number | undefined;
    let start = 0;
    let travel = 1;
    let end = 1;
    let stops: number[] = [];
    let readingLine = 0;
    let current = 0;
    let target = 0;
    let pointerX = 0;
    let pointerY = 0;
    let targetPointerX = 0;
    let targetPointerY = 0;
    let last = 0;
    let active = -1;
    let railVisible: boolean | undefined;
    let idleTimer: number | undefined;

    const paint = (progress: number, px: number, py: number) => {
      const vars = computeBookFrame(progress, px, py);
      const style = scene.style;
      for (const [key, value] of Object.entries(vars)) {
        style.setProperty(key, value);
      }
    };

    const markActive = () => {
      scene.dataset.idle = "false";
      if (idleTimer !== undefined) window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        scene.dataset.idle = "true";
      }, 180);
    };

    function scheduleTick() {
      if (enabled && frame === undefined) {
        frame = requestAnimationFrame(tick);
      }
    }

    function tick(now: number) {
      frame = undefined;
      const scrollDiff = target - current;
      const pxDiff = targetPointerX - pointerX;
      const pyDiff = targetPointerY - pointerY;
      const elapsed = last ? Math.min(50, now - last) : 16;
      const scrollFactor = 1 - Math.exp(-elapsed / 82);
      const pointerFactor = 1 - Math.exp(-elapsed / 120);

      let keepRunning = false;
      if (Math.abs(scrollDiff) < 0.00045) {
        current = target;
      } else {
        current += scrollDiff * scrollFactor;
        keepRunning = true;
      }

      if (Math.abs(pxDiff) < 0.001) {
        pointerX = targetPointerX;
      } else {
        pointerX += pxDiff * pointerFactor;
        keepRunning = true;
      }

      if (Math.abs(pyDiff) < 0.001) {
        pointerY = targetPointerY;
      } else {
        pointerY += pyDiff * pointerFactor;
        keepRunning = true;
      }

      paint(current, pointerX, pointerY);

      if (keepRunning) {
        last = now;
        frame = requestAnimationFrame(tick);
      } else {
        last = 0;
      }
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
        setChapter(sections[next]?.id ?? "cover");
      }
      if (enabled) {
        markActive();
        scheduleTick();
      }
    }

    function onPointerMove(event: PointerEvent) {
      if (!supportsParallax || !enabled) return;
      const width = window.innerWidth || 1;
      const height = window.innerHeight || 1;
      targetPointerX = clamp((event.clientX / width) * 2 - 1, -1, 1);
      targetPointerY = clamp((event.clientY / height) * 2 - 1, -1, 1);
      scheduleTick();
    }

    function onPointerLeave() {
      if (!supportsParallax || !enabled) return;
      targetPointerX = 0;
      targetPointerY = 0;
      scheduleTick();
    }

    const measure = () => {
      const top = window.scrollY;
      const bounds = region.getBoundingClientRect();
      start = bounds.top + top;
      end = start + bounds.height;
      travel = Math.max(1, bounds.height - scene.clientHeight);
      stops = sections.map(section => section.getBoundingClientRect().top + top);
      readingLine = Math.min(scene.clientHeight * 0.48, 340);
      onScroll();
    };

    scene.dataset.idle = "true";
    measure();
    current = target;
    if (enabled) paint(current, pointerX, pointerY);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", measure);
    if (supportsParallax) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      document.documentElement.addEventListener("pointerleave", onPointerLeave);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(region);
    observer.observe(scene);

    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      if (idleTimer !== undefined) window.clearTimeout(idleTimer);
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", measure);
      if (supportsParallax) {
        window.removeEventListener("pointermove", onPointerMove);
        document.documentElement.removeEventListener("pointerleave", onPointerLeave);
      }
    };
  }, [enabled]);

  return { story, stage, chapter, showChapters };
}
