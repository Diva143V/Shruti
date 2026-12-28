export interface OrbitBookLayout {
  id: string;
  x: number;
  y: number;
  depth: number;
  phase: number;
  tilt: number;
  scale: number;
  drift: number;
}

function hashUnit(id: string, salt: number): number {
  let hash = salt >>> 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 33 + id.charCodeAt(i)) >>> 0;
  }
  return (hash % 1000) / 1000;
}

export function orbitBookSize(width: number): number {
  if (width < 390) return Math.max(40, Math.floor(width * 0.128));
  if (width < 640) return 54;
  if (width < 980) return 68;
  return 78;
}

export function orbitWorldSize(viewWidth: number, viewHeight: number): { width: number; height: number } {
  if (viewWidth < 760) {
    return { width: Math.max(viewWidth, 0), height: Math.max(viewHeight, 1080) };
  }
  return { width: viewWidth, height: viewHeight };
}

export function orbitCenter(width: number, height: number): { x: number; y: number } {
  const topInset = width < 760 ? 188 : 118;
  const bottomInset = width < 760 ? 56 : 36;
  return {
    x: width / 2,
    y: topInset + (height - topInset - bottomInset) / 2,
  };
}

export function layoutOrbitBooks(
  books: readonly { id: string }[],
  width: number,
  height: number
): OrbitBookLayout[] {
  if (books.length === 0 || width < 40 || height < 40) return [];

  const size = orbitBookSize(width);
  const topInset = width < 760 ? 188 : 118;
  const bottomInset = width < 760 ? 56 : 36;
  const { x: cx, y: cy } = orbitCenter(width, height);
  const pad = size * 1.35;
  const centerClear = Math.max(width < 760 ? 78 : 108, size * 1.7);
  const maxRx = Math.max(centerClear + size, width / 2 - pad);
  const maxRy = Math.max(centerClear + size * 0.4, (height - topInset - bottomInset) / 2 - size * 0.15);
  const innerCount = Math.max(1, Math.round(books.length * 0.36));

  const placed = books.map((book, index) => {
    const inner = index < innerCount;
    const ringIndex = inner ? index : index - innerCount;
    const ringCount = inner ? innerCount : Math.max(1, books.length - innerCount);
    const angle =
      (ringIndex / ringCount) * Math.PI * 2 - Math.PI / 2 + (inner ? 0 : Math.PI / ringCount);
    const radiusX = inner ? maxRx * 0.5 : maxRx * 0.82;
    const radiusY = inner ? maxRy * 0.48 : maxRy * 0.8;
    const depth = inner ? 0.62 + hashUnit(book.id, 17) * 0.3 : 0.34 + hashUnit(book.id, 17) * 0.36;
    const neat = hashUnit(book.id, 5) > 0.72;
    return {
      id: book.id,
      x: Math.min(width - pad, Math.max(pad, cx + Math.cos(angle) * radiusX)),
      y: Math.min(height - bottomInset - size * 0.4, Math.max(topInset + size * 0.3, cy + Math.sin(angle) * radiusY)),
      depth,
      phase: hashUnit(book.id, 41) * Math.PI * 2,
      tilt: neat ? -12 : -26 + hashUnit(book.id, 9) * 10,
      scale: 0.94 + depth * 0.1,
      drift: neat ? 4 : 6 + hashUnit(book.id, 23) * 5,
    };
  });

  return separateOrbitBooks(placed, width, height, size, cx, cy, topInset, bottomInset);
}

function separateOrbitBooks(
  items: OrbitBookLayout[],
  width: number,
  height: number,
  size: number,
  cx: number,
  cy: number,
  topInset: number,
  bottomInset: number
): OrbitBookLayout[] {
  const placed = items.map((item) => ({ ...item }));
  const minDist = size * 1.12;
  const pad = size * 0.72;
  const centerClear = Math.max(width < 760 ? 86 : 112, size * 1.8);

  for (let step = 0; step < 48; step += 1) {
    for (let i = 0; i < placed.length; i += 1) {
      for (let j = i + 1; j < placed.length; j += 1) {
        const a = placed[i];
        const b = placed[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist = Math.hypot(dx, dy);
        if (dist < 0.01) {
          dx = 1;
          dy = 0;
          dist = 1;
        }
        if (dist >= minDist) continue;
        const push = (minDist - dist) / 2;
        const nx = dx / dist;
        const ny = dy / dist;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }

    for (const item of placed) {
      const dx = item.x - cx;
      const dy = item.y - cy;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist < centerClear) {
        item.x = cx + (dx / dist) * centerClear;
        item.y = cy + (dy / dist) * centerClear;
      }
      item.x = Math.min(width - pad, Math.max(pad, item.x));
      item.y = Math.min(height - bottomInset - size * 0.35, Math.max(topInset + size * 0.35, item.y));
    }
  }

  return placed;
}

const TAU = Math.PI * 2;
const ORBIT_SAMPLES = 128;

interface OrbitTrack {
  rx: number;
  ry: number;
  period: number;
  angles: number[];
}

export function createOrbitTracks(width: number, height: number): OrbitTrack[] {
  if (width < 40 || height < 40) return [];
  const narrow = width < 760;
  const center = orbitCenter(width, height);
  const size = orbitBookSize(width);
  const rx = Math.max(48, width / 2 - size * 0.76);
  const ry = Math.max(48, center.y - (narrow ? 218 : 144) - size * 0.52);
  const ratios = narrow ? [0.52, 1] : [0.42, 0.7, 1];
  return ratios.map((ratio, index) => {
    const track = { rx: ratio * rx, ry: ratio * ry, period: 66 + index * 24, angles: [] as number[] };
    const cumulative = [0];
    for (let i = 1; i <= ORBIT_SAMPLES; i++) {
      const angle = (i - 0.5) * TAU / ORBIT_SAMPLES;
      cumulative[i] = cumulative[i - 1] + Math.hypot(track.rx * Math.sin(angle), track.ry * Math.cos(angle));
    }
    let segment = 1;
    for (let i = 0; i <= ORBIT_SAMPLES; i++) {
      const distance = cumulative[ORBIT_SAMPLES] * i / ORBIT_SAMPLES;
      while (segment < ORBIT_SAMPLES && cumulative[segment] < distance) segment++;
      const blend = (distance - cumulative[segment - 1]) / (cumulative[segment] - cumulative[segment - 1]);
      track.angles.push((segment - 1 + blend) * TAU / ORBIT_SAMPLES);
    }
    return track;
  });
}

export function sampleOrbit(track: OrbitTrack, progress: number) {
  const offset = (progress - Math.floor(progress)) * ORBIT_SAMPLES;
  const index = Math.floor(offset);
  const mix = offset - index;
  const angle = track.angles[index] + (track.angles[index + 1] - track.angles[index]) * mix;
  return { x: track.rx * Math.cos(angle), y: track.ry * Math.sin(angle), depth: Math.sin(angle) };
}

export function assignOrbits(count: number, tracks: readonly OrbitTrack[]) {
  if (!tracks.length || count === 0) return [];
  const weights = tracks.map(({ rx, ry }) => Math.hypot(rx, ry));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let filled = 0;
  let weightSum = 0;
  return tracks.flatMap((track, ring) => {
    weightSum += weights[ring];
    const next = Math.round(count * weightSum / total);
    const slots = next - filled;
    filled = next;
    return Array.from({ length: slots }, (_, i) => ({
      track,
      phase: (i + (ring % 2 ? 0.42 : 0.12)) / slots,
    }));
  });
}

export const READER_PAGE_CYCLE = 3.05;
export const READER_SPARK_DELAYS = [0.42, 0.52, 0.73, 0.84, 1.02, 1.14] as const;
export const READER_SPARK_DURATION = 1.52;

export function sampleReaderPage(time: number) {
  const phase = time % READER_PAGE_CYCLE;
  const progress = Math.min(1, Math.max(0, (phase - 0.18) / 1.22));
  const turn = progress * progress * (3 - 2 * progress);
  return {
    angle: turn === 0 ? 0 : -180 * turn,
    shine: Math.sin(Math.PI * turn),
    visibility: Math.min(1, phase / 0.16, (READER_PAGE_CYCLE - phase) / 0.32),
  };
}

export function sampleReaderSpark(start: { x: number; y: number }, target: { x: number; y: number }, progress: number, bend: number) {
  const t = Math.min(1, Math.max(0, progress));
  const travel = t * t * (3 - 2 * t);
  const dx = target.x - start.x;
  const dy = target.y - start.y;
  const arc = Math.sin(Math.PI * travel) * bend;
  const opacity = Math.min(1, t * 9, (1 - t) * 5);
  return {
    x: start.x + dx * travel - dy * arc,
    y: start.y + dy * travel + dx * arc,
    opacity,
    scale: 0.54 + 0.46 * Math.sin(Math.PI * t),
  };
}
