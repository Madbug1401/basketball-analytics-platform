"use client";

import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, today } from "@/lib/db";
import { pendingSessions, RATING_LABEL, RPE_LABEL, rpeColor, saveRating, saveSession, saveStatus, sessionId, shortDate, statusId, type Session } from "@/lib/load";
import { notify } from "@/lib/push";
import { AVAILABILITY_LABEL, type Availability, type ID } from "@/lib/types";
import { askText } from "./Dialog";
import { t } from "@/lib/i18n";

const ST_STYLE: Record<Availability, string> = {
  ok: "border-good bg-good/15 text-good",
  limited: "border-brand bg-brand/15 text-brand",
  out: "border-bad bg-bad/15 text-bad",
};

/** 1–10 effort buttons. */
export function RpePicker({ value, onPick, compact }: { value?: number; onPick: (v: number) => void; compact?: boolean }) {
  return (
    <div className={`grid grid-cols-5 gap-1 ${compact ? "" : "sm:grid-cols-10"}`} role="radiogroup" aria-label={t("Esforço de 1 a 10")}>
      {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
        <button key={v} role="radio" aria-checked={value === v} title={t(RPE_LABEL[v])} onClick={() => onPick(v)}
          className={`min-h-10 rounded-lg border font-mono text-sm font-semibold ${value === v ? `${rpeColor(v)} border-transparent text-black` : "border-line hover:bg-panel-2"}`}>
          {v}
        </button>
      ))}
    </div>
  );
}

/** Player dashboard: rate the last practice/game and say if they are available. */
export function WellnessCheck({ teamId, playerId }: { teamId: ID; playerId: ID }) {
  const data = useLiveQuery(async () => {
    const since = new Date(Date.now() - 5 * 86400_000).toISOString().slice(0, 10);
    const [practices, games, attendance, mine, agenda] = await Promise.all([
      db.practices.where("teamId").equals(teamId).filter((p) => p.date >= since).toArray(),
      db.games.where("teamId").equals(teamId).filter((g) => g.date >= since).toArray(),
      db.attendance.where("playerId").equals(playerId).toArray(),
      db.wellness.where("playerId").equals(playerId).toArray(),
      db.agenda.where("teamId").equals(teamId).filter((a) => a.kind === "game").toArray(),
    ]);
    const events = games.length ? await db.events.where("gameId").anyOf(games.map((g) => g.id)).toArray() : [];
    return { practices, games, attendance, mine, events, callups: new Map(agenda.filter((a) => a.published).map((a) => [a.id, a.callup ?? []])) };
  }, [teamId, playerId]);
  const [justRated, setJustRated] = useState<{ s: Session; v: number } | null>(null);
  const [step, setStep] = useState<"rate" | "done">("done");
  const [dismissed, setDismissed] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem("bap.rateLater") ?? "[]") as string[]); } catch { return new Set(); }
  });
  if (!data) return null;

  const status = data.mine.find((w) => w.id === statusId(playerId));
  const pending = pendingSessions({ playerId, practices: data.practices, games: data.games, attendance: data.attendance, events: data.events, callups: data.callups, answered: new Set(data.mine.map((w) => w.id)) });
  const s = pending[0];
  // effort already given but the practice not rated yet (e.g. closed the app): offer it again, once
  const unrated = data.mine
    .filter((w) => w.kind === "session" && w.rpe && !w.rating && !w.comment && data.practices.some((p) => p.id === w.refId) && !dismissed.has(w.id))
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const unratedSession = unrated && (() => { const p = data.practices.find((x) => x.id === unrated.refId)!; return { s: { id: p.id, kind: "practice" as const, date: p.date, title: p.title ?? t("Treino"), minutes: p.durationMin ?? 0 }, v: unrated.rpe! }; })();
  const later = (id: string) => { const next = new Set(dismissed).add(id); setDismissed(next); try { localStorage.setItem("bap.rateLater", JSON.stringify([...next].slice(-30))); } catch {} };

  const setStatus = async (st: Availability) => {
    let note: string | undefined;
    if (st !== "ok") {
      const v = await askText(st === "out" ? t("O que se passa? (só a equipa técnica vê)") : t("Porquê? (só a equipa técnica vê)"), { confirmText: t("Guardar") });
      if (v === null) return;
      note = v.trim() || undefined;
    }
    await saveStatus(teamId, playerId, st, note);
    if (st !== "ok" && status?.status !== st) {
      const p = await db.players.get(playerId);
      void notify({ teamId, staff: true, title: `${p ? `#${p.number} ${p.name.split(" ")[0]}` : t("Jogador")}: ${t(AVAILABILITY_LABEL[st]).toLowerCase()}`, body: note ?? t("Atualizou a disponibilidade."), url: "/carga", tag: `status-${playerId}` });
    }
  };

  return (
    <section className="card grid gap-3 p-4">
      {s ? (
        <div>
          <div className="font-semibold">{s.kind === "game" ? t("Como foi o jogo de {date}?", { date: shortDate(s.date) }) : t("Como foi o treino de {date}?", { date: shortDate(s.date) })}</div>
          <p className="mb-2 text-xs text-muted">{s.title} · {t("1 = muito leve, 10 = o máximo que consegues. Ajuda o treinador a gerir o cansaço.")}</p>
          <RpePicker onPick={async (v) => { await saveSession(teamId, playerId, s, v); setJustRated({ s, v }); setStep(s.kind === "practice" ? "rate" : "done"); }} />
        </div>
      ) : justRated && step === "rate" ? (
        <PracticeRating teamId={teamId} playerId={playerId} s={justRated.s} rpe={justRated.v} onDone={() => setStep("done")} />
      ) : !justRated && unratedSession ? (
        <PracticeRating teamId={teamId} playerId={playerId} s={unratedSession.s} rpe={unratedSession.v} onDone={() => later(unrated!.id)} />
      ) : justRated ? (
        <p className="text-sm text-good">{justRated.s.kind === "game"
          ? t("✓ Obrigado! Jogo de {date}: {v} — {label}.", { date: shortDate(justRated.s.date), v: justRated.v, label: t(RPE_LABEL[justRated.v]).toLowerCase() })
          : t("✓ Obrigado! Treino de {date}: {v} — {label}.", { date: shortDate(justRated.s.date), v: justRated.v, label: t(RPE_LABEL[justRated.v]).toLowerCase() })}</p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted">{t("Como estás?")}</span>
        {(Object.keys(AVAILABILITY_LABEL) as Availability[]).map((st) => (
          <button key={st} onClick={() => setStatus(st)} aria-pressed={(status?.status ?? "ok") === st}
            className={`min-h-9 rounded-full border px-3 text-sm ${(status?.status ?? "ok") === st ? ST_STYLE[st] : "border-line text-muted"}`}>
            {t(AVAILABILITY_LABEL[st])}
          </button>
        ))}
        {status?.status && status.status !== "ok" && status.date < today() && <span className="text-[11px] text-muted">{t("desde {date} — atualiza quando melhorares", { date: shortDate(status.date) })}</span>}
      </div>
    </section>
  );
}

/** 1–5 stars. */
export function Stars({ value, onPick, size = "text-3xl" }: { value?: number; onPick?: (v: number) => void; size?: string }) {
  if (!onPick) return <span className="whitespace-nowrap text-brand" aria-label={t("{n} de 5", { n: value ?? 0 })}>{"★".repeat(value ?? 0)}<span className="text-line">{"★".repeat(5 - (value ?? 0))}</span></span>;
  return (
    <div className="flex gap-1" role="radiogroup" aria-label={t("Nota ao treino de 1 a 5")}>
      {[1, 2, 3, 4, 5].map((v) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} title={t(RATING_LABEL[v])} aria-label={`${v} — ${t(RATING_LABEL[v])}`} onClick={() => onPick(v)}
          className={`grid h-11 w-11 place-items-center rounded-lg leading-none ${size} ${value && v <= value ? "text-brand" : "text-line hover:text-muted"}`}>★</button>
      ))}
    </div>
  );
}

/** After the effort: a rating for the practice and what the player would like to improve. */
function PracticeRating({ teamId, playerId, s, rpe, onDone }: { teamId: ID; playerId: ID; s: Session; rpe: number; onDone: () => void }) {
  const [rating, setRating] = useState<number | undefined>();
  const [comment, setComment] = useState("");
  const send = async () => {
    await saveRating(sessionId(s.id, playerId), rating, comment);
    if (comment.trim()) {
      const p = await db.players.get(playerId);
      void notify({ teamId, staff: true, title: t("Comentário ao treino de {date}", { date: shortDate(s.date) }),
        body: `${p ? `#${p.number} ${p.name.split(" ")[0]}` : t("Jogador")}${rating ? ` (${"★".repeat(rating)})` : ""}: ${comment.trim().slice(0, 140)}`, url: `/treinos/${s.id}`, tag: `rating-${s.id}-${playerId}` });
    }
    onDone();
  };
  return (
    <div className="grid gap-2">
      <p className="text-sm text-good">{t("✓ Esforço {v} — {label}.", { v: rpe, label: t(RPE_LABEL[rpe]).toLowerCase() })}</p>
      <div className="font-semibold">{t("Que nota dás ao treino?")}</div>
      <div className="flex flex-wrap items-center gap-3">
        <Stars value={rating} onPick={setRating} />
        {rating && <span className="text-sm text-muted">{t(RATING_LABEL[rating])}</span>}
      </div>
      <label className="text-sm" htmlFor="rate-comment">{t("O que querias que melhorasse? (opcional)")}</label>
      <textarea id="rate-comment" className="input min-h-20" maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)}
        placeholder={t("Ex.: mais tempo de lançamento, explicar melhor o exercício novo…")} />
      <p className="text-[11px] text-muted">{t("Só a equipa técnica vê a tua nota e o comentário.")}</p>
      <div className="flex justify-end gap-2">
        <button className="btn" onClick={onDone}>{t("Agora não")}</button>
        <button className="btn btn-primary" disabled={!rating && !comment.trim()} onClick={send}>{t("Enviar")}</button>
      </div>
    </div>
  );
}
