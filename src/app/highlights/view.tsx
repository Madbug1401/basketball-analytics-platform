"use client";

/* Highlights feed: the good plays of each player, one after the other, like reels.
   Clips come straight from the logged games with an online video (see lib/highlights.ts). */

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import { useTeam } from "@/lib/team";
import { useAccess } from "@/lib/auth";
import { notify } from "@/lib/push";
import { notify as toastDialog } from "@/components/Dialog";
import { feed, hasOnlineVideo, HL_LABEL, playerShort, type Highlight } from "@/lib/highlights";
import { fmtTs, periodLabel } from "@/lib/stats";
import { loadYT, youtubeId, type YTPlayer } from "@/components/VideoPlayer";
import type { Game, Player } from "@/lib/types";
import { locale, t } from "@/lib/i18n";

export function HighlightsPage() {
  const { team } = useTeam();
  const access = useAccess(team?.id);
  const params = useSearchParams();
  const router = useRouter();
  const data = useLiveQuery(async () => {
    if (!team) return null;
    const games = (await db.games.where("teamId").equals(team.id).toArray()).filter(hasOnlineVideo);
    const [events, players] = await Promise.all([
      games.length ? db.events.where("gameId").anyOf(games.map((g) => g.id)).toArray() : [],
      db.players.where("teamId").equals(team.id).toArray(),
    ]);
    return { games: games.map((game) => ({ game, events: events.filter((e) => e.gameId === game.id) })), players };
  }, [team?.id]);

  const mine = access.isPlayer ? access.playerId : undefined;
  const who = params.get("jogador") ?? "";
  const gameId = params.get("jogo") ?? "";
  const setParam = (k: string, v: string) => {
    const q = new URLSearchParams(params.toString());
    if (v) q.set(k, v); else q.delete(k);
    router.replace(`/highlights${q.size ? `?${q}` : ""}`);
  };
  const list = useMemo(() => (data ? feed(data.games, { playerId: who || undefined, gameId: gameId || undefined, withHidden: access.canEdit }) : []), [data, who, gameId, access.canEdit]);
  const players = useMemo(() => new Map((data?.players ?? []).map((p) => [p.id, p])), [data]);
  const games = useMemo(() => new Map((data?.games ?? []).map((g) => [g.game.id, g.game])), [data]);

  const [active, setActive] = useState(0);
  const [muted, setMuted] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const [listKey, setListKey] = useState("");
  const key = `${who}|${gameId}|${list.length}`;
  if (key !== listKey) { setListKey(key); setActive(0); }

  // the card that fills most of the screen is the one playing
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i));
    }, { root: el, threshold: 0.6 });
    el.querySelectorAll("[data-i]").forEach((c) => io.observe(c));
    return () => io.disconnect();
  }, [list]);
  const next = (i: number) => {
    const el = box.current?.querySelector(`[data-i="${i + 1}"]`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (!team || !data) return null;
  const roster = [...players.values()].filter((p) => p.active || data.games.some((g) => g.events.some((e) => e.playerId === p.id))).sort((a, b) => a.number - b.number);
  const gameList = data.games.map((g) => g.game).sort((a, b) => b.date.localeCompare(a.date));

  const warn = async () => {
    const g = games.get(gameId);
    if (!g) return;
    const per = new Map<string, number>();
    for (const h of feed(data.games, { gameId })) per.set(h.playerId, (per.get(h.playerId) ?? 0) + 1);
    for (const [pid, n] of per) {
      void notify({ teamId: team.id, players: [pid], title: t("Highlights: {game}", { game: `${g.home ? "vs" : "@"} ${g.opponent}` }),
        body: n === 1 ? t("Tens 1 jogada nova para ver.") : t("Tens {n} jogadas novas para ver.", { n }), url: `/highlights?jogo=${g.id}&jogador=${pid}`, tag: `hl-${g.id}` });
    }
    void toastDialog(per.size ? t("Aviso enviado a {n} jogadores.", { n: per.size }) : t("Este jogo ainda não tem highlights."));
  };

  return (
    <div className="-mx-3 -my-5 flex h-[calc(100dvh-3.5rem)] flex-col sm:mx-auto sm:-my-6 sm:max-w-3xl sm:pb-4">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 sm:px-0">
        <h1 className="w-full text-lg font-semibold sm:mr-auto sm:w-auto">{t("Highlights")}</h1>
        {mine && (
          <button className={`btn h-9 px-3 text-xs ${who === mine ? "btn-primary" : ""}`} onClick={() => setParam("jogador", who === mine ? "" : mine)}>{t("Os meus")}</button>
        )}
        <select className="input h-9 w-auto min-w-0 max-w-40 flex-1 py-1 text-xs sm:flex-none" value={who} aria-label={t("Jogador")} onChange={(e) => setParam("jogador", e.target.value)}>
          <option value="">{t("Todos os jogadores")}</option>
          {roster.map((p) => <option key={p.id} value={p.id}>#{p.number} {p.name}</option>)}
        </select>
        <select className="input h-9 w-auto min-w-0 max-w-44 flex-1 py-1 text-xs sm:flex-none" value={gameId} aria-label={t("Jogo")} onChange={(e) => setParam("jogo", e.target.value)}>
          <option value="">{t("Todos os jogos")}</option>
          {gameList.map((g) => <option key={g.id} value={g.id}>{g.home ? "vs" : "@"} {g.opponent} · {new Date(g.date + "T12:00").toLocaleDateString(locale(), { day: "numeric", month: "short" })}</option>)}
        </select>
        {access.canEdit && gameId && <button className="btn h-9 px-3 text-xs" onClick={warn}>{t("Avisar os jogadores")}</button>}
      </div>

      {list.length === 0 ? (
        <div className="card mx-3 p-8 text-center text-sm text-muted sm:mx-0">
          {data.games.length === 0
            ? t("Os highlights saem dos jogos registados com vídeo no YouTube (ou link direto). Regista um jogo com o link do vídeo e as jogadas aparecem aqui.")
            : t("Ainda não há jogadas para estes filtros.")}
        </div>
      ) : (
        <div ref={box} className="min-h-0 flex-1 snap-y snap-mandatory overflow-y-scroll overscroll-contain bg-black sm:rounded-xl" aria-label={t("Highlights")}>
          {list.map((h, i) => (
            <Reel key={`${h.id}-${h.kind}`} i={i} h={h} n={list.length} game={games.get(h.gameId)!} player={players.get(h.playerId)} partner={h.partner ? players.get(h.partner) : undefined}
              active={i === active} near={Math.abs(i - active) <= 1} muted={muted} setMuted={setMuted} onEnd={() => next(i)} canEdit={access.canEdit} />
          ))}
        </div>
      )}
    </div>
  );
}

function Reel({ i, h, n, game, player, partner, active, near, muted, setMuted, onEnd, canEdit }: {
  i: number; h: Highlight; n: number; game: Game; player?: Player; partner?: Player; active: boolean; near: boolean;
  muted: boolean; setMuted: (v: boolean) => void; onEnd: () => void; canEdit: boolean;
}) {
  const vid = game.video.kind === "youtube" ? youtubeId(game.video.url) : null;
  const ev = useLiveQuery(() => (canEdit ? db.events.get(h.id) : undefined), [h.id, canEdit]);
  const setHl = (v?: "star" | "hide") => ev && db.events.update(ev.id, { meta: { ...(ev.meta ?? {}), hl: v } });
  const line = h.kind === "ast" ? t("Assistência para {who}", { who: playerShort(partner) }) : partner ? t("Assistência de {who}", { who: playerShort(partner) }) : null;
  return (
    <section data-i={i} className="relative flex h-full snap-start snap-always flex-col justify-center bg-black" aria-label={`${playerShort(player)} — ${t(HL_LABEL[h.kind])}`}>
      <div className="relative w-full">
        {active ? (
          vid ? <YouTubeClip videoId={vid} start={h.start} end={h.end} muted={muted} onEnd={onEnd} />
            : game.video.kind === "url" ? <UrlClip src={game.video.url} start={h.start} end={h.end} muted={muted} onEnd={onEnd} /> : null
        ) : (
          <div className="relative aspect-video w-full bg-neutral-900">
            {vid && near && <img src={`https://i.ytimg.com/vi/${vid}/hqdefault.jpg`} alt="" className="h-full w-full object-cover opacity-50" loading="lazy" />}
            <span className="absolute inset-0 grid place-items-center text-4xl text-white/80">▶</span>
          </div>
        )}
      </div>

      {/* info */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-4 pb-4 pt-16 text-white">
        <div className="text-xs opacity-75">{i + 1} / {n}{h.star ? ` · ⭐ ${t("Destaque")}` : ""}{ev?.meta?.hl === "hide" ? ` · ${t("escondido")}` : ""}</div>
        <div className="text-2xl font-bold">{player ? `#${player.number} ${player.name}` : "?"}</div>
        <div className="text-base font-medium text-brand">{t(HL_LABEL[h.kind])}</div>
        {line && <div className="text-sm opacity-90">{line}</div>}
        <div className="mt-0.5 text-xs opacity-75">
          {game.home ? "vs" : "@"} {game.opponent} · {new Date(game.date + "T12:00").toLocaleDateString(locale(), { day: "numeric", month: "short" })} · {periodLabel(h.period)} · {fmtTs(h.ts)}
        </div>
      </div>

      {/* actions */}
      <div className="absolute right-3 top-3 flex flex-col gap-2">
        <button className="grid h-10 w-10 place-items-center rounded-full border border-white/20 bg-black/60 text-lg text-white" onClick={() => setMuted(!muted)} aria-label={muted ? t("Ligar o som") : t("Desligar o som")}>{muted ? "🔇" : "🔊"}</button>
        <Link className="grid h-10 w-10 place-items-center rounded-full bg-black/60 text-xs font-semibold text-white" aria-label={t("Ver no jogo")} title={t("Ver no jogo")}
          href={`/jogos/${game.id}/logger?${new URLSearchParams({ janela: `${Math.floor(h.start)}-${Math.ceil(h.end)}`, play: "1" })}`}>↗</Link>
        {canEdit && ev && (
          <>
            <button className={`grid h-10 w-10 place-items-center rounded-full text-lg ${ev.meta?.hl === "star" ? "bg-brand text-black" : "bg-black/60 text-white"}`}
              onClick={() => setHl(ev.meta?.hl === "star" ? undefined : "star")} aria-label={t("Destacar")} title={t("Destacar (aparece primeiro)")}>⭐</button>
            <button className={`grid h-10 w-10 place-items-center rounded-full text-sm ${ev.meta?.hl === "hide" ? "bg-bad text-white" : "bg-black/60 text-white"}`}
              onClick={() => setHl(ev.meta?.hl === "hide" ? undefined : "hide")} aria-label={ev.meta?.hl === "hide" ? t("Mostrar outra vez") : t("Esconder dos jogadores")}
              title={ev.meta?.hl === "hide" ? t("Mostrar outra vez") : t("Esconder dos jogadores")}>{ev.meta?.hl === "hide" ? "👁" : "🚫"}</button>
          </>
        )}
      </div>
    </section>
  );
}

/** One YouTube clip that plays muted by default (phones block sound on autoplay) and calls onEnd at the end. */
function YouTubeClip({ videoId, start, end, muted, onEnd }: { videoId: string; start: number; end: number; muted: boolean; onEnd: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<(YTPlayer & { mute?: () => void; unMute?: () => void }) | null>(null);
  const cb = useRef({ onEnd, muted });
  useEffect(() => { cb.current = { onEnd, muted }; });
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadYT().then(() => {
      if (cancelled || !host.current || !window.YT) return;
      const el = document.createElement("div");
      host.current.innerHTML = "";
      host.current.appendChild(el);
      player.current = new window.YT.Player(el, {
        videoId, width: "100%", height: "100%",
        playerVars: { start: Math.floor(start), end: Math.ceil(end), autoplay: 1, mute: 1, playsinline: 1, controls: 0, rel: 0, modestbranding: 1, disablekb: 1, fs: 0, iv_load_policy: 3 },
        events: {
          onReady: (e: { target: YTPlayer & { mute(): void; unMute(): void } }) => { if (cb.current.muted) e.target.mute(); else e.target.unMute(); e.target.playVideo(); },
          onStateChange: (e: { data: number }) => { if (e.data === 0) cb.current.onEnd(); if (e.data === 1) setPaused(false); if (e.data === 2) setPaused(true); },
        },
      }) as YTPlayer & { mute(): void; unMute(): void };
    });
    return () => { cancelled = true; player.current?.destroy?.(); player.current = null; };
  }, [videoId, start, end]);
  useEffect(() => { if (muted) player.current?.mute?.(); else player.current?.unMute?.(); }, [muted]);

  return (
    <div className="relative aspect-video w-full">
      <div ref={host} className="h-full w-full [&_iframe]:h-full [&_iframe]:w-full" />
      {/* tap = pause / play (and keeps the YouTube controls out of the way) */}
      <button className="absolute inset-0 grid place-items-center" aria-label={paused ? t("Reproduzir") : t("Pausa")}
        onClick={() => { const p = player.current; if (!p) return; if (p.getPlayerState() === 1) p.pauseVideo(); else { if (p.getPlayerState() === 0) p.seekTo(start, true); p.playVideo(); } }}>
        {paused && <span className="text-5xl text-white/90">▶</span>}
      </button>
    </div>
  );
}

function UrlClip({ src, start, end, muted, onEnd }: { src: string; start: number; end: number; muted: boolean; onEnd: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  return (
    <video ref={ref} className="aspect-video w-full bg-black" src={`${src}#t=${Math.floor(start)},${Math.ceil(end)}`} autoPlay muted={muted} playsInline
      onLoadedMetadata={(e) => { e.currentTarget.currentTime = start; void e.currentTarget.play().catch(() => {}); }}
      onTimeUpdate={(e) => { if (e.currentTarget.currentTime >= end) { e.currentTarget.pause(); onEnd(); } }}
      onClick={(e) => { const v = e.currentTarget; if (v.paused) void v.play(); else v.pause(); }} />
  );
}
