"use client";

/* Box score by period / half and a side-by-side comparison of the periods. */

import { useMemo, useState } from "react";
import { fmtPct, gameStats, reb, type GameStats, type Line } from "@/lib/stats";
import type { Game, GameEvent, Player } from "@/lib/types";
import { BoxTable, sortRows } from "./BoxScore";
import { t } from "@/lib/i18n";

export type Segment = "all" | "h1" | "h2" | number;

export function segments(game: Game, events: GameEvent[]): Segment[] {
  const maxP = Math.max(game.periods, ...events.map((e) => e.period));
  const half = Math.ceil(game.periods / 2);
  return ["all", ...Array.from({ length: maxP }, (_, i) => i + 1), ...(game.periods >= 2 && half >= 1 ? (["h1", "h2"] as const) : [])];
}

export function segmentLabel(game: Game, s: Segment): string {
  if (s === "all") return t("Jogo");
  if (s === "h1") return t("1.ª parte");
  if (s === "h2") return t("2.ª parte");
  return s <= game.periods ? t("{n}.º per.", { n: s }) : t("Prol. {n}", { n: s - game.periods });
}

/** Events of one segment. The 2nd half includes overtime. */
export function segmentEvents(game: Game, events: GameEvent[], s: Segment) {
  if (s === "all") return events;
  const half = Math.ceil(game.periods / 2);
  const keep = (p: number) => (s === "h1" ? p <= half : s === "h2" ? p > half : p === s);
  return events.filter((e) => keep(e.period));
}

export const segmentStats = (game: Game, events: GameEvent[], s: Segment): GameStats =>
  gameStats(segmentEvents(game, events, s), game.periods, game.periodMinutes);

/** Box score with a period/half picker; also shows the opponent line. */
export function SegmentedBox({ game, events, players }: { game: Game; events: GameEvent[]; players: Player[] }) {
  const [seg, setSeg] = useState<Segment>("all");
  const segs = useMemo(() => segments(game, events), [game, events]);
  const st = useMemo(() => segmentStats(game, events, seg), [game, events, seg]);
  const rows = sortRows(players, st.players);
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{t("Box score")}</h2>
        <div className="flex flex-wrap gap-1" role="tablist" aria-label={t("Período")}>
          {segs.map((s) => (
            <button key={String(s)} role="tab" aria-selected={seg === s} onClick={() => setSeg(s)}
              className={`rounded-full border px-2.5 py-1 text-xs ${seg === s ? "border-brand bg-brand/15 text-brand" : "border-line text-muted hover:text-fg"}`}>
              {segmentLabel(game, s)}
            </button>
          ))}
        </div>
      </div>
      {seg !== "all" && (
        <p className="mb-2 text-sm text-muted">
          {segmentLabel(game, seg)}: <b className="text-fg">{st.us.pts}–{st.opp.pts}</b> ({st.us.pts - st.opp.pts > 0 ? "+" : ""}{st.us.pts - st.opp.pts}) ·{" "}
          {t("adversário: LC {fg} · 3P {p3} · RT {reb} · PB {tov} · F {pf}", { fg: `${st.opp.fgm}/${st.opp.fga}`, p3: `${st.opp.p3m}/${st.opp.p3a}`, reb: reb(st.opp), tov: st.opp.tov, pf: st.opp.pf })}
        </p>
      )}
      {rows.length ? <BoxTable rows={rows} total={st.us} /> : <p className="card p-4 text-sm text-muted">{t("Sem eventos neste período.")}</p>}
    </section>
  );
}

type Metric = { label: string; v: (us: Line, opp: Line) => string; score?: (us: Line, opp: Line) => number };

/** The main numbers of each period and half, side by side. */
export function PeriodCompare({ game, events }: { game: Game; events: GameEvent[] }) {
  const cols = useMemo(() => segments(game, events).filter((s) => s !== "all").map((s) => ({ s, st: segmentStats(game, events, s) })), [game, events]);
  const metrics: Metric[] = [
    { label: t("Pontos marcados"), v: (u) => String(u.pts), score: (u) => u.pts },
    { label: t("Pontos sofridos"), v: (_, o) => String(o.pts), score: (_, o) => -o.pts },
    { label: t("Saldo"), v: (u, o) => `${u.pts - o.pts > 0 ? "+" : ""}${u.pts - o.pts}`, score: (u, o) => u.pts - o.pts },
    { label: t("Lanç. campo"), v: (u) => `${u.fgm}/${u.fga}`, score: (u) => u.fgm },
    { label: t("% campo"), v: (u) => fmtPct(u.fgm, u.fga), score: (u) => (u.fga ? u.fgm / u.fga : -1) },
    { label: t("Triplos"), v: (u) => `${u.p3m}/${u.p3a}`, score: (u) => u.p3m },
    { label: t("Lances livres"), v: (u) => `${u.ftm}/${u.fta}`, score: (u) => u.ftm },
    { label: t("Ressaltos (of.)"), v: (u) => `${reb(u)} (${u.oreb})`, score: (u) => reb(u) },
    { label: t("Ressaltos adv."), v: (_, o) => String(reb(o)), score: (_, o) => -reb(o) },
    { label: t("Assistências"), v: (u) => String(u.ast), score: (u) => u.ast },
    { label: t("Perdas de bola"), v: (u) => String(u.tov), score: (u) => -u.tov },
    { label: t("Roubos"), v: (u) => String(u.stl), score: (u) => u.stl },
    { label: t("Faltas"), v: (u) => String(u.pf), score: (u) => -u.pf },
  ];
  const periodsOnly = cols.filter((c) => typeof c.s === "number");
  return (
    <section className="card overflow-x-auto">
      <div className="border-b border-line px-3 py-2">
        <h2 className="font-semibold">{t("Comparação entre períodos")}</h2>
        <p className="text-xs text-muted">{t("Verde: o melhor período nessa linha; vermelho: o pior.")}</p>
      </div>
      <table className="tbl">
        <thead>
          <tr>
            <th></th>
            {cols.map((c) => <th key={String(c.s)} className={typeof c.s === "number" ? "" : "border-l border-line"}>{segmentLabel(game, c.s)}</th>)}
          </tr>
        </thead>
        <tbody>
          {metrics.map((m) => {
            const scores = periodsOnly.map((c) => m.score?.(c.st.us, c.st.opp) ?? 0);
            const best = Math.max(...scores), worst = Math.min(...scores);
            return (
              <tr key={m.label}>
                <td className="whitespace-nowrap text-muted">{m.label}</td>
                {cols.map((c) => {
                  const sc = m.score?.(c.st.us, c.st.opp) ?? 0;
                  const num = typeof c.s === "number";
                  const tone = num && best !== worst ? (sc === best ? "text-good font-semibold" : sc === worst ? "text-bad" : "") : "";
                  return <td key={String(c.s)} className={`${tone} ${num ? "" : "border-l border-line"}`}>{m.v(c.st.us, c.st.opp)}</td>;
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/** Opponent fouls by jersey number (when the number was noted in the logger). */
export function OppFouls({ events, opponent }: { events: GameEvent[]; opponent: string }) {
  const by = new Map<string, number>();
  let unknown = 0;
  for (const e of events) {
    if (e.type !== "FOUL" || e.side !== "opp") continue;
    if (e.meta?.oppNo) by.set(e.meta.oppNo, (by.get(e.meta.oppNo) ?? 0) + 1);
    else unknown++;
  }
  if (!by.size) return null;
  const list = [...by.entries()].sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]));
  return (
    <section className="card p-3">
      <h2 className="mb-2 text-sm font-semibold">{t("Faltas de {team} por jogador", { team: opponent })}</h2>
      <div className="flex flex-wrap gap-1.5">
        {list.map(([no, n]) => (
          <span key={no} className={`rounded-full border px-2.5 py-1 text-xs ${n >= 5 ? "border-bad text-bad" : n >= 4 ? "border-brand text-brand" : "border-line"}`}>
            #{no} · {n === 1 ? t("1 falta") : t("{n} faltas", { n })}
          </span>
        ))}
        {unknown > 0 && <span className="rounded-full border border-line px-2.5 py-1 text-xs text-muted">{t("sem nº: {n}", { n: unknown })}</span>}
      </div>
    </section>
  );
}
