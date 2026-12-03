"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CORNER_X, CORNER_Y, RIM, THREE_R } from "@/lib/court";
import {
  COURT_LEN, COURT_WID, DEFAULT_MS, PAUSE_MS, along, ballAt, frameAt, posAt, rimFor, transition,
  type DrillDiagram, type Pt, type Transition,
} from "@/lib/diagram";
import { t } from "@/lib/i18n";

export const S = 20; // svg units per metre
const R = 0.55; // piece radius, metres

/** Screen projection: the half court is drawn upright, the full court lying down (wider screens). */
export function projector(court: DrillDiagram["court"]) {
  if (court === "half") {
    return {
      w: COURT_WID * S, h: COURT_LEN.half * S,
      to: (p: Pt): Pt => [p[0] * S, p[1] * S],
      from: (sx: number, sy: number): Pt => [sx / S, sy / S],
      linesTransform: "",
    };
  }
  return {
    w: COURT_LEN.full * S, h: COURT_WID * S,
    to: (p: Pt): Pt => [p[1] * S, (COURT_WID - p[0]) * S],
    from: (sx: number, sy: number): Pt => [COURT_WID - sy / S, sx / S],
    linesTransform: `matrix(0,-1,1,0,0,${COURT_WID * S})`,
  };
}

const COL = {
  floor: "var(--dg-floor, #1b2230)", line: "var(--dg-line, #4b5a78)", paint: "var(--dg-paint, #222b3c)",
  o: "#ff7a1a", oInk: "#0b0e13", x: "#60a5fa", coach: "#e8edf5", cone: "#fbbf24", ball: "#f97316", path: "#e8edf5", pass: "#e8edf5", shot: "#34d399",
};

function HalfLines() {
  const ax = CORNER_X * S, bx = (COURT_WID - CORNER_X) * S, cy = CORNER_Y * S;
  return (
    <>
      <rect x={(RIM.x - 2.45) * S} y={0} width={4.9 * S} height={5.8 * S} fill={COL.paint} />
      <circle cx={RIM.x * S} cy={5.8 * S} r={1.8 * S} />
      <path d={`M ${ax} 0 L ${ax} ${cy} A ${THREE_R * S} ${THREE_R * S} 0 0 0 ${bx} ${cy} L ${bx} 0`} />
      <path d={`M ${(RIM.x - 1.25) * S} ${RIM.y * S} A ${1.25 * S} ${1.25 * S} 0 0 0 ${(RIM.x + 1.25) * S} ${RIM.y * S}`} />
      <line x1={(RIM.x - 0.9) * S} y1={1.2 * S} x2={(RIM.x + 0.9) * S} y2={1.2 * S} strokeWidth={3} stroke="#8a96ab" />
      <circle cx={RIM.x * S} cy={RIM.y * S} r={0.225 * S} stroke="#ff7a1a" strokeWidth={2} />
    </>
  );
}

export function CourtLines({ court }: { court: DrillDiagram["court"] }) {
  const pr = projector(court);
  return (
    <g>
      <rect x={0} y={0} width={pr.w} height={pr.h} rx={4} fill={COL.floor} />
      <g fill="none" stroke={COL.line} strokeWidth={1.5} transform={pr.linesTransform || undefined}>
        <rect x={0} y={0} width={COURT_WID * S} height={COURT_LEN[court] * S} fill="none" />
        <HalfLines />
        {court === "half" ? (
          <path d={`M ${(RIM.x - 1.8) * S} ${14 * S} A ${1.8 * S} ${1.8 * S} 0 0 1 ${(RIM.x + 1.8) * S} ${14 * S}`} />
        ) : (
          <>
            <line x1={0} y1={14 * S} x2={COURT_WID * S} y2={14 * S} />
            <circle cx={RIM.x * S} cy={14 * S} r={1.8 * S} />
            <g transform={`translate(0 ${28 * S}) scale(1 -1)`}><HalfLines /></g>
          </>
        )}
      </g>
    </g>
  );
}

/* ---------- arrows ---------- */

function headAt(a: Pt, b: Pt, size = 9) {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const p1: Pt = [b[0] - size * Math.cos(ang - 0.45), b[1] - size * Math.sin(ang - 0.45)];
  const p2: Pt = [b[0] - size * Math.cos(ang + 0.45), b[1] - size * Math.sin(ang + 0.45)];
  return `M ${p1[0]} ${p1[1]} L ${b[0]} ${b[1]} L ${p2[0]} ${p2[1]}`;
}

/** Sampled path (screen units), shortened at both ends so arrows don't hide the pieces. */
function samplePath(a: Pt, b: Pt, via: Pt | undefined, to: (p: Pt) => Pt, n = 28, trimStart = R * S, trimEnd = R * S + 2): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) pts.push(to(along(a, b, i / n, via)));
  const trim = (list: Pt[], d: number) => {
    let acc = 0;
    while (list.length > 2) {
      const seg = Math.hypot(list[1][0] - list[0][0], list[1][1] - list[0][1]);
      if (acc + seg > d) break;
      acc += seg; list.shift();
    }
    return list;
  };
  return trim(trim(pts, trimStart).reverse(), trimEnd).reverse();
}

const toD = (pts: Pt[]) => pts.map((p, i) => `${i ? "L" : "M"} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");

function zigzag(pts: Pt[], amp = 4, wave = 9): Pt[] {
  const out: Pt[] = [];
  let dist = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)];
    if (i > 0) dist += Math.hypot(p[0] - o[0], p[1] - o[1]);
    const dx = q[0] - o[0], dy = q[1] - o[1], len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const k = i === 0 || i === pts.length - 1 ? 0 : Math.sin((dist / wave) * Math.PI) * amp;
    out.push([p[0] + nx * k, p[1] + ny * k]);
  }
  return out;
}

export function Arrows({ d, tr, base, to, opacity = 1 }: { d: DrillDiagram; tr: Transition; base: Record<string, Pt>; to: (p: Pt) => Pt; opacity?: number }) {
  const els: ReactNode[] = [];
  for (const m of tr.moves) {
    const pts = samplePath(m.from, m.to, m.via, to);
    if (pts.length < 2) continue;
    const line = m.dribble ? zigzag(pts) : pts;
    els.push(<path key={`m${m.id}`} d={toD(line)} fill="none" stroke={COL.path} strokeWidth={2} strokeLinejoin="round" />);
    const isScreen = tr.screens.includes(m.id);
    const end = pts[pts.length - 1], before = pts[pts.length - 2];
    if (isScreen) {
      const ang = Math.atan2(end[1] - before[1], end[0] - before[0]) + Math.PI / 2;
      els.push(<line key={`s${m.id}`} x1={end[0] + 9 * Math.cos(ang)} y1={end[1] + 9 * Math.sin(ang)} x2={end[0] - 9 * Math.cos(ang)} y2={end[1] - 9 * Math.sin(ang)} stroke={COL.path} strokeWidth={3} strokeLinecap="round" />);
    } else {
      els.push(<path key={`h${m.id}`} d={headAt(before, end)} fill="none" stroke={COL.path} strokeWidth={2} strokeLinecap="round" />);
    }
  }
  // a screen set without moving: bar next to the piece
  for (const id of tr.screens) {
    if (tr.moves.some((m) => m.id === id) || !base[id]) continue;
    const [x, y] = to(base[id]);
    els.push(<line key={`ss${id}`} x1={x - 10} y1={y - R * S - 4} x2={x + 10} y2={y - R * S - 4} stroke={COL.path} strokeWidth={3} strokeLinecap="round" />);
  }
  if (tr.pass) {
    const endOf = (id: string) => tr.moves.find((m) => m.id === id)?.to ?? base[id];
    const a = base[tr.pass.from], b = endOf(tr.pass.to);
    if (a && b) {
      const pts = samplePath(a, b, undefined, to, 2);
      if (pts.length >= 2) {
        els.push(<path key="p" d={toD(pts)} fill="none" stroke={COL.pass} strokeWidth={2} strokeDasharray="6 5" />);
        els.push(<path key="ph" d={headAt(pts[0], pts[pts.length - 1])} fill="none" stroke={COL.pass} strokeWidth={2} strokeLinecap="round" />);
      }
    }
  }
  if (tr.shot) {
    const from = tr.moves.find((m) => m.id === tr.shot!.from)?.to ?? base[tr.shot.from];
    if (from) {
      const rim = rimFor(d.court, from);
      const pts = samplePath(from, rim, undefined, to, 2, R * S, 6);
      els.push(<path key="sh" d={toD(pts)} fill="none" stroke={COL.shot} strokeWidth={2} strokeDasharray="2 5" strokeLinecap="round" />);
    }
  }
  return <g opacity={opacity} pointerEvents="none">{els}</g>;
}

/* ---------- pieces ---------- */

export function Piece({ kind, label, at, selected, dim }: { kind: string; label?: string; at: Pt; selected?: boolean; dim?: boolean }) {
  const [x, y] = at, r = R * S;
  const ring = selected ? <circle cx={x} cy={y} r={r + 5} fill="none" stroke="#fff" strokeWidth={2} strokeDasharray="3 3" /> : null;
  let body: ReactNode;
  if (kind === "o") {
    body = <><circle cx={x} cy={y} r={r} fill={COL.o} stroke="#0b0e13" strokeWidth={1.5} />
      <text x={x} y={y + 5} textAnchor="middle" fontSize={15} fontWeight={700} fill={COL.oInk}>{label}</text></>;
  } else if (kind === "x") {
    body = <><circle cx={x} cy={y} r={r} fill="#0b0e13" stroke={COL.x} strokeWidth={2} />
      <text x={x} y={y + 4.5} textAnchor="middle" fontSize={label && label.length > 1 ? 11 : 13} fontWeight={700} fill={COL.x}>{`X${label ?? ""}`}</text></>;
  } else if (kind === "c") {
    body = <><rect x={x - r} y={y - r} width={2 * r} height={2 * r} rx={3} fill={COL.coach} stroke="#0b0e13" strokeWidth={1.5} />
      <text x={x} y={y + 4.5} textAnchor="middle" fontSize={12} fontWeight={700} fill="#0b0e13">{label || "T"}</text></>;
  } else {
    body = <path d={`M ${x} ${y - 7} L ${x + 6.5} ${y + 5} L ${x - 6.5} ${y + 5} Z`} fill={COL.cone} stroke="#0b0e13" strokeWidth={1} />;
  }
  return <g opacity={dim ? 0.35 : 1}>{ring}{body}</g>;
}

export function Ball({ at }: { at: Pt }) {
  return <circle cx={at[0] + 8} cy={at[1] - 8} r={5.5} fill={COL.ball} stroke="#0b0e13" strokeWidth={1.2} />;
}

/** Static drawing of one moment: court, arrows of the next move, pieces and ball. */
export function DiagramFrame({ d, step, t: tt = 0, showNext = true, children, svgRef, className = "", onPointerDown, onPointerMove, onPointerUp, label }: {
  d: DrillDiagram; step: number; t?: number; showNext?: boolean; children?: ReactNode; className?: string;
  svgRef?: React.Ref<SVGSVGElement>; label?: string;
  onPointerDown?: React.PointerEventHandler<SVGSVGElement>; onPointerMove?: React.PointerEventHandler<SVGSVGElement>; onPointerUp?: React.PointerEventHandler<SVGSVGElement>;
}) {
  const pr = projector(d.court);
  // while moving into `step` (t < 1) show that move's arrows; when settled show the next one
  const moving = step > 0 && tt < 1;
  const f = moving ? frameAt(d, step, tt) : frameAt(d, step, 1);
  const settled = moving ? null : step + 1 < d.steps.length ? step + 1 : null;
  const arrowsFor = moving ? step : settled;
  const base: Record<string, Pt> = {};
  if (arrowsFor !== null) for (const p of d.pieces) { const q = posAt(d, arrowsFor - 1, p.id); if (q) base[p.id] = q; }
  const tr = arrowsFor !== null ? transition(d, arrowsFor) : null;
  const holder = ballAt(d, moving ? step - 1 : step);
  return (
    <svg ref={svgRef} viewBox={`-6 -6 ${pr.w + 12} ${pr.h + 12}`} className={`block w-full touch-none select-none ${className}`}
      role="img" aria-label={label ?? t("Animação do exercício")} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
      <CourtLines court={d.court} />
      {tr && showNext && <Arrows d={d} tr={tr} base={base} to={pr.to} opacity={moving ? 0.35 : 0.9} />}
      {d.pieces.map((p) => f.pos[p.id] && <Piece key={p.id} kind={p.kind} label={p.label} at={pr.to(f.pos[p.id])} />)}
      {moving ? f.ball && <Ball at={pr.to(f.ball)} /> : holder && f.pos[holder] && <Ball at={pr.to(f.pos[holder])} />}
      {children}
    </svg>
  );
}

/* ---------- player with controls ---------- */

const SPEEDS = [0.5, 1, 1.5] as const;

export function DrillAnimation({ d, autoPlay = false, compact = false, className = "", onExpand }: {
  d: DrillDiagram; autoPlay?: boolean; compact?: boolean; className?: string; onExpand?: () => void;
}) {
  const last = d.steps.length - 1;
  const reduced = useMemo(() => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches, []);
  const [step, setStep] = useState(0);
  const [tt, setTt] = useState(1);
  const [playing, setPlaying] = useState(autoPlay && !reduced && last > 0);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const st = useRef({ step: 0, t: 1, pauseUntil: 0 });

  useEffect(() => {
    if (!playing) return;
    let raf = 0, prev = performance.now();
    const tick = (now: number) => {
      const dt = (now - prev) * speed; prev = now;
      const s = st.current;
      if (s.t >= 1) {
        if (now < s.pauseUntil) { raf = requestAnimationFrame(tick); return; }
        // next move (loop back to the start after a longer pause)
        if (s.step >= last) { s.step = 0; s.t = 1; s.pauseUntil = now + PAUSE_MS * 2 / speed; setStep(0); setTt(1); raf = requestAnimationFrame(tick); return; }
        s.step += 1; s.t = 0;
      }
      s.t = Math.min(1, s.t + dt / (d.steps[s.step].ms ?? DEFAULT_MS));
      if (s.t >= 1) s.pauseUntil = now + PAUSE_MS / speed;
      setStep(s.step); setTt(s.t);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, last, d]);

  const go = (i: number) => { setPlaying(false); const n = Math.max(0, Math.min(last, i)); st.current = { step: n, t: 1, pauseUntil: 0 }; setStep(n); setTt(1); };
  const toggle = () => {
    if (playing) { setPlaying(false); return; }
    if (st.current.step >= last && st.current.t >= 1) { st.current = { step: 0, t: 1, pauseUntil: performance.now() + 250 }; setStep(0); setTt(1); }
    setPlaying(true);
  };
  // example notes are in the dictionary; a coach's own note is shown as written
  const raw = d.steps[step]?.note;
  const note = raw && !raw.includes("|") ? t(raw) : raw;

  return (
    <div className={`grid gap-2 ${className}`}>
      <div className="overflow-hidden rounded-lg border border-line">
        <DiagramFrame d={d} step={step} t={tt} />
      </div>
      {!compact && (note ? <p className="min-h-5 text-sm">{note}</p> : <p className="min-h-5 text-xs text-muted">{step === 0 ? t("Posição inicial") : ""}</p>)}
      {last > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" className="btn btn-primary h-9 min-w-9 px-3" onClick={toggle} aria-label={playing ? t("Pausa") : t("Reproduzir")}>{playing ? "❚❚" : "▶"}</button>
          <button type="button" className="btn h-9 min-w-9 px-2" onClick={() => go(step - 1)} disabled={step === 0} aria-label={t("Passo anterior")}>‹</button>
          <span className="min-w-16 text-center font-mono text-xs text-muted">{step === 0 ? t("Início") : t("Passo {n}/{total}", { n: step, total: last })}</span>
          <button type="button" className="btn h-9 min-w-9 px-2" onClick={() => go(step + 1)} disabled={step >= last} aria-label={t("Passo seguinte")}>›</button>
          {!compact && (
            <button type="button" className="btn h-9 px-2 font-mono text-xs" onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])} aria-label={t("Velocidade")}>{speed}×</button>
          )}
          {onExpand && <button type="button" className="btn ml-auto h-9 px-2 text-xs" onClick={onExpand}>{t("Ecrã inteiro")}</button>}
        </div>
      )}
      {compact && note && <p className="text-xs text-muted">{note}</p>}
    </div>
  );
}

/** Full-screen view (to show the drill to the players at practice). */
export function DrillAnimationModal({ d, title, onClose }: { d: DrillDiagram; title: string; onClose: () => void }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/80 p-3" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className={`card w-full p-3 ${d.court === "full" ? "max-w-5xl" : "max-w-xl"}`} onClick={(e) => e.stopPropagation()}>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="font-semibold">{title}</h2>
          <button className="btn h-9 px-3" onClick={onClose}>{t("Fechar")}</button>
        </div>
        <DrillAnimation d={d} autoPlay />
      </div>
    </div>
  );
}
