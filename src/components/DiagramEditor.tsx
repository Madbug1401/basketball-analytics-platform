"use client";

import { useRef, useState } from "react";
import {
  COURT_LEN, COURT_WID, along, ballsAt, emptyDiagram, lineDiagram, newId, nextLabel, passesAt, posAt, shootersAt, transition, writeLine,
  type DrillDiagram, type DStep, type PieceKind, type Pt,
} from "@/lib/diagram";
import { DIAGRAM_EXAMPLES } from "@/lib/diagramExamples";
import { Arrows, Ball, CourtLines, DrillAnimation, Options, Piece, S, projector } from "./DrillAnimation";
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
  const full = value ?? emptyDiagram();
  const [lineKey, setLineKey] = useState("main");
  const branch = lineKey === "main" ? undefined : full.branches?.find((b) => b.id === lineKey);
  const key = branch ? lineKey : "main";
  // the editor works on one straight line (main, or main up to the fork + a branch)
  const d = lineDiagram(full, key);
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
    onChange(writeLine(full, key, x));
  };
  /** changes to the whole diagram (branches, names, step insert/delete on the main line) */
  const updateFull = (fn: (x: DrillDiagram) => void) => {
    const x: DrillDiagram = structuredClone(full);
    fn(x);
    onChange(x);
  };
  const shared = (i: number) => !!branch && i <= branch.from; // a common step seen from a branch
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
  const holders = ballsAt(d, step);
  const prevHolders = step > 0 ? ballsAt(d, step - 1) : [];
  const shooters = shootersAt(d, step);
  const s = d.steps[step];
  const setHolders = (list: string[]) => setStep(step, (st) => { st.balls = list; delete st.ball; if (st.passes) delete st.passes; });
  const lostNow = prevHolders.filter((x) => !holders.includes(x) && !shooters.includes(x));
  const passFrom = sel ? passesAt(d, step).find((p) => p.to === sel)?.from : undefined;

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
        <DrillAnimation d={full} autoPlay />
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

      {/* lines: main + branches (alternatives that start after a step) */}
      <div className="flex flex-wrap items-center gap-1">
        <span className="mr-1 text-xs text-muted">{t("Opções:")}</span>
        {[{ id: "main", name: full.mainName || t("Principal") }, ...(full.branches ?? [])].map((b, k) => (
          <button type="button" key={b.id} aria-pressed={key === b.id}
            onClick={() => { setLineKey(b.id); setSel(null); setCur(b.id === "main" ? 0 : (full.branches!.find((x) => x.id === b.id)!.from + 1)); }}
            className={`h-8 rounded-full border px-2.5 text-xs ${key === b.id ? "border-brand bg-brand/15 text-brand" : "border-line text-muted hover:text-fg"}`}>
            {String.fromCharCode(65 + k)} — {b.name || "…"}
          </button>
        ))}
        <button type="button" className="h-8 rounded-full border border-dashed border-line px-2.5 text-xs text-muted hover:text-fg"
          title={t("Cria uma alternativa que parte deste passo (ex.: curl cut / blast cut)")}
          onClick={() => {
            const id = newId();
            const from = branch ? Math.min(step, branch.from) : step;
            updateFull((x) => { (x.branches ??= []).push({ id, name: t("Opção {l}", { l: String.fromCharCode(66 + (x.branches?.length ?? 0)) }), from, steps: [{ pos: {} }] }); });
            setLineKey(id); setCur(from + 1); setSel(null);
          }}>
          {t("+ Ramificação a partir do passo {n}", { n: branch ? Math.min(step, branch.from) || t("inicial") : step || t("inicial") })}
        </button>
      </div>
      {(full.branches?.length ?? 0) > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {branch ? (
            <>
              <input className="input h-9 min-w-0 flex-1 py-1 text-sm" aria-label={t("Nome da opção")} value={branch.name}
                onChange={(e) => updateFull((x) => { const b = x.branches!.find((y) => y.id === branch.id); if (b) b.name = e.target.value; })} />
              <span className="text-xs text-muted">{t("parte do passo {n}", { n: branch.from || t("inicial") })}</span>
              <button type="button" className="btn h-9 px-2.5 text-xs text-bad" onClick={async () => {
                if (!(await ask(t("Apagar a opção \"{name}\"?", { name: branch.name }), { confirmText: t("Apagar"), danger: true }))) return;
                updateFull((x) => { x.branches = x.branches!.filter((y) => y.id !== branch.id); if (!x.branches.length) { delete x.branches; delete x.mainName; } });
                setLineKey("main"); setCur(0);
              }}>{t("Apagar opção")}</button>
            </>
          ) : (
            <input className="input h-9 min-w-0 flex-1 py-1 text-sm" aria-label={t("Nome da opção principal")} placeholder={t("Nome da opção A (ex.: Curl Cut)")} value={full.mainName ?? ""}
              onChange={(e) => updateFull((x) => { x.mainName = e.target.value || undefined; })} />
          )}
        </div>
      )}

      {/* steps */}
      <div className="flex flex-wrap items-center gap-1">
        {d.steps.map((_, i) => (
          <button type="button" key={i} onClick={() => setCur(i)} aria-pressed={i === step}
            title={shared(i) ? t("Passo comum a todas as opções") : undefined}
            className={`h-8 min-w-8 rounded-md border px-2 text-xs ${i === step ? "border-brand bg-brand/15 text-brand" : shared(i) ? "border-dashed border-line text-muted/70" : "border-line text-muted"}`}>
            {i === 0 ? t("Início") : i}
          </button>
        ))}
        {!(branch && step < branch.from) && (
          <button type="button" className="h-8 rounded-md border border-dashed border-line px-2 text-xs text-muted hover:text-fg"
            onClick={() => {
              if (branch) update((x) => x.steps.splice(step + 1, 0, { pos: {} }));
              else updateFull((x) => { x.steps.splice(step + 1, 0, { pos: {} }); for (const b of x.branches ?? []) if (b.from > step) b.from++; });
              setCur(step + 1);
            }}>{t("+ Passo")}</button>
        )}
        {step > 0 && !shared(step) && (
          <button type="button" className="h-8 rounded-md px-2 text-xs text-muted hover:text-bad"
            onClick={() => {
              if (branch) update((x) => x.steps.splice(step, 1));
              else updateFull((x) => { x.steps.splice(step, 1); for (const b of x.branches ?? []) if (b.from >= step) b.from = Math.max(0, b.from - 1); });
              setCur(step - 1);
            }}>{t("Apagar passo")}</button>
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
          {s?.options?.length ? <Options options={s.options} pos={Object.fromEntries(d.pieces.map((p) => [p.id, posAt(d, step, p.id)!]).filter(([, v]) => v))} to={pr.to} /> : null}
          {holders.map((h) => posAt(d, step, h) && <Ball key={h} at={pr.to(posAt(d, step, h)!)} />)}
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
            <button type="button" className={`btn h-9 px-2.5 text-xs ${holders.includes(selPiece.id) ? "btn-primary" : ""}`}
              onClick={() => {
                if (holders.includes(selPiece.id)) return setHolders(holders.filter((x) => x !== selPiece.id));
                // the ball goes to this piece: from the nearest player who has one (a pass), or it simply moves here
                const me = posAt(d, step, selPiece.id);
                const cand = holders.filter((x) => step === 0 || prevHolders.includes(x));
                const pool = cand.length ? cand : holders;
                if (!pool.length || !me) return setHolders([...holders, selPiece.id]);
                const from = pool.reduce((a, b) => { const pa = posAt(d, step, a)!, pb = posAt(d, step, b)!; return Math.hypot(pb[0] - me[0], pb[1] - me[1]) < Math.hypot(pa[0] - me[0], pa[1] - me[1]) ? b : a; });
                setHolders([...holders.filter((x) => x !== from), selPiece.id]);
              }}>
              {holders.includes(selPiece.id) ? t("Tem a bola ✓") : step > 0 && prevHolders.length && !prevHolders.includes(selPiece.id) ? t("Recebe o passe") : t("Tem a bola")}
            </button>
          )}
          {selPiece.kind !== "cone" && !holders.includes(selPiece.id) && holders.length > 0 && (
            <button type="button" className="btn h-9 px-2.5 text-xs" title={t("Para exercícios com várias bolas")}
              onClick={() => setHolders([...holders, selPiece.id])}>{t("+ Outra bola")}</button>
          )}
          {step > 0 && holders.includes(selPiece.id) && !prevHolders.includes(selPiece.id) && lostNow.length + (passFrom ? 1 : 0) > 1 && (
            <select className="input h-9 w-auto py-1 text-xs" aria-label={t("Passe de")} value={passFrom ?? ""}
              onChange={(e) => setStep(step, (st) => {
                const others = passesAt(d, step).filter((p) => p.to !== selPiece.id).map((p) => [p.from, p.to] as [string, string]);
                st.passes = e.target.value ? [...others.filter(([a]) => a !== e.target.value), [e.target.value, selPiece.id]] : others;
              })}>
              {[...new Set([...lostNow, ...(passFrom ? [passFrom] : [])])].map((id) => { const p = d.pieces.find((x) => x.id === id); return <option key={id} value={id}>{t("passe de {who}", { who: p ? (p.kind === "x" ? `X${p.label}` : `O${p.label}`) : "?" })}</option>; })}
            </select>
          )}
          {step > 0 && prevHolders.includes(selPiece.id) && (
            <button type="button" className={`btn h-9 px-2.5 text-xs ${shooters.includes(selPiece.id) ? "btn-primary" : ""}`}
              onClick={() => setStep(step, (st) => {
                const cur2 = shootersAt(d, step);
                st.shots = cur2.includes(selPiece.id) ? cur2.filter((x) => x !== selPiece.id) : [...cur2, selPiece.id];
                delete st.shot;
                if (st.shots.length) { const hs = ballsAt(d, step).filter((x) => x !== selPiece.id); st.balls = hs; delete st.ball; }
                if (!st.shots.length) delete st.shots;
              })}>
              {t("Lança")}
            </button>
          )}
          {holders.includes(selPiece.id) && d.pieces.some((p) => p.kind === selPiece.kind && p.id !== selPiece.id) && (
            <div className="flex w-full flex-wrap items-center gap-1">
              <span className="text-xs text-muted">{t("Opções de passe:")}</span>
              {d.pieces.filter((p) => p.kind === selPiece.kind && p.id !== selPiece.id).map((p) => {
                const on = !!s.options?.some(([a, b]) => a === selPiece.id && b === p.id);
                return (
                  <button type="button" key={p.id} aria-pressed={on}
                    onClick={() => setStep(step, (st) => {
                      const l = st.options ?? [];
                      st.options = on ? l.filter(([a, b]) => !(a === selPiece.id && b === p.id)) : [...l, [selPiece.id, p.id]];
                      if (!st.options.length) delete st.options;
                    })}
                    className={`h-8 rounded-full border px-2.5 text-xs ${on ? "border-[#fbbf24] bg-[#fbbf24]/15 text-[#fbbf24]" : "border-line text-muted hover:text-fg"}`}>
                    {p.kind === "x" ? `X${p.label}` : `${p.label}`}
                  </button>
                );
              })}
            </div>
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
            onClick={() => { update((x) => { x.pieces = x.pieces.filter((p) => p.id !== selPiece.id); const clean = (st: DStep) => { delete st.pos[selPiece.id]; if (st.via) delete st.via[selPiece.id]; if (st.ball === selPiece.id) st.ball = null; if (st.balls) st.balls = st.balls.filter((q) => q !== selPiece.id); if (st.shots) st.shots = st.shots.filter((q) => q !== selPiece.id); if (st.options) st.options = st.options.filter(([a, b]) => a !== selPiece.id && b !== selPiece.id); if (st.passes) st.passes = st.passes.filter(([a, b]) => a !== selPiece.id && b !== selPiece.id); if (st.screen) st.screen = st.screen.filter((q) => q !== selPiece.id); }; for (const st of x.steps) clean(st); }); setSel(null); }}>
            {t("Tirar")}
          </button>
        </div>
      )}

      {step > 0 && (
        <div className="grid gap-2 sm:grid-cols-[auto_1fr] sm:items-center">
          <button type="button" className={`btn h-9 px-2.5 text-xs ${shooters.length ? "btn-primary" : ""}`} disabled={prevHolders.length !== 1}
            title={prevHolders.length > 1 ? t("Com várias bolas, escolhe o jogador e carrega em \"Lança\"") : undefined}
            onClick={() => setStep(step, (st) => {
              const h = prevHolders[0];
              delete st.shot;
              if (shooters.length) { delete st.shots; } else { st.shots = [h]; st.balls = ballsAt(d, step).filter((x) => x !== h); delete st.ball; }
            })}>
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
