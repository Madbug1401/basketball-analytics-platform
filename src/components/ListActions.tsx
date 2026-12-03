"use client";

/* Edit and delete straight from the lists (Agenda, Jogos, Treinos), with a confirmation that says
   exactly what goes with it. */

import { useEffect, useState } from "react";
import { ask } from "@/components/Dialog";
import { confirmDeleteGame } from "@/components/DeleteGame";
import { db, deletePractice } from "@/lib/db";
import type { Game, Practice } from "@/lib/types";
import { locale, t } from "@/lib/i18n";

const fmtDate = (d: string) => new Date(d + "T12:00").toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });

export async function confirmDeletePractice(p: Practice): Promise<boolean> {
  const [att, info, effort, answers] = await Promise.all([
    db.attendance.where("practiceId").equals(p.id).count(),
    db.agenda.get(p.id),
    db.wellness.filter((w) => w.refId === p.id).count(),
    db.rsvps.where("refId").equals(p.id).count(),
  ]);
  const plan = info?.plan?.length ?? 0;
  const parts = [
    att ? t("{n} registos de presença", { n: att }) : null,
    plan ? t("o plano ({n} exercícios, incluindo o que foi marcado como feito)", { n: plan }) : null,
    effort ? t("{n} respostas de esforço e avaliação dos jogadores", { n: effort }) : null,
    answers ? t("{n} respostas à convocatória", { n: answers }) : null,
    info?.time || info?.location ? t("a hora e o local") : null,
  ].filter(Boolean);
  const lost = parts.length ? `${t("Também é apagado:")}\n• ${parts.join("\n• ")}` : t("O treino ainda não tem presenças, plano nem respostas.");
  const ok = await ask(
    `${t("Apagar o treino \"{title}\" ({date})?", { title: p.title || t("Treino"), date: fmtDate(p.date) })}\n\n${lost}\n${t("Os exercícios da biblioteca não são apagados.")}\n\n${t("Não dá para desfazer.")}`,
    { confirmText: t("Apagar treino"), danger: true },
  );
  if (!ok) return false;
  await deletePractice(p.id);
  return true;
}

export function RowActions({ onEdit, onDelete, label }: { onEdit: () => void; onDelete: () => void; label: string }) {
  return (
    <div className="flex shrink-0 gap-1">
      <button type="button" className="btn px-2.5" onClick={(e) => { e.preventDefault(); e.stopPropagation(); onEdit(); }}
        aria-label={t("Editar {what}", { what: label })} title={t("Editar")}>✎</button>
      <button type="button" className="btn btn-danger px-2.5" onClick={(e) => { e.preventDefault(); e.stopPropagation(); onDelete(); }}
        aria-label={t("Apagar {what}", { what: label })} title={t("Apagar")}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="inline-block align-[-3px]">
          <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
        </svg>
      </button>
    </div>
  );
}

export const deleteEntry = (x: { game?: Game; practice?: Practice }) =>
  x.game ? confirmDeleteGame(x.game) : x.practice ? confirmDeletePractice(x.practice) : Promise.resolve(false);

/** Small dialog to fix the basic data of a game or practice (date, opponent, title…). */
export function EditEntryDialog({ game, practice, onClose }: { game?: Game; practice?: Practice; onClose: () => void }) {
  const [f, setF] = useState({
    date: game?.date ?? practice?.date ?? "",
    opponent: game?.opponent ?? "",
    home: game?.home ?? true,
    competition: game?.competition ?? "",
    title: practice?.title ?? "",
    duration: String(practice?.durationMin ?? ""),
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.date) return;
    if (game) {
      if (!f.opponent.trim()) return;
      await db.games.update(game.id, { date: f.date, opponent: f.opponent.trim(), home: f.home, competition: f.competition.trim() || undefined });
    } else if (practice) {
      await db.practices.update(practice.id, { date: f.date, title: f.title.trim() || undefined, durationMin: Number(f.duration) || undefined });
    }
    onClose();
  };
  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/60 p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={game ? t("Editar jogo") : t("Editar treino")}>
      <form className="card grid w-full max-w-sm gap-3 p-4" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <h2 className="font-semibold">{game ? t("Editar jogo") : t("Editar treino")}</h2>
        <div>
          <label className="label" htmlFor="ed-date">{t("Data")}</label>
          <input id="ed-date" type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required />
        </div>
        {game ? (
          <>
            <div>
              <label className="label" htmlFor="ed-opp">{t("Adversário")}</label>
              <input id="ed-opp" className="input" value={f.opponent} onChange={(e) => setF({ ...f, opponent: e.target.value })} required />
            </div>
            <div className="flex gap-2">
              <button type="button" className={`btn flex-1 ${f.home ? "btn-primary" : ""}`} onClick={() => setF({ ...f, home: true })}>{t("Em casa")}</button>
              <button type="button" className={`btn flex-1 ${!f.home ? "btn-primary" : ""}`} onClick={() => setF({ ...f, home: false })}>{t("Fora")}</button>
            </div>
            <div>
              <label className="label" htmlFor="ed-comp">{t("Competição")}</label>
              <input id="ed-comp" className="input" value={f.competition} onChange={(e) => setF({ ...f, competition: e.target.value })} />
            </div>
          </>
        ) : (
          <>
            <div>
              <label className="label" htmlFor="ed-title">{t("Título")}</label>
              <input id="ed-title" className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="ed-dur">{t("Duração (min)")}</label>
              <input id="ed-dur" className="input" inputMode="numeric" value={f.duration} onChange={(e) => setF({ ...f, duration: e.target.value })} />
            </div>
          </>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>{t("Cancelar")}</button>
          <button className="btn btn-primary">{t("Guardar")}</button>
        </div>
      </form>
    </div>
  );
}
