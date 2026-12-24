/** Topographic lines from smooth noise: the home backdrop, and the ground when street tiles cannot load. */
function noise(seed: number) {
  const hash = (x: number, y: number) => {
    const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const at = (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), u = smooth(x - xi), v = smooth(y - yi);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  return (x: number, y: number) => at(x, y) * 0.68 + at(x * 2.1 + 9, y * 2.1 + 4) * 0.24 + at(x * 4.3, y * 4.3 + 7) * 0.08;
}

type P = [number, number];
export interface Contour {
  level: number;
  points: P[];
}

/** Marching squares over cols × rows cells; coordinates come back in cell units. */
export function contours(cols: number, rows: number, o: { seed?: number; scale?: number; levels?: number } = {}): Contour[] {
  const f = noise(o.seed ?? 3);
  const scale = o.scale ?? 0.09;
  const levels = o.levels ?? 12;
  const v = Array.from({ length: rows + 1 }, (_, y) => Array.from({ length: cols + 1 }, (_, x) => f(x * scale, y * scale)));
  const out: Contour[] = [];
  for (let l = 1; l < levels; l++) {
    const iso = 0.12 + (l / levels) * 0.76;
    const segs: [P, P][] = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const [a, b, c, d] = [v[y][x], v[y][x + 1], v[y + 1][x + 1], v[y + 1][x]];
        const k = (p: number, q: number) => (iso - p) / (q - p);
        const e: P[] = [];
        if (a > iso !== b > iso) e.push([x + k(a, b), y]);
        if (b > iso !== c > iso) e.push([x + 1, y + k(b, c)]);
        if (d > iso !== c > iso) e.push([x + k(d, c), y + 1]);
        if (a > iso !== d > iso) e.push([x, y + k(a, d)]);
        for (let i = 0; i + 1 < e.length; i += 2) segs.push([e[i], e[i + 1]]);
      }
    }
    out.push(...join(segs).map((points) => ({ level: l, points })));
  }
  return out;
}

function join(segs: [P, P][]): P[][] {
  const key = (p: P) => `${p[0].toFixed(4)},${p[1].toFixed(4)}`;
  const ends = new Map<string, Set<number>>();
  segs.forEach((s, i) => s.forEach((p) => {
    const k = key(p);
    if (!ends.has(k)) ends.set(k, new Set());
    ends.get(k)!.add(i);
  }));
  const used = new Set<number>();
  const grow = (line: P[]) => {
    for (;;) {
      const tail = line[line.length - 1];
      const i = [...(ends.get(key(tail)) ?? [])].find((n) => !used.has(n));
      if (i === undefined) return line;
      used.add(i);
      line.push(key(segs[i][0]) === key(tail) ? segs[i][1] : segs[i][0]);
    }
  };
  const lines: P[][] = [];
  segs.forEach((s, i) => {
    if (used.has(i)) return;
    used.add(i);
    lines.push(grow(grow([s[0], s[1]]).reverse()));
  });
  return lines.filter((l) => l.length > 3);
}
