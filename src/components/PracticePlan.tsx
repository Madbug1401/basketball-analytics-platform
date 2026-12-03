"use client";

import Link from "next/link";
import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { useSeason } from "@/lib/season";
import { suggestions } from "@/lib/planner";
import { FOCUS_LABEL, type Agenda, type DrillFocus, type PlanItem, type PlanStatus, type Practice } from "@/lib/types";
import { askText } from "./Dialog";
import { L, t } from "@/lib/i18n";
import { isDiagram } from "@/lib/diagram";
import { DrillAnimationModal } from "./DrillAnimation";

/** The plan of one practice (stored in its agenda row): exercises with minutes, reorderable. */
export function PracticePlan({ practice }: { practice: Practice }) {
  const info = useLiveQuery(() => db.agenda.get(practice.id), [practice.id]);
  const drills = useLiveQuery(() => db.drills.where("teamId").equals(practice.teamId).sortBy("name"), [practice.teamId]);
  const s = useSeason(practice.teamId);
  const [pick, setPick] = useState("");
  const [cat, setCat] = useState<DrillFocus | "">("");
  const [custom, setCustom] = useState({ name: "", minutes: "10" });
  const [showing, setShowing] = useState<string | null>(null);
  if (info === undefined && drills === undefined) return null;

  const plan = info?.plan ?? [];
  const total = plan.reduce((a, p) => a + p.minutes, 0);
  const save = (next: PlanItem[]) => {
    const base: Agenda = info ?? { id: practice.id, teamId: practice.teamId, kind: "practice" };
    return db.agenda.put({ ...base, plan: next });
  };
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= plan.length) return;
    const next = [...plan];
    [next[i], next[j]] = [next[j], next[i]];
    void save(next);
  };
  const addDrill = (id: string) => {
    const d = drills?.find((x) => x.id === id);
    if (!d) return;
    void save([...plan, { drillId: d.id, name: d.name, minutes: d.minutes ?? 10, focus: d.focus }]);
    setPick("");
  };
  const addCustom = () => {
    if (!custom.name.trim()) return;
    void save([...plan, { name: custom.name.trim(), minutes: Number(custom.minutes) || 10 }]);
    setCustom({ name: "", minutes: "10" });
  };
  const setStatus = (i: number, status: PlanStatus | undefined, reason?: string) =>
    save(plan.map((x, j) => (j === i ? { ...x, status, reason: status === undefined ? undefined : reason ?? x.reason } : x)));
  const cycle = (i: number) => {
    const st = plan[i].status;
    void setStatus(i, st === undefined ? "started" : st === "started" ? "done" : undefined, st === "skipped" ? undefined : plan[i].reason);
  };
  const skip = async (i: number) => {
    const why = await askText(t("Porque não se fez \"{name}\"? (opcional)", { name: plan[i].name }), { confirmText: t("Marcar como não realizado") });
    if (why === null) return;
    void setStatus(i, "skipped", why.trim() || undefined);
  };
  const note = async (i: number) => {
    const txt = await askText(t("Nota sobre \"{name}\" (alteração, o que correu bem ou mal)", { name: plan[i].name }), { confirmText: t("Guardar") });
    if (txt === null) return;
    void save(plan.map((x, j) => (j === i ? { ...x, reason: txt.trim() || undefined } : x)));
  };
  const tracked = plan.some((p) => p.status);
  const doneMin = plan.filter((p) => p.status === "done").reduce((a, p) => a + p.minutes, 0);
  const left = plan.filter((p) => p.status !== "done");
  const cats = [...new Set((drills ?? []).flatMap((d) => d.focus))];
  const sugg = s ? suggestions(s) : [];
  const suggested = (drills ?? []).filter((d) => d.focus.some((f) => sugg.some((x) => x.focus === f)) && !plan.some((p) => p.drillId === d.id)).slice(0, 4);

  return (
    <section className="card mt-4 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">{t("Plano do treino")}</h2>
        <span className={`text-sm ${practice.durationMin && total > practice.durationMin ? "text-bad" : "text-muted"}`}>
          {practice.durationMin ? t("{n} min de {max}", { n: total, max: practice.durationMin }) : t("{n} min", { n: total })}
        </span>
      </div>

      <ol className="mt-2 grid gap-1.5">
        {plan.map((p, i) => (
          <li key={i} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-line bg-bg/40 px-2 py-1.5">
            <button className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border text-sm font-semibold ${STATUS_CLS[p.status ?? "todo"]}`}
              onClick={() => cycle(i)} title={t(STATUS_LABEL[p.status ?? "todo"])}
              aria-label={t("Exercício {n}: {state}. Tocar para mudar", { n: i + 1, state: t(STATUS_LABEL[p.status ?? "todo"]) })}>
              {p.status === "done" ? "✓" : p.status === "started" ? "▶" : p.status === "skipped" ? "⊘" : i + 1}
            </button>
            <div className="min-w-[9rem] flex-1">
              <div className={`truncate text-sm font-medium ${p.status === "skipped" ? "text-muted line-through" : ""}`}>{p.name}</div>
              {p.focus?.length ? <div className="truncate text-[11px] text-muted">{p.focus.map((f) => t(FOCUS_LABEL[f])).join(" · ")}</div> : null}
              {p.reason && <button className={`block max-w-full truncate text-left text-[11px] ${p.status === "skipped" ? "text-bad" : "text-brand"}`} onClick={() => note(i)}>“{p.reason}”</button>}
            </div>
            {(() => { const dr = p.drillId ? drills?.find((x) => x.id === p.drillId) : undefined; return dr && isDiagram(dr.diagram)
              ? <button className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-brand hover:bg-brand/10" onClick={() => setShowing(dr.id)} aria-label={t("Ver animação de {name}", { name: dr.name })}>▶</button>
              : null; })()}
            <div className="ml-auto flex items-center gap-1">
            <input className="input w-16 px-2 py-1 text-center" inputMode="numeric" aria-label={t("Minutos")} value={p.minutes}
              onChange={(e) => save(plan.map((x, j) => (j === i ? { ...x, minutes: Number(e.target.value) || 0 } : x)))} />
            <div className="flex shrink-0">
              <button className="grid h-9 w-7 place-items-center text-muted hover:text-fg disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label={t("Subir")}>↑</button>
              <button className="grid h-9 w-7 place-items-center text-muted hover:text-fg disabled:opacity-30" disabled={i === plan.length - 1} onClick={() => move(i, 1)} aria-label={t("Descer")}>↓</button>
              <button className={`grid h-9 w-7 place-items-center hover:text-bad ${p.status === "skipped" ? "text-bad" : "text-muted"}`} onClick={() => (p.status === "skipped" ? setStatus(i, undefined) : skip(i))}
                title={p.status === "skipped" ? t("Voltar a pôr por fazer") : t("Não realizado")} aria-label={p.status === "skipped" ? t("Voltar a pôr por fazer") : t("Marcar como não realizado")}>⊘</button>
              <button className="grid h-9 w-7 place-items-center text-muted hover:text-fg" onClick={() => note(i)} title={t("Nota")} aria-label={t("Nota sobre o exercício")}>✎</button>
              <button className="grid h-9 w-7 place-items-center text-muted hover:text-bad" onClick={() => save(plan.filter((_, j) => j !== i))} aria-label={t("Tirar do plano")}>✕</button>
            </div>
            </div>
          </li>
        ))}
        {plan.length === 0 && <li className="text-sm text-muted">{t("Ainda sem exercícios neste treino.")}</li>}
      </ol>
      {plan.length > 0 && !tracked && (
        <p className="mt-2 text-xs text-muted">{t("Durante o treino, toca no número para marcar ▶ iniciado e ✓ concluído; ⊘ para não realizado (com motivo).")}</p>
      )}
      {tracked && (
        <div className="mt-3 rounded-lg border border-line bg-bg/40 p-3 text-sm">
          <div className="font-medium">{t("Previsto vs realizado")}</div>
          <div className="mt-1 text-muted">
            {t("Previsto {plan} min · realizado {done} min · {n} de {total} exercícios concluídos", { plan: total, done: doneMin, n: plan.length - left.length, total: plan.length })}
          </div>
          {left.length > 0 && (
            <ul className="mt-1.5 grid gap-0.5 text-xs">
              {left.map((p, k) => (
                <li key={k} className={p.status === "skipped" ? "text-bad" : "text-muted"}>
                  {p.status === "skipped" ? "⊘" : p.status === "started" ? "▶" : "○"} {p.name} — {p.status === "skipped" ? (p.reason ?? t("não realizado")) : p.status === "started" ? t("iniciado, não concluído") : t("por fazer")}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {suggested.length > 0 && (
        <div className="mt-3">
          <div className="mb-1 text-xs text-muted">{t("Sugeridos pelos jogos ({areas})", { areas: sugg.map((x) => t(FOCUS_LABEL[x.focus]).toLowerCase()).join(", ") })}</div>
          <div className="flex flex-wrap gap-1.5">
            {suggested.map((d) => (
              <button key={d.id} className="rounded-full border border-brand/50 px-2.5 py-1 text-xs text-brand hover:bg-brand/10 pointer-coarse:py-1.5" onClick={() => addDrill(d.id)}>+ {d.name}</button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <div className="flex min-w-0 gap-2">
          <select className="input w-32 shrink-0 sm:w-36" value={cat} onChange={(e) => setCat(e.target.value as DrillFocus | "")} aria-label={t("Filtrar por categoria")}>
            <option value="">{t("Todas")}</option>
            {cats.map((f) => <option key={f} value={f}>{t(FOCUS_LABEL[f])}</option>)}
          </select>
          <select className="input min-w-0 flex-1" value={pick} onChange={(e) => addDrill(e.target.value)} aria-label={t("Adicionar exercício da biblioteca")}>
            <option value="">{t("+ Da biblioteca…")}</option>
            {(drills ?? []).filter((d) => !cat || d.focus.includes(cat)).map((d) => <option key={d.id} value={d.id}>{d.name}{d.minutes ? ` (${d.minutes}′)` : ""}</option>)}
          </select>
        </div>
        <div className="flex gap-2">
          <input className="input min-w-0 flex-1" placeholder={t("Outro exercício")} value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustom(); } }} />
          <input className="input w-16 px-2 text-center" inputMode="numeric" aria-label={t("Minutos")} value={custom.minutes} onChange={(e) => setCustom({ ...custom, minutes: e.target.value })} />
          <button className="btn" onClick={addCustom} aria-label={t("Adicionar")}>+</button>
        </div>
      </div>
      {(() => { const dr = drills?.find((x) => x.id === showing); return dr && isDiagram(dr.diagram) ? <DrillAnimationModal d={dr.diagram} title={dr.name} onClose={() => setShowing(null)} /> : null; })()}
      <p className="mt-2 text-xs text-muted">
        {drills?.length ? "" : `${t("A biblioteca está vazia.")} `}
        <Link href="/treinos/exercicios" className="text-brand">{t("Gerir exercícios →")}</Link>
      </p>
    </section>
  );
}

const STATUS_LABEL = { todo: L("Por fazer"), started: L("Iniciado"), done: L("Concluído"), skipped: L("Não realizado") } as const;
const STATUS_CLS = {
  todo: "border-line font-mono text-xs text-muted hover:border-brand",
  started: "border-brand bg-brand/15 text-brand",
  done: "border-good bg-good/15 text-good",
  skipped: "border-bad/60 text-bad",
} as const;
