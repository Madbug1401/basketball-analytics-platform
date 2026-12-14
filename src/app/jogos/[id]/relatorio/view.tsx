"use client";

/* Printable game report (and one per player with ?jogador=<id>). "Descarregar PDF" opens the
   browser's print dialog, where "Guardar como PDF" makes the file to send to people without the app. */

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { useRouteId } from "@/lib/route";
import { useAccess } from "@/lib/auth";
import { useSeason } from "@/lib/season";
import { eff, fmtMin, fmtPct, gameStats, reb, type Line } from "@/lib/stats";
import { zoneModel } from "@/lib/shotQuality";
import { gameInsights } from "@/lib/insights";
import { reviewItems } from "@/lib/review";
import { possessions as countPossessions } from "@/lib/possessions";
import { BoxTable, sortRows } from "@/components/BoxScore";
import { ShotQuality } from "@/components/ShotQuality";
import { OppFouls, PeriodCompare, segmentLabel, segments, segmentStats } from "@/components/PeriodStats";
import type { Game, GameEvent, Player, Team } from "@/lib/types";
import { locale, t } from "@/lib/i18n";

export function GameReportPage() {
  const id = useRouteId();
  const params = useSearchParams();
  const router = useRouter();
  const playerId = params.get("jogador");
  const data = useLiveQuery(async () => {
    const game = await db.games.get(id);
    if (!game) return { game: null };
    const [players, events, team] = await Promise.all([
      db.players.where("teamId").equals(game.teamId).toArray(),
      db.events.where("gameId").equals(id).toArray(),
      db.teams.get(game.teamId),
    ]);
    return { game, players, events, team };
  }, [id]);
  const access = useAccess(data?.game?.teamId);
  const season = useSeason(data?.game?.teamId);

  if (!data) return null;
  if (!data.game) return <p className="text-muted">{t("Jogo não encontrado.")}</p>;
  const { game, players = [], events = [], team } = data;
  // a player only gets their own individual report
  const pid = access.isPlayer ? access.playerId ?? null : playerId;
  const stats = gameStats(events, game.periods, game.periodMinutes);
  const played = sortRows(players, stats.players).map((r) => r.p);
  const player = pid ? players.find((p) => p.id === pid) : undefined;

  return (
    <div className="report mx-auto grid max-w-5xl gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={`/jogos/${id}`} className="tap text-sm text-muted hover:text-fg">← {t("Estatísticas do jogo")}</Link>
        <div className="flex flex-wrap items-center gap-2">
          {!access.isPlayer && (
            <select className="input h-9 w-auto py-1 text-sm" value={pid ?? ""} aria-label={t("Relatório")}
              onChange={(e) => router.replace(`/jogos/${id}/relatorio${e.target.value ? `?jogador=${e.target.value}` : ""}`)}>
              <option value="">{t("Relatório do jogo")}</option>
              {played.map((p) => <option key={p.id} value={p.id}>{t("Individual: #{n} {name}", { n: p.number, name: p.name })}</option>)}
            </select>
          )}
          <button className="btn btn-primary" onClick={() => window.print()}>{t("Descarregar PDF / Imprimir")}</button>
        </div>
      </div>
      <p className="-mt-3 text-xs text-muted print:hidden">{t("Na janela de impressão escolhe \"Guardar como PDF\" para ter o ficheiro e enviar a quem não usa a app.")}</p>

      {player ? <PlayerSheet game={game} team={team} events={events} player={player} season={season} />
        : <GameSheet game={game} team={team} events={events} players={players} season={season} canSeeReview={access.canEdit} />}
    </div>
  );
}

function Header({ game, team, sub, us, opp }: { game: Game; team?: Team; sub?: string; us: number; opp: number }) {
  const win = us > opp;
  return (
    <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
      <div>
        <div className="text-xs uppercase tracking-wide text-muted">Courtside · {team ? `${team.name} ${team.category} ${team.gender} · ${team.season}` : ""}</div>
        <h1 className="text-xl font-semibold">{sub ?? t("Relatório do jogo")}</h1>
        <p className="text-sm text-muted">
          {game.home ? "vs" : "@"} {game.opponent} · {new Date(game.date + "T12:00").toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" })}
          {game.competition ? ` · ${game.competition}` : ""}
        </p>
      </div>
      <div className="text-right">
        <div className="font-mono text-3xl font-bold tabular-nums">{us}–{opp}</div>
        <div className={`text-sm font-medium ${win ? "text-good" : us < opp ? "text-bad" : "text-muted"}`}>{win ? t("Vitória") : us < opp ? t("Derrota") : t("Empate")}</div>
      </div>
    </div>
  );
}

function Section({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <section className="break-inside-avoid">
      <h2 className="mb-2 text-base font-semibold">{title}</h2>
      {note && <p className="-mt-1 mb-2 text-xs text-muted">{note}</p>}
      {children}
    </section>
  );
}

function GameSheet({ game, team, events, players, season, canSeeReview }: {
  game: Game; team?: Team; events: GameEvent[]; players: Player[]; season: ReturnType<typeof useSeason>; canSeeReview: boolean;
}) {
  const stats = useMemo(() => gameStats(events, game.periods, game.periodMinutes), [events, game]);
  const model = useMemo(() => zoneModel([...(season?.games.flatMap((g) => (g.game.id === game.id ? [] : g.events)) ?? []), ...events]), [season, events, game.id]);
  const insights = useMemo(() => {
    const avg = season ? new Map([...season.totals].map(([pid, l]) => [pid, { ...l, games: l.gp }])) : undefined;
    return events.length ? gameInsights(game, stats, events, players, avg) : [];
  }, [game, stats, events, players, season]);
  const review = useMemo(() => (canSeeReview && events.length ? reviewItems(countPossessions(events), events, players, game.periods).slice(0, 8) : []), [canSeeReview, events, players, game.periods]);
  const segs = segments(game, events).filter((s) => typeof s === "number");
  const us = stats.us, opp = stats.opp;
  const rows: [string, string, string][] = [
    [t("Lançamentos campo"), `${us.fgm}/${us.fga} (${fmtPct(us.fgm, us.fga)})`, `${opp.fgm}/${opp.fga} (${fmtPct(opp.fgm, opp.fga)})`],
    [t("Triplos"), `${us.p3m}/${us.p3a} (${fmtPct(us.p3m, us.p3a)})`, `${opp.p3m}/${opp.p3a} (${fmtPct(opp.p3m, opp.p3a)})`],
    [t("Lances livres"), `${us.ftm}/${us.fta} (${fmtPct(us.ftm, us.fta)})`, `${opp.ftm}/${opp.fta} (${fmtPct(opp.ftm, opp.fta)})`],
    [t("Ressaltos (of.)"), `${reb(us)} (${us.oreb})`, `${reb(opp)} (${opp.oreb})`],
    [t("Assistências"), String(us.ast), String(opp.ast)],
    [t("Perdas de bola"), String(us.tov), String(opp.tov)],
    [t("Roubos"), String(us.stl), String(opp.stl)],
    [t("Faltas"), String(us.pf), String(opp.pf)],
  ];
  if (!events.length) return <><Header game={game} team={team} us={0} opp={0} /><p className="text-muted">{t("Ainda sem eventos.")}</p></>;
  return (
    <>
      <Header game={game} team={team} us={us.pts} opp={opp.pts} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Section title={t("Parciais")}>
          <div className="card overflow-x-auto">
            <table className="tbl">
              <thead><tr><th></th>{segs.map((s) => <th key={String(s)}>{segmentLabel(game, s)}</th>)}<th>{t("T")}</th></tr></thead>
              <tbody>
                <tr><td>{team?.name ?? t("Nós")}</td>{segs.map((s) => <td key={String(s)}>{segmentStats(game, events, s).us.pts}</td>)}<td className="font-bold">{us.pts}</td></tr>
                <tr><td className="text-opp">{game.opponent}</td>{segs.map((s) => <td key={String(s)}>{segmentStats(game, events, s).opp.pts}</td>)}<td className="font-bold">{opp.pts}</td></tr>
              </tbody>
            </table>
          </div>
        </Section>
        <Section title={t("Equipa vs adversário")}>
          <div className="card overflow-x-auto">
            <table className="tbl">
              <thead><tr><th></th><th>{team?.name ?? t("Nós")}</th><th className="text-opp!">{game.opponent}</th></tr></thead>
              <tbody>{rows.map(([k, a, b]) => <tr key={k}><td className="text-muted">{k}</td><td>{a}</td><td>{b}</td></tr>)}</tbody>
            </table>
          </div>
        </Section>
      </div>
      <Section title={t("Box score")}><BoxTable rows={sortRows(players, stats.players)} total={us} /></Section>
      <PeriodCompare game={game} events={events} />
      <OppFouls events={events} opponent={game.opponent} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Section title={t("Lançamentos por zona — nós")}>
          <div className="card p-3"><ShotQuality shots={events.filter((e) => e.type === "SHOT" && e.side === "us")} model={model} /></div>
        </Section>
        <Section title={t("Lançamentos por zona — adversário")}>
          <div className="card p-3"><ShotQuality shots={events.filter((e) => e.type === "SHOT" && e.side === "opp")} model={model} opp /></div>
        </Section>
      </div>
      {insights.length > 0 && (
        <Section title={t("Leitura do jogo")}>
          <ul className="grid gap-2 sm:grid-cols-2">
            {insights.map((it, i) => (
              <li key={i} className={`card border-l-4 px-3 py-2 ${it.tone === "good" ? "border-l-good" : it.tone === "bad" ? "border-l-bad" : "border-l-opp"}`}>
                <div className="text-sm font-semibold">{it.title}</div>
                <p className="text-xs text-muted">{it.text}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {review.length > 0 && (
        <Section title={t("Aspetos a rever")}>
          <ul className="card divide-y divide-line/60">
            {review.map((r, i) => (
              <li key={i} className="flex gap-3 px-3 py-2 text-sm">
                <span className={`w-1.5 shrink-0 rounded ${r.tone === "good" ? "bg-good" : "bg-bad"}`} />
                <span><b>{r.title}</b> <span className="text-muted">— {r.detail}</span></span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <p className="text-center text-[11px] text-muted">{t("Gerado pelo Courtside a {date}. Minutos estimados pelo tempo de vídeo.", { date: new Date().toLocaleDateString(locale()) })}</p>
    </>
  );
}

function PlayerSheet({ game, team, events, player, season }: { game: Game; team?: Team; events: GameEvent[]; player: Player; season: ReturnType<typeof useSeason> }) {
  const stats = useMemo(() => gameStats(events, game.periods, game.periodMinutes), [events, game]);
  const model = useMemo(() => zoneModel([...(season?.games.flatMap((g) => g.events) ?? []), ...events]), [season, events]);
  const l = stats.players.get(player.id);
  const segs = segments(game, events).filter((s) => s !== "all");
  const avg = season?.totals.get(player.id);
  const per = (v: number) => (avg?.gp ? (v / avg.gp).toFixed(1) : "–");
  if (!l?.gp) return <><Header game={game} team={team} sub={`#${player.number} ${player.name}`} us={stats.us.pts} opp={stats.opp.pts} /><p className="text-muted">{t("Não jogou neste jogo.")}</p></>;
  const chips: [string, string][] = [
    ["PTS", String(l.pts)], [t("RT"), String(reb(l))], ["AST", String(l.ast)], [t("ROU"), String(l.stl)], [t("DES"), String(l.blk)], [t("PB"), String(l.tov)],
    [t("LC"), `${l.fgm}/${l.fga}`], ["3P", `${l.p3m}/${l.p3a}`], [t("LL"), `${l.ftm}/${l.fta}`], ["MIN", fmtMin(l.min)], ["+/-", `${l.pm > 0 ? "+" : ""}${l.pm}`], [t("EF"), String(eff(l))],
  ];
  const cmp: [string, number, string][] = avg?.gp ? [
    ["PTS", l.pts, per(avg.pts)], [t("Ressaltos"), reb(l), per(reb(avg))], [t("Assistências"), l.ast, per(avg.ast)], [t("Perdas de bola"), l.tov, per(avg.tov)], [t("Eficiência"), eff(l), per(eff(avg))],
  ] : [];
  const line = (x?: Line) => x && x.gp ? x : null;
  return (
    <>
      <Header game={game} team={team} sub={t("Relatório individual — #{n} {name}", { n: player.number, name: player.name })} us={stats.us.pts} opp={stats.opp.pts} />
      <Section title={t("Números do jogo")}>
        <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
          {chips.map(([k, v]) => (
            <div key={k} className="card px-1 py-2 text-center">
              <div className="font-mono text-lg font-semibold leading-tight">{v}</div>
              <div className="text-[10px] text-muted">{k}</div>
            </div>
          ))}
        </div>
        <p className="mt-1 text-[11px] text-muted">{t("% campo {fg} · 3P {p3} · LL {ft}", { fg: fmtPct(l.fgm, l.fga), p3: fmtPct(l.p3m, l.p3a), ft: fmtPct(l.ftm, l.fta) })}</p>
      </Section>
      <div className="grid gap-4 sm:grid-cols-2">
        <Section title={t("Produção por período")}>
          <div className="card overflow-x-auto">
            <table className="tbl">
              <thead><tr><th></th><th>PTS</th><th>{t("LC")}</th><th>3P</th><th>{t("LL")}</th><th>{t("RT")}</th><th>AST</th><th>{t("PB")}</th><th>+/-</th></tr></thead>
              <tbody>
                {segs.map((s) => {
                  const x = line(segmentStats(game, events, s).players.get(player.id));
                  return (
                    <tr key={String(s)} className={typeof s === "number" ? "" : "bg-panel-2/50"}>
                      <td>{segmentLabel(game, s)}</td>
                      {x ? <><td className="font-semibold">{x.pts}</td><td>{x.fgm}/{x.fga}</td><td>{x.p3m}/{x.p3a}</td><td>{x.ftm}/{x.fta}</td><td>{reb(x)}</td><td>{x.ast}</td><td>{x.tov}</td><td>{x.pm > 0 ? "+" : ""}{x.pm}</td></>
                        : <td colSpan={8} className="text-center! text-muted">{t("não jogou")}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Section>
        <Section title={t("Lançamentos por zona")}>
          <div className="card p-3"><ShotQuality shots={events.filter((e) => e.type === "SHOT" && e.side === "us" && e.playerId === player.id)} model={model} /></div>
        </Section>
      </div>
      {cmp.length > 0 && (
        <Section title={t("Comparado com a média da época")} note={t("Média em {n} jogos.", { n: avg!.gp })}>
          <div className="card overflow-x-auto">
            <table className="tbl">
              <thead><tr><th></th><th>{t("Este jogo")}</th><th>{t("Média")}</th></tr></thead>
              <tbody>
                {cmp.map(([k, v, a]) => {
                  const better = k === t("Perdas de bola") ? v < Number(a) : v > Number(a);
                  return <tr key={k}><td className="text-muted">{k}</td><td className={better ? "font-semibold text-good" : v === Number(a) ? "" : "text-bad"}>{v}</td><td>{a}</td></tr>;
                })}
              </tbody>
            </table>
          </div>
        </Section>
      )}
      <p className="text-center text-[11px] text-muted">{t("Gerado pelo Courtside a {date}. Minutos estimados pelo tempo de vídeo.", { date: new Date().toLocaleDateString(locale()) })}</p>
    </>
  );
}
