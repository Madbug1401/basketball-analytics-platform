"use client";

import { useRef, useState } from "react";
import {
  COURT_LEN, COURT_WID, along, ballAt, emptyDiagram, newId, nextLabel, posAt, transition,
  type DrillDiagram, type DStep, type PieceKind, type Pt,
} from "@/lib/diagram";
import { DIAGRAM_EXAMPLES } from "@/lib/diagramExamples";
import { Arrows, Ball, CourtLines, DrillAnimation, Piece, S, projector } from "./DrillAnimation";
import { ask } from "./Dialog";
import { L, t } from "@/lib/i18n";

const ADD: { kind: PieceKind; label: string }[] = [
  { kind: "o", label: L("+ Atacante") }, { kind: "x", label: L("+ Defensor") },
  { kind: "c", label: L("+ Treinador") }, { kind: "cone", label: L("+ Cone") },
];
const HIT = 0.75; // metres

/** Edit a drill animation: drag the pieces for each step, choose who has the ball, add curves,
 *  screens and shots. Steps are what the players do, one after the other. */
export function DiagramEditor({ value, onChange }: { value?: DrillDiagram; onChange: (d: DrillDiagram | undefined) => void }) {
  const d = value ?? emptyDiagram();
  const [cur, setCur] = useState(0);
  const [sel, setSel] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const drag = useRef<{ kind: "piece" | "via"; id: string } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const pr = projector(d.court);
  const step = Math.min(cur, d.steps.length - 1);

  const update = (fn: (x: DrillDiagram) => void) => {
    const x: DrillDiagram = structuredClone(d);
    fn(x);
    onChange(x);
  };
  const setStep = (i: number, fn: (s: DStep) => void) => update((x) => fn(x.steps[i]));

  const toMetres = (e: React.PointerEvent): Pt | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const p = svg.createSVGPoint();
    p.x = e.clientX; p.y = e.clientY;
    const q = p.matrixTransform(svg.getScreenCTM()!.inverse());
    const [x, y] = pr.from(q.x, q.y);
    return [Math.round(Math.min(COURT_WID, Math.max(0, x)) * 10) / 10, Math.round(Math.min(COURT_LEN[d.court], Math.max(0, y)) * 10) / 10];
  };

  // curve handles of the moves into this step
  const tr = step > 0 ? transition(d, step) : null;
  const handles = (tr?.moves ?? []).map((m) => ({ id: m.id, at: along(m.from, m.to, 0.5, m.via) }));

  const down = (e: React.PointerEvent<SVGSVGElement>) => {
    const p = toMetres(e);
    if (!p) return;
    const near = (q: Pt | undefined) => q && Math.hypot(q[0] - p[0], q[1] - p[1]) < HIT;
    const piece = [...d.pieces].reverse().find((pc) => near(posAt(d, step, pc.id)));
    if (piece) {
      drag.current = { kind: "piece", id: piece.id };
      setSel(piece.id);
    } else {
      const h = handles.find((x) => Math.hypot(x.at[0] - p[0], x.at[1] - p[1]) < 0.6);
      if (h) drag.current = { kind: "via", id: h.id };
      else { setSel(null); return; }
    }
    e.preventDefault(); // no text selection while dragging
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const g = drag.current;
    if (!g) return;
    const p = toMetres(e);
    if (!p) return;
    if (g.kind === "piece") {
      setStep(step, (s) => { s.pos[g.id] = p; });
    } else {
      // the handle sits on the curve's midpoint: M = (a + 2v + b) / 4
      const a = posAt(d, step - 1, g.id), b = posAt(d, step, g.id);
      if (!a || !b) return;
      const v: Pt = [Math.round((2 * p[0] - (a[0] + b[0]) / 2) * 10) / 10, Math.round((2 * p[1] - (a[1] + b[1]) / 2) * 10) / 10];
      setStep(step, (s) => { (s.via ??= {})[g.id] = v; });
    }
  };
  const up = () => { drag.current = null; };

  const addPiece = (kind: PieceKind) => {
    const id = newId();
    const n = d.pieces.filter((p) => p.kind === kind).length;
    const spot: Pt = kind === "c" ? [7.5, Math.min(COURT_LEN[d.court] - 1, 9)] : [2 + ((n * 2.2) % 11), kind === "x" ? 6 : kind === "cone" ? 11 : 8.5];
    update((x) => {
      x.pieces.push({ id, kind, label: nextLabel(x, kind) });
      x.steps[0].pos[id] = spot;
      if (step > 0) x.steps[step].pos[id] = spot;
    });
    setSel(id);
  };

  const selPiece = d.pieces.find((p) => p.id === sel) ?? null;
  const holder = ballAt(d, step);
  const prevHolder = step > 0 ? ballAt(d, step - 1) : null;
  const s = d.steps[step];

  const loadExample = async (key: string) => {
    const ex = DIAGRAM_EXAMPLES.find((x) => x.key === key);
    if (!ex) return;
    if (d.pieces.length && !(await ask(t("Substituir a animação atual pelo exemplo \"{name}\"?", { name: t(ex.name) }), { confirmText: t("Substituir") }))) return;
    onChange(structuredClone(ex.diagram));
    setCur(0); setSel(null);
  };

  if (preview) {
    return (
      <div className="grid gap-2">
        <DrillAnimation d={d} autoPlay />
        <button type="button" className="btn" onClick={() => setPreview(false)}>{t("Voltar a editar")}</button>
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {ADD.map((a) => <button type="button" key={a.kind} className="btn h-9 px-2.5 text-xs" onClick={() => addPiece(a.kind)}>{t(a.label)}</button>)}
        <div className="flex w-full min-w-0 gap-1.5 sm:ml-auto sm:w-auto">
        <select className="input h-9 min-w-0 flex-1 py-1 text-xs sm:w-auto sm:flex-none" value={d.court} aria-label={t("Campo")}
          onChange={(e) => update((x) => {
            x.court = e.target.value as DrillDiagram["court"];
            if (x.court === "half") for (const st of x.steps) for (const k of Object.keys(st.pos)) st.pos[k] = [st.pos[k][0], Math.min(14, st.pos[k][1])];
          })}>
          <option value="half">{t("Meio campo")}</option>
          <option value="full">{t("Campo inteiro")}</option>
        </select>
        <select className="input h-9 min-w-0 flex-1 py-1 text-xs sm:w-44 sm:flex-none" value="" aria-label={t("Começar de um exemplo")} onChange={(e) => void loadExample(e.target.value)}>
          <option value="">{t("Exemplos…")}</option>
          {DIAGRAM_EXAMPLES.map((x) => <option key={x.key} value={x.key}>{t(x.name)}</option>)}
        </select>
        </div>
      </div>

      {/* steps */}
      <div className="flex flex-wrap items-center gap-1">
        {d.steps.map((_, i) => (
          <button type="button" key={i} onClick={() => setCur(i)} aria-pressed={i === step}
            className={`h-8 min-w-8 rounded-md border px-2 text-xs ${i === step ? "border-brand bg-brand/15 text-brand" : "border-line text-muted"}`}>
            {i === 0 ? t("Início") : i}
          </button>
        ))}
        <button type="button" className="h-8 rounded-md border border-dashed border-line px-2 text-xs text-muted hover:text-fg"
          onClick={() => { update((x) => x.steps.splice(step + 1, 0, { pos: {} })); setCur(step + 1); }}>{t("+ Passo")}</button>
        {step > 0 && (
          <button type="button" className="h-8 rounded-md px-2 text-xs text-muted hover:text-bad"
            onClick={() => { update((x) => x.steps.splice(step, 1)); setCur(step - 1); }}>{t("Apagar passo")}</button>
        )}
      </div>

      <div className={`mx-auto w-full overflow-hidden rounded-lg border border-line ${d.court === "half" ? "max-w-xl" : "max-w-3xl"}`}>
        <svg ref={svgRef} viewBox={`-6 -6 ${pr.w + 12} ${pr.h + 12}`} className="block w-full touch-none select-none"
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} role="application" aria-label={t("Editor da animação")}>
          <CourtLines court={d.court} />
          {/* where everyone was in the previous step */}
          {step > 0 && d.pieces.map((p) => {
            const a = posAt(d, step - 1, p.id), b = posAt(d, step, p.id);
            return a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.05 ? <Piece key={`g${p.id}`} kind={p.kind} label={p.label} at={pr.to(a)} dim /> : null;
          })}
          {tr && <Arrows d={d} tr={tr} base={Object.fromEntries(d.pieces.map((p) => [p.id, posAt(d, step - 1, p.id)!]).filter(([, v]) => v))} to={pr.to} />}
          {handles.map((h) => { const [x, y] = pr.to(h.at); return <circle key={`v${h.id}`} cx={x} cy={y} r={6} fill="#0b0e13" stroke="#ff7a1a" strokeWidth={2} />; })}
          {d.pieces.map((p) => { const q = posAt(d, step, p.id); return q ? <Piece key={p.id} kind={p.kind} label={p.label} at={pr.to(q)} selected={p.id === sel} /> : null; })}
          {holder && posAt(d, step, holder) && !(s?.shot) && <Ball at={pr.to(posAt(d, step, holder)!)} />}
          {d.pieces.length === 0 && (
            <text x={pr.w / 2} y={pr.h / 2} textAnchor="middle" fontSize={S * 0.7} fill="#8a96ab">{t("Adiciona jogadores com os botões acima")}</text>
          )}
        </svg>
      </div>

      <p className="text-xs text-muted">
        {step === 0
          ? t("Início: arrasta cada peça para a posição de partida e escolhe quem tem a bola.")
          : t("Passo {n}: arrasta as peças para onde terminam. O círculo laranja no meio de cada seta curva o movimento.", { n: step })}
      </p>

      {selPiece && (
        <div className="card flex flex-wrap items-center gap-2 p-3 text-sm">
          {(selPiece.kind === "o" || selPiece.kind === "x" || selPiece.kind === "c") && (
            <input className="input h-9 w-16 py-1 text-center" value={selPiece.label ?? ""} aria-label={t("Número")} maxLength={3}
              onChange={(e) => update((x) => { const p = x.pieces.find((q) => q.id === selPiece.id); if (p) p.label = e.target.value; })} />
          )}
          {selPiece.kind !== "cone" && (
            <button type="button" className={`btn h-9 px-2.5 text-xs ${holder === selPiece.id ? "btn-primary" : ""}`}
              onClick={() => setStep(step, (st) => { st.ball = holder === selPiece.id ? null : selPiece.id; })}>
              {holder === selPiece.id ? t("Tem a bola ✓") : step > 0 && prevHolder && prevHolder !== selPiece.id ? t("Recebe o passe") : t("Tem a bola")}
            </button>
          )}
          {step > 0 && selPiece.kind !== "cone" && (
            <button type="button" className={`btn h-9 px-2.5 text-xs ${s.screen?.includes(selPiece.id) ? "btn-primary" : ""}`}
              onClick={() => setStep(step, (st) => { const l = st.screen ?? []; st.screen = l.includes(selPiece.id) ? l.filter((x) => x !== selPiece.id) : [...l, selPiece.id]; })}>
              {t("Bloqueio")}
            </button>
          )}
          {step > 0 && s.via?.[selPiece.id] && (
            <button type="button" className="btn h-9 px-2.5 text-xs" onClick={() => setStep(step, (st) => { delete st.via![selPiece.id]; })}>{t("Linha reta")}</button>
          )}
          {step > 0 && s.pos[selPiece.id] && (
            <button type="button" className="btn h-9 px-2.5 text-xs" onClick={() => setStep(step, (st) => { delete st.pos[selPiece.id]; if (st.via) delete st.via[selPiece.id]; })}>{t("Fica parado")}</button>
          )}
          <button type="button" className="btn btn-danger ml-auto h-9 px-2.5 text-xs"
            onClick={() => { update((x) => { x.pieces = x.pieces.filter((p) => p.id !== selPiece.id); for (const st of x.steps) { delete st.pos[selPiece.id]; if (st.via) delete st.via[selPiece.id]; if (st.ball === selPiece.id) st.ball = null; if (st.screen) st.screen = st.screen.filter((q) => q !== selPiece.id); } }); setSel(null); }}>
            {t("Tirar")}
          </button>
        </div>
      )}

      {step > 0 && (
        <div className="grid gap-2 sm:grid-cols-[auto_1fr] sm:items-center">
          <button type="button" className={`btn h-9 px-2.5 text-xs ${s.shot ? "btn-primary" : ""}`} disabled={!prevHolder}
            onClick={() => setStep(step, (st) => { st.shot = !st.shot || undefined; if (st.shot) st.ball = null; })}>
            {t("Lançamento neste passo")}
          </button>
          <input className="input h-9 py-1 text-sm" placeholder={t("Nota deste passo (ex.: passa e corta para o cesto)")} value={s.note ?? ""}
            onChange={(e) => setStep(step, (st) => { st.note = e.target.value || undefined; })} />
        </div>
      )}
      {step === 0 && (
        <input className="input h-9 py-1 text-sm" placeholder={t("Nota da posição inicial (opcional)")} value={d.steps[0].note ?? ""}
          onChange={(e) => setStep(0, (st) => { st.note = e.target.value || undefined; })} />
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" disabled={d.steps.length < 2 || !d.pieces.length} onClick={() => setPreview(true)}>▶ {t("Ver animação")}</button>
        {value && (
          <button type="button" className="btn text-bad" onClick={async () => { if (await ask(t("Apagar a animação deste exercício?"), { confirmText: t("Apagar"), danger: true })) { onChange(undefined); setCur(0); setSel(null); } }}>
            {t("Apagar animação")}
          </button>
        )}
      </div>
    </div>
  );
}
