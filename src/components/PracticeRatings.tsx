"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { RATING_LABEL, RPE_LABEL } from "@/lib/load";
import type { ID } from "@/lib/types";
import { Stars } from "./Wellness";
import { t } from "@/lib/i18n";

/** Staff: what the players said about one practice (effort, rating 1–5, what to improve). */
export function PracticeRatings({ practiceId, teamId }: { practiceId: ID; teamId: ID }) {
  const data = useLiveQuery(async () => {
    const [rows, players] = await Promise.all([
      db.wellness.where("teamId").equals(teamId).filter((w) => w.kind === "session" && w.refId === practiceId).toArray(),
      db.players.where("teamId").equals(teamId).toArray(),
    ]);
    return { rows, players: new Map(players.map((p) => [p.id, p])) };
  }, [practiceId, teamId]);
  if (!data) return null;
  const { rows, players } = data;
  const rated = rows.filter((w) => w.rating);
  const avg = rated.length ? rated.reduce((a, w) => a + w.rating!, 0) / rated.length : null;
  const rpe = rows.filter((w) => w.rpe);
  const avgRpe = rpe.length ? rpe.reduce((a, w) => a + w.rpe!, 0) / rpe.length : null;
  const comments = rows.filter((w) => w.comment).sort((a, b) => (a.rating ?? 9) - (b.rating ?? 9));
  const dist = [5, 4, 3, 2, 1].map((v) => ({ v, n: rated.filter((w) => w.rating === v).length }));

  return (
    <section className="card mt-6 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">{t("Avaliação dos jogadores")}</h2>
        <span className="text-xs text-muted">{t("{n} responderam", { n: rows.length })}</span>
      </div>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{t("Ainda sem respostas. Depois do treino, cada jogador dá o esforço, uma nota ao treino e pode dizer o que quer que melhore (no painel dele).")}</p>
      ) : (
        <>
          <div className="mt-3 grid gap-4 sm:grid-cols-[auto_1fr]">
            <div className="grid content-start gap-1">
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-semibold tabular-nums">{avg ? avg.toFixed(1) : "–"}</span>
                <Stars value={avg ? Math.round(avg) : 0} />
              </div>
              <span className="text-xs text-muted">{avg ? t("{label} · {n} notas", { label: t(RATING_LABEL[Math.round(avg)]), n: rated.length }) : t("sem notas")}</span>
              {avgRpe && <span className="text-xs text-muted">{t("Esforço médio {v} — {label}", { v: avgRpe.toFixed(1), label: t(RPE_LABEL[Math.round(avgRpe)]).toLowerCase() })}</span>}
            </div>
            <ul className="grid content-start gap-1 text-xs">
              {dist.map(({ v, n }) => (
                <li key={v} className="grid grid-cols-[2.5rem_1fr_1.5rem] items-center gap-2">
                  <span className="text-muted">{v} ★</span>
                  <span className="h-1.5 overflow-hidden rounded bg-bg"><span className="block h-full bg-brand" style={{ width: `${rated.length ? (n / rated.length) * 100 : 0}%` }} /></span>
                  <span className="text-right tabular-nums text-muted">{n}</span>
                </li>
              ))}
            </ul>
          </div>
          {comments.length > 0 && (
            <div className="mt-4">
              <h3 className="mb-1.5 text-sm font-medium">{t("O que querem que melhore")}</h3>
              <ul className="grid gap-2">
                {comments.map((w) => {
                  const p = players.get(w.playerId);
                  return (
                    <li key={w.id} className="rounded-lg border border-line bg-bg/40 px-3 py-2 text-sm">
                      <div className="mb-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                        <span className="font-medium text-fg">{p ? `#${p.number} ${p.name}` : t("Jogador")}</span>
                        {w.rating ? <Stars value={w.rating} /> : null}
                        {w.rpe ? <span>{t("esforço {v}", { v: w.rpe })}</span> : null}
                      </div>
                      <p className="whitespace-pre-wrap">{w.comment}</p>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
