/* Animated drill diagrams.
   A diagram is a list of steps over a court. Step 0 is the starting setup; every next step says
   where each piece ends up, who has the ball, and optionally a curve (via), screens and a shot.
   Movement arrows, dribbles and passes are derived from the difference between two steps, so the
   editor only has to drag pieces and pick the ball holder.

   Coordinates are metres. Half court: x 0–15 (sideline to sideline), y 0–14 from our baseline.
   Full court: x 0–15, y 0–28 (our basket near y = 0, the other near y = 28). */

import { RIM } from "./court";

export type PieceKind = "o" | "x" | "c" | "cone";
export type Pt = [number, number];

export interface DPiece { id: string; kind: PieceKind; label?: string }

export interface DStep {
  pos: Record<string, Pt>;
  /** who holds the ball at the end of this step (a change from the previous step = a pass) — older, one-ball form */
  ball?: string | null;
  /** everyone holding a ball at the end of this step (several balls). Wins over `ball`. */
  balls?: string[];
  /** explicit passes [from, to] when it isn't obvious who passed to whom */
  passes?: [string, string][];
  /** who shoots during this step (several balls); `shot: true` = the single holder shoots */
  shots?: string[];
  /** passing options shown at this moment (the reads): [from, to] */
  options?: [string, string][];
  /** control point of a curved movement into this step */
  via?: Record<string, Pt>;
  /** pieces that set a screen at the end of this step */
  screen?: string[];
  /** the ball holder of the previous step shoots during this step */
  shot?: boolean;
  /** short coaching cue shown while this step plays */
  note?: string;
  /** duration of the movement into this step, ms */
  ms?: number;
}

/** An alternative continuation: after main step `from`, play these steps instead. */
export interface DBranch { id: string; name: string; from: number; steps: DStep[] }

export interface DrillDiagram {
  v: 1; court: "half" | "full"; pieces: DPiece[]; steps: DStep[];
  /** alternatives (e.g. curl cut / blast cut after an off-ball screen) */
  branches?: DBranch[];
  /** name of the main line when there are branches (e.g. "A — Curl Cut") */
  mainName?: string;
}

export const COURT_LEN = { half: 14, full: 28 } as const;
export const COURT_WID = 15;
export const DEFAULT_MS = 1300;
export const PAUSE_MS = 450;

/** Rims of the court (the far one only on a full court). */
export const rims = (court: DrillDiagram["court"]): Pt[] =>
  court === "full" ? [[RIM.x, RIM.y], [RIM.x, 28 - RIM.y]] : [[RIM.x, RIM.y]];

/** Nearest rim to a point (where a shot goes). */
export function rimFor(court: DrillDiagram["court"], p: Pt): Pt {
  const rs = rims(court);
  return rs.reduce((a, b) => (Math.hypot(b[0] - p[0], b[1] - p[1]) < Math.hypot(a[0] - p[0], a[1] - p[1]) ? b : a));
}

export const posAt = (d: DrillDiagram, step: number, id: string): Pt | undefined => {
  for (let i = Math.min(step, d.steps.length - 1); i >= 0; i--) { const p = d.steps[i].pos[id]; if (p) return p; }
  return undefined;
};
/** Everyone holding a ball at the end of `step`. */
export const ballsAt = (d: DrillDiagram, step: number): string[] => {
  for (let i = Math.min(step, d.steps.length - 1); i >= 0; i--) {
    const st = d.steps[i];
    if (st.balls) return st.balls;
    if (st.ball !== undefined) return st.ball ? [st.ball] : [];
  }
  return [];
};
/** The (first) ball holder — kept for the one-ball callers. */
export const ballAt = (d: DrillDiagram, step: number): string | null => ballsAt(d, step)[0] ?? null;

/** Point on the (possibly curved) path from a to b at t ∈ [0,1]. */
export function along(a: Pt, b: Pt, t: number, via?: Pt): Pt {
  if (!via) return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const u = 1 - t;
  return [u * u * a[0] + 2 * u * t * via[0] + t * t * b[0], u * u * a[1] + 2 * u * t * via[1] + t * t * b[1]];
}

export const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

export interface Move { id: string; from: Pt; to: Pt; via?: Pt; dribble: boolean }
export interface Transition {
  moves: Move[];
  passes: { from: string; to: string }[];
  shots: { from: string }[];
  screens: string[];
  /** @deprecated first pass / shot (one-ball callers) */
  pass?: { from: string; to: string };
  shot?: { from: string };
}

/** Who shoots during step i. */
export function shootersAt(d: DrillDiagram, i: number): string[] {
  const s = d.steps[i];
  if (!s || i === 0) return [];
  const before = ballsAt(d, i - 1);
  if (s.shots) return s.shots.filter((x) => before.includes(x));
  return s.shot && before.length ? [before[0]] : [];
}

/** Passes of step i: explicit ones, else each new holder gets it from the nearest player who lost a ball. */
export function passesAt(d: DrillDiagram, i: number): { from: string; to: string }[] {
  if (i === 0) return [];
  const s = d.steps[i];
  const before = ballsAt(d, i - 1), after = ballsAt(d, i);
  const shooters = shootersAt(d, i);
  if (s?.passes) return s.passes.filter(([a, b]) => before.includes(a) && after.includes(b)).map(([from, to]) => ({ from, to }));
  const lost = before.filter((x) => !after.includes(x) && !shooters.includes(x));
  const gained = after.filter((x) => !before.includes(x));
  const out: { from: string; to: string }[] = [];
  const free = [...lost];
  for (const g of gained) {
    if (!free.length) break;
    const gp = posAt(d, i, g);
    let best = 0, bd = Infinity;
    free.forEach((f, k) => { const fp = posAt(d, i - 1, f); const dd = fp && gp ? Math.hypot(fp[0] - gp[0], fp[1] - gp[1]) : 99; if (dd < bd) { bd = dd; best = k; } });
    out.push({ from: free[best], to: g });
    free.splice(best, 1);
  }
  return out;
}

/** What happens between step i-1 and step i. */
export function transition(d: DrillDiagram, i: number): Transition {
  const prev = i - 1;
  const before = ballsAt(d, prev), after = ballsAt(d, i);
  const s = d.steps[i];
  const moves: Move[] = [];
  for (const p of d.pieces) {
    const a = posAt(d, prev, p.id), b = posAt(d, i, p.id);
    if (!a || !b) continue;
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05) continue;
    moves.push({ id: p.id, from: a, to: b, via: s?.via?.[p.id], dribble: before.includes(p.id) && after.includes(p.id) });
  }
  const shots = shootersAt(d, i).map((from) => ({ from }));
  const passes = passesAt(d, i);
  return { moves, passes, shots, screens: s?.screen ?? [], pass: passes[0], shot: shots[0] };
}

/** Positions of every piece and of every ball at time t (0–1) of the move into step i. */
export function frameAt(d: DrillDiagram, i: number, t: number): { pos: Record<string, Pt>; balls: Pt[]; ball: Pt | null } {
  const pos: Record<string, Pt> = {};
  if (i <= 0) {
    for (const p of d.pieces) { const q = posAt(d, 0, p.id); if (q) pos[p.id] = q; }
    const balls = ballsAt(d, 0).map((h) => pos[h]).filter(Boolean);
    return { pos, balls, ball: balls[0] ?? null };
  }
  const k = ease(t);
  for (const p of d.pieces) {
    const a = posAt(d, i - 1, p.id), b = posAt(d, i, p.id);
    if (a && b) pos[p.id] = along(a, b, k, d.steps[i].via?.[p.id]);
  }
  const tr = transition(d, i);
  const balls: Pt[] = [];
  const busy = new Set<string>();
  for (const sh of tr.shots) {
    busy.add(sh.from);
    const from = pos[sh.from];
    if (!from || k >= 0.999) continue;
    const rim = rimFor(d.court, from);
    // the shooter finishes the movement, then the ball flies to the rim
    balls.push(k < 0.45 ? from : along(from, rim, (k - 0.45) / 0.55));
  }
  for (const ps of tr.passes) {
    busy.add(ps.from); busy.add(ps.to);
    const a = pos[ps.from], b = pos[ps.to];
    if (a && b) balls.push(along(a, b, k));
  }
  for (const h of ballsAt(d, i - 1)) if (!busy.has(h) && ballsAt(d, i).includes(h) && pos[h]) balls.push(pos[h]);
  // a ball that appears without a pass (e.g. a new ball from the coach) shows at the end
  if (k >= 0.999) for (const h of ballsAt(d, i)) if (!busy.has(h) && !ballsAt(d, i - 1).includes(h) && pos[h]) balls.push(pos[h]);
  return { pos, balls, ball: balls[0] ?? null };
}

/* ---------- branches ---------- */

export interface Line { key: string; name: string; from: number; d: DrillDiagram }

/** The diagram as one straight line: the main line, or main steps 0..from + a branch. */
export function lineDiagram(d: DrillDiagram, key = "main"): DrillDiagram {
  const b = key === "main" ? undefined : d.branches?.find((x) => x.id === key);
  const base = { v: 1 as const, court: d.court, pieces: d.pieces };
  if (!b) return { ...base, steps: d.steps };
  return { ...base, steps: [...d.steps.slice(0, b.from + 1), ...b.steps] };
}

/** Every line that can be played. The main line comes first; a branch is named "B — …". */
export function lines(d: DrillDiagram): Line[] {
  const out: Line[] = [{ key: "main", name: d.mainName ?? "", from: 0, d: lineDiagram(d) }];
  for (const b of d.branches ?? []) out.push({ key: b.id, name: b.name, from: b.from, d: lineDiagram(d, b.id) });
  return out;
}

/** Branches that start after main step `step` (a decision point). */
export const forksAt = (d: DrillDiagram, step: number) => (d.branches ?? []).filter((b) => b.from === step);

/** Apply a change made on a line's flattened copy back into the diagram. */
export function writeLine(d: DrillDiagram, key: string, flat: DrillDiagram): DrillDiagram {
  const x: DrillDiagram = { ...d, court: flat.court, pieces: flat.pieces };
  if (key === "main") return { ...x, steps: flat.steps };
  const b = d.branches?.find((y) => y.id === key);
  if (!b) return x;
  return {
    ...x,
    steps: [...flat.steps.slice(0, b.from + 1), ...d.steps.slice(b.from + 1)],
    branches: d.branches!.map((y) => (y.id === key ? { ...y, steps: flat.steps.slice(b.from + 1) } : y)),
  };
}

export const newId = () => Math.random().toString(36).slice(2, 8);

/** Default label for a new piece: O1…O5, X1…X5, T (coach). */
export function nextLabel(d: DrillDiagram, kind: PieceKind): string | undefined {
  if (kind === "cone") return undefined;
  if (kind === "c") return "T";
  const used = new Set(d.pieces.filter((p) => p.kind === kind).map((p) => p.label));
  for (let n = 1; n < 20; n++) if (!used.has(String(n))) return String(n);
  return undefined;
}

export const emptyDiagram = (court: DrillDiagram["court"] = "half"): DrillDiagram => ({ v: 1, court, pieces: [], steps: [{ pos: {}, ball: null }] });

/** Guards against malformed data coming from sync or an imported file. */
export function isDiagram(x: unknown): x is DrillDiagram {
  const d = x as DrillDiagram;
  return !!d && d.v === 1 && (d.court === "half" || d.court === "full") && Array.isArray(d.pieces) && Array.isArray(d.steps) && d.steps.length > 0;
}

/* ---------- authoring helpers (used by the example library) ---------- */

type SpecPos = Pt | [number, number, "~", number, number];
type Spec = Record<string, SpecPos | string | boolean | number | string[] | [string, string][] | null | undefined>;

/** Compact way to write a diagram: pieces "o1", "x2", "c", "k1" (cone) and steps as position maps.
 *  A position may carry a curve control point: [x, y, "~", vx, vy]. */
export function build(court: DrillDiagram["court"], steps: (Spec & { _ball?: string | null; _balls?: string[]; _shot?: boolean; _shots?: string[]; _opts?: [string, string][]; _screen?: string[]; _note?: string; _ms?: number })[]): DrillDiagram {
  const ids = new Set<string>();
  for (const s of steps) for (const k of Object.keys(s)) if (!k.startsWith("_")) ids.add(k);
  const pieces: DPiece[] = [...ids].map((id) => {
    const kind: PieceKind = id[0] === "o" ? "o" : id[0] === "x" ? "x" : id[0] === "c" ? "c" : "cone";
    return { id, kind, label: kind === "o" || kind === "x" ? id.slice(1) : kind === "c" ? "T" : undefined };
  });
  const out: DStep[] = steps.map((s) => {
    const st: DStep = { pos: {} };
    for (const [k, v] of Object.entries(s)) {
      if (k.startsWith("_")) continue;
      const p = v as SpecPos;
      st.pos[k] = [p[0], p[1]];
      if (p.length === 5) (st.via ??= {})[k] = [p[3], p[4]];
    }
    if (s._ball !== undefined) st.ball = s._ball;
    if (s._balls) st.balls = s._balls;
    if (s._shot) st.shot = true;
    if (s._shots) st.shots = s._shots;
    if (s._opts) st.options = s._opts;
    if (s._screen) st.screen = s._screen;
    if (s._note) st.note = s._note;
    if (s._ms) st.ms = s._ms;
    return st;
  });
  return { v: 1, court, pieces, steps: out };
}

/** Example with branches: `main` holds the common part (and option A), each branch continues after `from`. */
export function withBranches(main: DrillDiagram, mainName: string | undefined, branches: { name: string; from: number; steps: DrillDiagram }[]): DrillDiagram {
  const ids = new Map(main.pieces.map((p) => [p.id, p]));
  for (const b of branches) for (const p of b.steps.pieces) if (!ids.has(p.id)) ids.set(p.id, p);
  return {
    ...main, pieces: [...ids.values()], mainName,
    branches: branches.map((b, i) => ({ id: `b${i + 1}`, name: b.name, from: b.from, steps: b.steps.steps })),
  };
}
