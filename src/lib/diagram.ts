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
  /** who holds the ball at the end of this step (a change from the previous step = a pass) */
  ball?: string | null;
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

export interface DrillDiagram { v: 1; court: "half" | "full"; pieces: DPiece[]; steps: DStep[] }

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
export const ballAt = (d: DrillDiagram, step: number): string | null => {
  for (let i = Math.min(step, d.steps.length - 1); i >= 0; i--) { const b = d.steps[i].ball; if (b !== undefined) return b; }
  return null;
};

/** Point on the (possibly curved) path from a to b at t ∈ [0,1]. */
export function along(a: Pt, b: Pt, t: number, via?: Pt): Pt {
  if (!via) return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const u = 1 - t;
  return [u * u * a[0] + 2 * u * t * via[0] + t * t * b[0], u * u * a[1] + 2 * u * t * via[1] + t * t * b[1]];
}

export const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

export interface Move { id: string; from: Pt; to: Pt; via?: Pt; dribble: boolean }
export interface Transition { moves: Move[]; pass?: { from: string; to: string }; shot?: { from: string }; screens: string[] }

/** What happens between step i-1 and step i. */
export function transition(d: DrillDiagram, i: number): Transition {
  const prev = i - 1;
  const holderBefore = ballAt(d, prev);
  const holderAfter = ballAt(d, i);
  const s = d.steps[i];
  const moves: Move[] = [];
  for (const p of d.pieces) {
    const a = posAt(d, prev, p.id), b = posAt(d, i, p.id);
    if (!a || !b) continue;
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05) continue;
    moves.push({ id: p.id, from: a, to: b, via: s?.via?.[p.id], dribble: holderBefore === p.id && holderAfter === p.id });
  }
  const shot = s?.shot && holderBefore ? { from: holderBefore } : undefined;
  const pass = !shot && holderBefore && holderAfter && holderBefore !== holderAfter ? { from: holderBefore, to: holderAfter } : undefined;
  return { moves, pass, shot, screens: s?.screen ?? [] };
}

/** Positions of every piece and of the ball at time t (0–1) of the move into step i. */
export function frameAt(d: DrillDiagram, i: number, t: number): { pos: Record<string, Pt>; ball: Pt | null } {
  const pos: Record<string, Pt> = {};
  if (i <= 0) {
    for (const p of d.pieces) { const q = posAt(d, 0, p.id); if (q) pos[p.id] = q; }
    const h = ballAt(d, 0);
    return { pos, ball: h && pos[h] ? pos[h] : null };
  }
  const k = ease(t);
  for (const p of d.pieces) {
    const a = posAt(d, i - 1, p.id), b = posAt(d, i, p.id);
    if (a && b) pos[p.id] = along(a, b, k, d.steps[i].via?.[p.id]);
  }
  const tr = transition(d, i);
  let ball: Pt | null = null;
  if (tr.shot) {
    const from = pos[tr.shot.from];
    const rim = rimFor(d.court, from);
    // the shooter finishes the movement, then the ball flies to the rim
    ball = k < 0.45 ? from : along(from, rim, (k - 0.45) / 0.55);
    if (k >= 0.999) ball = null;
  } else if (tr.pass) {
    const a = pos[tr.pass.from], b = pos[tr.pass.to];
    ball = a && b ? along(a, b, k) : null;
  } else {
    const h = ballAt(d, i);
    ball = h && pos[h] ? pos[h] : null;
  }
  return { pos, ball };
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
type Spec = Record<string, SpecPos | string | boolean | number | string[] | null | undefined>;

/** Compact way to write a diagram: pieces "o1", "x2", "c", "k1" (cone) and steps as position maps.
 *  A position may carry a curve control point: [x, y, "~", vx, vy]. */
export function build(court: DrillDiagram["court"], steps: (Spec & { _ball?: string | null; _shot?: boolean; _screen?: string[]; _note?: string; _ms?: number })[]): DrillDiagram {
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
    if (s._shot) st.shot = true;
    if (s._screen) st.screen = s._screen;
    if (s._note) st.note = s._note;
    if (s._ms) st.ms = s._ms;
    return st;
  });
  return { v: 1, court, pieces, steps: out };
}
