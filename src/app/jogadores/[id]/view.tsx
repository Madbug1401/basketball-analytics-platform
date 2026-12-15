"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouteId } from "@/lib/route";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { useSeason } from "@/lib/season";
import { eff, fmtMin, fmtPct, reb } from "@/lib/stats";
import { ShotQuality } from "@/components/ShotQuality";
import { zoneModel } from "@/lib/shotQuality";
import { Trend } from "@/components/Trend";
import { Kpi } from "@/components/Kpi";
import { GoalCard } from "@/components/Goals";
import { FeedbackComposer, FeedbackList } from "@/components/Feedback";
import { useAccess } from "@/lib/auth";
import { useTeam } from "@/lib/team";
import { PhysicalProfile } from "@/components/Physical";
import { Mixtape } from "@/components/Mixtape";
import { feed, hasOnlineVideo, HL_LABEL } from "@/lib/highlights";
import { badges, mixtapeOrder, records } from "@/lib/profile";
import { locale, t } from "@/lib/i18n";

type Tab = "resumo" | "jogadas" | "stats" | "fisico" | "mensagens";

export function PlayerPage() {
  const id = useRouteId();
  const player = useLiveQuery(() => db.players.get(id), [id]);
  const s = useSeason(player?.teamId);
  const { team } = useTeam();
  const goals = useLiveQuery(() => db.goals.where("playerId").equals(id).filter((g) => g.active).toArray(), [id]);
  const players = useLiveQuery(async () => (player ? db.players.where("teamId").equals(player.teamId).toArray() : []), [player?.teamId]);
  const access = useAccess(player?.teamId);
  const [composing, setComposing] = useState(false);
  const [tab, setTab] = useState<Tab>("resumo");

  const hl = useMemo(() => {
    if (!s) return [];
    const withVideo = s.games.filter(({ game }) => hasOnlineVideo(game)).map(({ game, events }) => ({ game, events }));
    return feed(withVideo, { playerId: id });
  }, [s, id]);
  const games = useMemo(() => new Map((s?.games ?? []).map(({ game }) => [game.id, game])), [s]);
  const mix = useMemo(() => mixtapeOrder(hl, new Map([...games].map(([k, g]) => [k, g.date]))), [hl, games]);
  const pmap = useMemo(() => new Map((players ?? []).map((p) => [p.id, p])), [players]);

  if (!player || !s) return null;
  const me = access.isPlayer && access.playerId === player.id;
  const canPrivate = access.canEdit || me; // physical profile and messages

  const tot = s.totals.get(id);
  const gp = tot?.gp ?? 0;
  const pg = (v: number) => (gp ? (v / gp).toFixed(1) : "–");
  const log = s.games.map(({ game, stats }) => ({ game, l: stats.players.get(id) })).filter((r) => r.l?.gp);
  const last = log[log.length - 1];
  const shots = s.games.flatMap((g) => g.events).filter((e) => e.type === "SHOT" && e.playerId === id);
  const att = s.attendancePct.get(id);
  const recs = records(s, id);
  const earned = badges(s, id, hl);
  const first = player.name.split(" ")[0];
  const dateOf = (d: string) => new Date(d + "T12:00").toLocaleDateString(locale(), { day: "numeric", month: "short" });

  const tabs: { k: Tab; label: string }[] = [
    { k: "resumo", label: t("Resumo") },
    { k: "jogadas", label: t("Jogadas ({n})", { n: hl.length }) },
    { k: "stats", label: t("Estatísticas") },
    ...(canPrivate ? [{ k: "fisico" as Tab, label: t("Físico") }, { k: "mensagens" as Tab, label: t("Mensagens") }] : []),
  ];

  return (
    <div className="grid gap-5">
      {/* hero */}
      <div>
        <Link href="/equipa" className="tap text-sm text-muted hover:text-fg">← {t("Plantel")}</Link>
        <div className="mt-2 overflow-hidden rounded-2xl border border-line bg-gradient-to-br from-brand/25 via-panel to-panel p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-4">
            <span className="grid h-20 w-20 shrink-0 place-items-center rounded-2xl bg-brand font-mono text-4xl font-black text-black shadow-lg">{player.number}</span>
            <div className="min-w-0 flex-1">
              <div className="text-xs uppercase tracking-widest text-muted">{team ? `${team.name} ${team.category}` : ""}{me ? ` · ${t("o teu perfil")}` : ""}</div>
              <h1 className="truncate text-2xl font-bold sm:text-3xl">{player.name}</h1>
              <p className="text-sm text-muted">
                {[player.position, player.heightCm && `${player.heightCm} cm`, player.birthYear && t("n. {year}", { year: player.birthYear })].filter(Boolean).join(" · ") || "—"}
              </p>
            </div>
            <div className="grid w-full grid-cols-4 gap-2 text-center sm:w-auto">
              {[["PTS", pg(tot?.pts ?? 0)], [t("RT"), pg(tot ? reb(tot) : 0)], ["AST", pg(tot?.ast ?? 0)], [t("Jogos"), String(gp)]].map(([k, v]) => (
                <div key={k} className="rounded-xl bg-black/20 px-3 py-2">
                  <div className="font-mono text-xl font-bold">{v}</div>
                  <div className="text-[10px] uppercase text-muted">{k}</div>
                </div>
              ))}
            </div>
          </div>
          {earned.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {earned.slice(0, 6).map((b) => <span key={b.key} className="rounded-full bg-black/25 px-2.5 py-1 text-xs" title={t(b.detail)}>{b.icon} {t(b.label)}</span>)}
              {earned.length > 6 && <button className="rounded-full bg-black/25 px-2.5 py-1 text-xs text-muted" onClick={() => setTab("resumo")}>+{earned.length - 6}</button>}
            </div>
          )}
        </div>
      </div>

      {/* tabs */}
      <div className="-mx-3 flex gap-1 overflow-x-auto px-3 sm:mx-0 sm:px-0" role="tablist">
        {tabs.map((x) => (
          <button key={x.k} role="tab" aria-selected={tab === x.k} onClick={() => setTab(x.k)}
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm ${tab === x.k ? "border-brand bg-brand/15 text-brand" : "border-line text-muted hover:text-fg"}`}>{x.label}</button>
        ))}
      </div>

      {tab === "resumo" && (
        <>
          <section>
            <h2 className="mb-2 font-semibold">{t("Mixtape de {name}", { name: first })}</h2>
            <Mixtape list={mix} games={games} player={player} players={pmap} season={team?.season} />
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            {last && (
              <section className="card p-4">
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <h2 className="font-semibold">{t("Último jogo")}</h2>
                  <span className="text-xs text-muted">{last.game.home ? "vs" : "@"} {last.game.opponent} · {dateOf(last.game.date)}</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5 text-center sm:grid-cols-8">
                  {[["PTS", last.l!.pts], [t("RT"), reb(last.l!)], ["AST", last.l!.ast], [t("ROU"), last.l!.stl], [t("LC"), `${last.l!.fgm}/${last.l!.fga}`], ["3P", `${last.l!.p3m}/${last.l!.p3a}`], ["MIN", fmtMin(last.l!.min)], [t("EF"), eff(last.l!)]].map(([k, v]) => (
                    <div key={String(k)} className="rounded-md bg-panel-2 px-1 py-1.5">
                      <div className="font-mono text-base font-semibold">{v}</div>
                      <div className="text-[10px] text-muted">{k}</div>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link className="btn h-9 text-xs" href={`/jogos/${last.game.id}/relatorio?jogador=${player.id}`}>📄 {t("Relatório do jogo (PDF)")}</Link>
                  <Link className="btn h-9 text-xs" href={`/highlights?jogo=${last.game.id}&jogador=${player.id}`}>▶ {t("Jogadas deste jogo")}</Link>
                </div>
              </section>
            )}

            {recs.length > 0 && (
              <section className="card p-4">
                <h2 className="mb-2 font-semibold">{t("Recordes da época")}</h2>
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {recs.map((r) => (
                    <li key={r.key}>
                      <Link href={`/jogos/${r.game.id}`} className="block rounded-lg bg-panel-2 px-3 py-2 hover:ring-1 hover:ring-brand">
                        <div className="font-mono text-2xl font-bold">{r.value}</div>
                        <div className="text-xs">{t(r.label)}</div>
                        <div className="text-[10px] text-muted">{r.game.home ? "vs" : "@"} {r.game.opponent} · {dateOf(r.game.date)}</div>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          {earned.length > 0 && (
            <section>
              <h2 className="mb-2 font-semibold">{t("Conquistas")}</h2>
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {earned.map((b) => (
                  <li key={b.key} className="card flex items-center gap-3 p-3">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-panel-2 text-2xl">{b.icon}</span>
                    <div className="min-w-0">
                      <div className="font-semibold">{t(b.label)}</div>
                      <div className="text-xs text-muted">{t(b.detail)}{b.game ? ` · ${b.game.home ? "vs" : "@"} ${b.game.opponent}, ${dateOf(b.game.date)}` : ""}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {goals && goals.length > 0 && (
            <section>
              <h2 className="mb-2 font-semibold">{t("Objetivos")}</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {goals.map((g) => <GoalCard key={g.id} goal={g} season={s} players={new Map([[player.id, player]])} />)}
              </div>
            </section>
          )}
        </>
      )}

      {tab === "jogadas" && (
        <section className="grid gap-3">
          {hl.length === 0 ? <p className="card p-6 text-center text-sm text-muted">{t("Ainda sem jogadas em vídeo.")}</p> : (
            [...new Set(hl.map((h) => h.gameId))].map((gid) => {
              const g = games.get(gid)!;
              const mine = hl.filter((h) => h.gameId === gid);
              return (
                <div key={gid} className="card p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="font-medium">{g.home ? "vs" : "@"} {g.opponent} <span className="text-xs text-muted">· {dateOf(g.date)} · {t("{n} jogadas", { n: mine.length })}</span></div>
                    <Link className="btn h-8 px-3 text-xs" href={`/highlights?jogo=${gid}&jogador=${player.id}`}>▶ {t("Ver em sequência")}</Link>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {mine.map((h) => (
                      <Link key={`${h.id}-${h.kind}`} href={`/jogos/${gid}/logger?${new URLSearchParams({ janela: `${Math.floor(h.start)}-${Math.ceil(h.end)}`, play: "1" })}`}
                        className={`rounded-full border px-2.5 py-1 text-xs hover:border-brand ${h.star ? "border-brand text-brand" : "border-line"}`}>
                        {h.star ? "⭐ " : ""}{t(HL_LABEL[h.kind])} · {h.period}.º
                      </Link>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </section>
      )}

      {tab === "stats" && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
            <Kpi label={t("Jogos")} value={String(gp)} sub={tot?.min ? t("{v} min/jogo", { v: pg(tot.min) }) : undefined} />
            <Kpi label="PTS" value={pg(tot?.pts ?? 0)} />
            <Kpi label={t("RT")} value={pg(tot ? reb(tot) : 0)} />
            <Kpi label={t("AST")} value={pg(tot?.ast ?? 0)} />
            <Kpi label={t("ROU")} value={pg(tot?.stl ?? 0)} />
            <Kpi label={t("PB")} value={pg(tot?.tov ?? 0)} />
            <Kpi label={t("LC %")} value={tot ? fmtPct(tot.fgm, tot.fga) : "–"} sub={tot ? `3P ${fmtPct(tot.p3m, tot.p3a)} · ${t("LL")} ${fmtPct(tot.ftm, tot.fta)}` : undefined} />
            <Kpi label={t("Assiduidade")} value={att === null || att === undefined ? "–" : `${att}%`} />
          </div>
          <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
            <div className="card p-4">
              <h2 className="mb-2 font-semibold">{t("Evolução por jogo")}</h2>
              <Trend
                labels={log.map((r) => r.game.opponent.slice(0, 8))}
                series={[
                  { label: t("Pontos"), color: "#ff7a1a", values: log.map((r) => r.l!.pts) },
                  { label: t("Ressaltos"), color: "#34d399", values: log.map((r) => reb(r.l!)) },
                  { label: t("Assistências"), color: "#60a5fa", values: log.map((r) => r.l!.ast) },
                  { label: t("Eficiência"), color: "#c084fc", values: log.map((r) => eff(r.l!)) },
                ]}
              />
            </div>
            <div className="card p-3">
              <h2 className="mb-2 font-semibold">{t("Lançamentos na época")}</h2>
              <ShotQuality shots={shots} model={zoneModel(s.games.flatMap((g) => g.events))} />
            </div>
          </div>
          <section className="card overflow-x-auto">
            <div className="border-b border-line px-3 py-2"><h2 className="font-semibold">{t("Jogo a jogo")}</h2></div>
            <table className="tbl">
              <thead><tr><th>{t("Jogo")}</th><th>MIN</th><th>PTS</th><th>{t("LC")}</th><th>3P</th><th>{t("LL")}</th><th>{t("RT")}</th><th>{t("AST")}</th><th>{t("ROU")}</th><th>{t("PB")}</th><th>{t("F")}</th><th>+/-</th><th>{t("EF")}</th><th></th></tr></thead>
              <tbody>
                {[...log].reverse().map(({ game, l }) => (
                  <tr key={game.id}>
                    <td><Link className="hover:text-brand" href={`/jogos/${game.id}`}>{game.home ? "vs" : "@"} {game.opponent} <span className="text-muted">· {dateOf(game.date)}</span></Link></td>
                    <td className="text-muted">{fmtMin(l!.min)}</td>
                    <td className="font-semibold">{l!.pts}</td><td>{l!.fgm}/{l!.fga}</td><td>{l!.p3m}/{l!.p3a}</td><td>{l!.ftm}/{l!.fta}</td>
                    <td>{reb(l!)}</td><td>{l!.ast}</td><td>{l!.stl}</td><td>{l!.tov}</td><td>{l!.pf}</td>
                    <td className={l!.pm > 0 ? "text-good" : l!.pm < 0 ? "text-bad" : ""}>{l!.pm > 0 ? "+" : ""}{l!.pm}</td><td>{eff(l!)}</td>
                    <td><Link className="text-xs text-brand" href={`/jogos/${game.id}/relatorio?jogador=${player.id}`} title={t("Relatório do jogo (PDF)")}>PDF</Link></td>
                  </tr>
                ))}
                {log.length === 0 && <tr><td colSpan={14} className="py-6 text-center! text-muted">{t("Ainda sem jogos registados.")}</td></tr>}
              </tbody>
            </table>
          </section>
        </>
      )}

      {tab === "fisico" && canPrivate && <PhysicalProfile player={player} isStaff={access.canEdit} />}

      {tab === "mensagens" && canPrivate && (
        <>
          {access.canEdit && (
            <div className="flex justify-end">
              <button className="btn" onClick={() => setComposing(true)}>✉ {t("Enviar mensagem a {name}", { name: first })}</button>
            </div>
          )}
          <FeedbackList player={player} isMe={me} canEdit={access.canEdit} />
          {player.notes && access.canEdit && <section className="card p-4 text-sm"><h2 className="mb-1 font-semibold">{t("Notas")}</h2><p className="whitespace-pre-wrap text-muted">{player.notes}</p></section>}
        </>
      )}
      {composing && <FeedbackComposer teamId={player.teamId} players={[player]} initial={{ playerId: player.id }} onClose={() => setComposing(false)} />}
    </div>
  );
}
