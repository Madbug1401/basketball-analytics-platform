"use client";

/* The player's mixtape: all their highlights joined into one video that plays clip after clip,
   with story-style progress bars, the play's label and the game — like an edited reel. */

import { useState } from "react";
import { HL_LABEL, type Highlight } from "@/lib/highlights";
import { youtubeId } from "./VideoPlayer";
import { Frame, UrlClip, usePortrait, YouTubeClip, type ClipState } from "./Reel";
import type { Game, Player } from "@/lib/types";
import { locale, t } from "@/lib/i18n";

export function Mixtape({ list, games, player, players, season }: {
  list: Highlight[]; games: Map<string, Game>; player: Player; players: Map<string, Player>; season?: string;
}) {
  const [top, setTop] = useState(true);
  const clips = top ? list.slice(0, 12) : list;
  const [i, setI] = useState(-1); // -1 = cover
  const [muted, setMuted] = useState(true);
  const [state, setState] = useState<ClipState>("loading");
  const [time, setTime] = useState(0);
  const portrait = usePortrait();
  const [mode, setMode] = useState<"auto" | "vertical" | "wide">("auto");
  const vertical = mode === "auto" ? portrait : mode === "vertical";
  const h = i >= 0 ? clips[i] : undefined;
  const game = h ? games.get(h.gameId) : undefined;
  const vid = game?.video.kind === "youtube" ? youtubeId(game.video.url) : null;
  const total = clips.reduce((a, c) => a + (c.end - c.start), 0);
  const go = (k: number) => { setState("loading"); setI(k >= clips.length ? -1 : Math.max(0, k)); };
  const partner = h?.partner ? players.get(h.partner) : undefined;
  const atPlay = !!h && state === "playing" && time >= h.ts - 0.4;
  const first = player.name.split(" ")[0];

  if (!list.length) {
    return (
      <div className="card p-6 text-center text-sm text-muted">
        {t("Ainda não há jogadas de {name}. Aparecem quando um jogo dele é registado com o vídeo no YouTube (ou link direto).", { name: first })}
      </div>
    );
  }

  return (
    <div className="grid gap-2">
      <div className={`relative mx-auto w-full overflow-hidden rounded-xl bg-black ${vertical ? "aspect-[9/16] max-h-[78vh] max-w-[calc(78vh*9/16)]" : "aspect-video"}`}>
        {h && game && (
          <Frame vertical={vertical} focus={h.focus ?? 0.5} zoomMs={state === "playing" ? (h.end - h.start) * 1000 : 0}>
            {vid ? <YouTubeClip key={`${h.id}-${h.kind}`} videoId={vid} start={h.start} end={h.end} muted={muted} onEnd={() => go(i + 1)} onTime={setTime} onState={setState} />
              : game.video.kind === "url" ? <UrlClip key={`${h.id}-${h.kind}`} src={game.video.url} start={h.start} end={h.end} muted={muted} onEnd={() => go(i + 1)} onTime={setTime} onState={setState} /> : null}
          </Frame>
        )}

        {/* cover (start) and the loading/paused screen, which also hides YouTube's own screens */}
        {(!h || state !== "playing") && (
          <div className="absolute inset-0 grid place-items-center bg-gradient-to-br from-black via-neutral-900 to-black">
            {!h ? (
              <button className="grid place-items-center gap-3 p-6 text-center text-white" onClick={() => go(0)}>
                <span className="text-[11px] font-semibold uppercase tracking-[0.3em] text-white/60">Mixtape{season ? ` · ${season}` : ""}</span>
                <span className="font-mono text-7xl font-black leading-none text-brand">{player.number}</span>
                <span className="text-2xl font-bold uppercase tracking-wide">{player.name}</span>
                <span className="text-sm text-white/70">{t("{n} jogadas · {min} min", { n: clips.length, min: Math.max(1, Math.round(total / 60)) })}</span>
                <span className="mt-2 grid h-14 w-14 place-items-center rounded-full bg-brand text-2xl text-black">▶</span>
              </button>
            ) : state === "loading" ? (
              <span className="h-10 w-10 animate-spin rounded-full border-4 border-white/30 border-t-white" />
            ) : <span className="text-5xl text-white/85">▶</span>}
          </div>
        )}
        {h && <button className="absolute inset-0" aria-label={state === "playing" ? t("Pausa") : t("Reproduzir")} onClick={() => window.dispatchEvent(new CustomEvent("reel:toggle"))} />}

        {/* story-style bars: one per clip */}
        {h && (
          <div className="pointer-events-none absolute inset-x-2 top-2 flex gap-[3px]">
            {clips.map((c, k) => (
              <span key={k} className="h-1 flex-1 overflow-hidden rounded-full bg-white/25">
                <span className="block h-full bg-white" style={{ width: `${k < i ? 100 : k > i ? 0 : Math.min(100, Math.max(0, ((time - c.start) / (c.end - c.start)) * 100))}%` }} />
              </span>
            ))}
          </div>
        )}

        {h && (
          <>
            <div className={`pointer-events-none absolute inset-x-0 top-[22%] text-center transition-all duration-300 ${atPlay ? "scale-100 opacity-100" : "scale-50 opacity-0"}`}>
              <span className="inline-block -skew-x-6 rounded bg-brand px-4 py-1.5 text-2xl font-black uppercase tracking-wide text-black shadow-2xl">{t(HL_LABEL[h.kind])}</span>
            </div>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/60 to-transparent px-4 pb-3 pt-16 text-white">
              <div className="flex items-end gap-3">
                <span className="font-mono text-4xl font-black leading-none text-brand">{player.number}</span>
                <div className="min-w-0">
                  <div className="truncate text-lg font-bold leading-tight">{player.name}</div>
                  <div className="truncate text-xs opacity-80">
                    {t(HL_LABEL[h.kind])}{partner ? ` · ${h.kind === "ast" ? t("para {who}", { who: `#${partner.number}` }) : t("assist. #{n}", { n: partner.number })}` : ""}
                    {game ? ` · ${game.home ? "vs" : "@"} ${game.opponent} · ${new Date(game.date + "T12:00").toLocaleDateString(locale(), { day: "numeric", month: "short" })}` : ""}
                  </div>
                </div>
                <span className="ml-auto font-mono text-xs opacity-70">{i + 1}/{clips.length}</span>
              </div>
            </div>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-1.5">
        <button className="btn h-9 px-3" onClick={() => go(i - 1)} disabled={i <= 0} aria-label={t("Jogada anterior")}>‹</button>
        <button className="btn btn-primary h-9 px-4" onClick={() => (h ? window.dispatchEvent(new CustomEvent("reel:toggle")) : go(0))}>{!h ? `▶ ${t("Ver mixtape")}` : state === "playing" ? "❚❚" : "▶"}</button>
        <button className="btn h-9 px-3" onClick={() => go(i + 1)} disabled={!h} aria-label={t("Jogada seguinte")}>›</button>
        <button className="btn h-9 px-3" onClick={() => setMuted(!muted)} aria-label={muted ? t("Ligar o som") : t("Desligar o som")}>{muted ? "🔇" : "🔊"}</button>
        <button className="btn h-9 px-3" onClick={() => setMode(vertical ? "wide" : "vertical")} aria-label={vertical ? t("Ver o vídeo inteiro") : t("Ver na vertical")}>{vertical ? "⇔" : "⇕"}</button>
        {list.length > 12 && (
          <button className="btn h-9 px-3 text-xs" onClick={() => { setTop(!top); setI(-1); }}>
            {top ? t("Todas as jogadas ({n})", { n: list.length }) : t("Só as melhores 12")}
          </button>
        )}
      </div>
    </div>
  );
}
