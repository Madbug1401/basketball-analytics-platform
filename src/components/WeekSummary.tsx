"use client";

/* Weekly summary for the staff: attendance, what was worked on, what was postponed, what the
   players said, and what to focus on in the next three practices. */

import Link from "next/link";
import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, today } from "@/lib/db";
import { useSeason } from "@/lib/season";
import { suggestions } from "@/lib/planner";
import { FOCUS_LABEL, type DrillFocus, type ID } from "@/lib/types";
import { locale, t } from "@/lib/i18n";
import { notify } from "./Dialog";

const iso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const monday = (day: string) => { const d = new Date(day + "T12:00"); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); };
const plus = (day: string, n: number) => { const d = new Date(day + "T12:00"); d.setDate(d.getDate() + n); return iso(d); };
const short = (day: string) => new Date(day + "T12:00").toLocaleDateString(locale(), { day: "numeric", month: "short" });
const wday = (day: string) => new Date(day + "T12:00").toLocaleDateString(locale(), { weekday: "short", day: "numeric" });

export function WeekSummary({ teamId }: { teamId: ID }) {
  const [start, setStart] = useState(() => monday(today()));
  const end = plus(start, 6);
  const s = useSeason(teamId);
  const data = useLiveQuery(async () => {
    const [practices, attendance, agenda, wellness, players] = await Promise.all([
      db.practices.where("teamId").equals(teamId).toArray(),
      db.attendance.where("teamId").equals(teamId).toArray(),
      db.agenda.where("teamId").equals(teamId).filter((a) => a.kind === "practice").toArray(),
      db.wellness.where("teamId").equals(teamId).filter((w) => w.kind === "session").toArray(),
      db.players.where("teamId").equals(teamId).toArray(),
    ]);
    return { practices, attendance, plans: new Map(agenda.map((a) => [a.id, a.plan ?? []])), wellness, players: new Map(players.map((p) => [p.id, p])) };
  }, [teamId]);
  if (!data) return null;

  const week = data.practices.filter((p) => p.date >= start && p.date <= end).sort((a, b) => a.date.localeCompare(b.date));
  const ids = new Set(week.map((p) => p.id));
  const att = data.attendance.filter((a) => ids.has(a.practiceId));
  const counted = att.filter((a) => a.status !== "excused");
  const pct = counted.length ? Math.round((counted.filter((a) => a.status !== "absent").length / counted.length) * 100) : null;
  const absences = new Map<ID, number>();
  att.filter((a) => a.status === "absent").forEach((a) => absences.set(a.playerId, (absences.get(a.playerId) ?? 0) + 1));
  const missed = [...absences.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);

  // contents: done items when the practice was tracked; otherwise the plan of practices already held
  const worked = new Map<DrillFocus, number>();
  const postponed: { date: string; practiceId: ID; name: string; why?: string; started: boolean }[] = [];
  let tracked = 0;
  for (const p of week) {
    const plan = data.plans.get(p.id) ?? [];
    const isTracked = plan.some((x) => x.status);
    if (isTracked) tracked++;
    if (!isTracked && p.date > today()) continue;
    for (const it of plan) {
      if (it.status === "skipped" || it.status === "started") postponed.push({ date: p.date, practiceId: p.id, name: it.name, why: it.reason, started: it.status === "started" });
      if (isTracked && it.status !== "done") continue;
      const f = it.focus ?? [];
      f.forEach((x) => worked.set(x, (worked.get(x) ?? 0) + it.minutes / f.length));
    }
  }
  const workedList = [...worked.entries()].sort((a, b) => b[1] - a[1]);

  const ratings = data.wellness.filter((w) => w.refId && ids.has(w.refId));
  const rated = ratings.filter((w) => w.rating);
  const avgRating = rated.length ? rated.reduce((a, w) => a + w.rating!, 0) / rated.length : null;
  const comments = ratings.filter((w) => w.comment).length;

  const next3 = data.practices.filter((p) => p.date > today()).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3);
  const sugg = s ? suggestions(s).slice(0, 3) : [];
  const workedAreas = new Set(workedList.map(([f]) => f));

  const focus: string[] = [
    ...postponed.map((x) => t("Retomar \"{name}\" ({why})", { name: x.name, why: x.why ?? (x.started ? t("ficou a meio") : t("não se fez")) })),
    ...sugg.filter((x) => !workedAreas.has(x.focus)).map((x) => t("{area}: {reason}", { area: t(FOCUS_LABEL[x.focus]), reason: x.reason })),
  ].slice(0, 5);

  const text = () => [
    t("Resumo da semana {from}–{to}", { from: short(start), to: short(end) }),
    t("Treinos: {n} · presença {pct}", { n: week.length, pct: pct === null ? "–" : `${pct}%` }),
    missed.length ? t("Faltas: {list}", { list: missed.map(([id, n]) => `${data.players.get(id)?.name ?? "?"} (${n})`).join(", ") }) : "",
    workedList.length ? t("Trabalhado: {list}", { list: workedList.map(([f, m]) => `${t(FOCUS_LABEL[f])} ${Math.round(m)}′`).join(", ") }) : "",
    postponed.length ? t("Adiado: {list}", { list: postponed.map((x) => x.name).join(", ") }) : "",
    avgRating ? t("Nota dos jogadores: {v}/5 ({n})", { v: avgRating.toFixed(1), n: rated.length }) : "",
    focus.length ? `${t("Próximo foco:")}\n- ${focus.join("\n- ")}` : "",
  ].filter(Boolean).join("\n");

  const copy = async () => {
    try { await navigator.clipboard.writeText(text()); void notify(t("Resumo copiado. Cola no WhatsApp ou num email.")); }
    catch { void notify(text()); }
  };

  return (
    <section className="card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{t("Resumo da semana")}</h2>
        <div className="flex items-center gap-1">
          <button className="btn h-9 px-3" onClick={() => setStart(plus(start, -7))} aria-label={t("Semana anterior")}>‹</button>
          <span className="min-w-28 text-center text-sm tabular-nums">{short(start)} – {short(end)}</span>
          <button className="btn h-9 px-3" onClick={() => setStart(plus(start, 7))} aria-label={t("Semana seguinte")}>›</button>
          <button className="btn h-9 px-3" onClick={copy}>{t("Copiar")}</button>
        </div>
      </div>

      {week.length === 0 ? (
        <p className="mt-3 text-sm text-muted">{t("Sem treinos nesta semana.")}</p>
      ) : (
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div>
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted">{t("Presenças")}</h3>
            <p className="mt-1 text-sm">
              {week.length === 1 ? t("1 treino") : t("{n} treinos", { n: week.length })} · {pct === null ? t("sem presenças registadas") : t("presença {pct}%", { pct })}
            </p>
            <p className="text-xs text-muted">{week.map((p) => wday(p.date)).join(" · ")}</p>
            {missed.length > 0 && <p className="mt-1 text-xs text-bad">{t("Faltas: {list}", { list: missed.map(([id, n]) => `#${data.players.get(id)?.number ?? "?"} ${data.players.get(id)?.name.split(" ")[0] ?? ""} (${n})`).join(", ") })}</p>}
          </div>
          <div>
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted">{t("Conteúdos trabalhados")}</h3>
            {workedList.length ? (
              <div className="mt-1 flex flex-wrap gap-1">
                {workedList.map(([f, m]) => <span key={f} className="rounded-full bg-panel-2 px-2 py-0.5 text-xs">{t(FOCUS_LABEL[f])} {Math.round(m)}′</span>)}
              </div>
            ) : <p className="mt-1 text-sm text-muted">{t("Sem plano nos treinos desta semana.")}</p>}
            {week.length > 0 && tracked < week.filter((p) => p.date <= today()).length && workedList.length > 0 && (
              <p className="mt-1 text-[11px] text-muted">{t("Nos treinos sem registo do que foi feito conta o plano.")}</p>
            )}
          </div>
          <div>
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted">{t("Adiado")}</h3>
            {postponed.length ? (
              <ul className="mt-1 grid gap-0.5 text-sm">
                {postponed.map((x, i) => (
                  <li key={i}><Link href={`/treinos/${x.practiceId}`} className="hover:text-brand">{x.started ? "▶" : "⊘"} {x.name}</Link> <span className="text-xs text-muted">· {wday(x.date)}{x.why ? ` · ${x.why}` : ""}</span></li>
                ))}
              </ul>
            ) : <p className="mt-1 text-sm text-muted">{t("Nada adiado.")}</p>}
          </div>
          <div>
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted">{t("Os jogadores dizem")}</h3>
            <p className="mt-1 text-sm">
              {avgRating ? t("Nota média {v}/5 ({n} notas)", { v: avgRating.toFixed(1), n: rated.length }) : t("Ainda sem notas.")}
              {comments > 0 && <> · {comments === 1 ? t("1 comentário") : t("{n} comentários", { n: comments })}</>}
            </p>
          </div>
        </div>
      )}

      <div className="mt-4 border-t border-line pt-3">
        <h3 className="text-xs font-medium uppercase tracking-wide text-muted">{t("Próximo foco (próximos 3 treinos)")}</h3>
        {focus.length ? (
          <ul className="mt-1 list-disc pl-5 text-sm">{focus.map((x, i) => <li key={i}>{x}</li>)}</ul>
        ) : <p className="mt-1 text-sm text-muted">{t("Sem pendentes nem alertas dos jogos.")}</p>}
        {next3.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {next3.map((p) => {
              const n = data.plans.get(p.id)?.length ?? 0;
              return (
                <Link key={p.id} href={`/treinos/${p.id}`} className={`rounded-full border px-2.5 py-1 text-xs hover:border-brand ${n ? "border-line" : "border-brand/50 text-brand"}`}>
                  {wday(p.date)} · {n ? t("{n} exercícios", { n }) : t("sem plano")}
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
