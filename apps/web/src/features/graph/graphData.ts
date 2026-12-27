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
  if (width < 640) return 54;
  if (width < 980) return 68;
  return 78;
}

export function orbitWorldSize(viewWidth: number, viewHeight: number): { width: number; height: number } {
  if (viewWidth < 760) {
    return { width: Math.max(viewWidth, 390), height: Math.max(viewHeight, 1080) };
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
