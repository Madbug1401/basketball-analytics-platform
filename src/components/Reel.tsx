"use client";

/* Pieces of the highlights player shared by the feed and the player's mixtape: framing (upright
   9:16 cut with a slow zoom, YouTube's own bars pushed out of the frame) and the clip players. */

import { useEffect, useRef, useState } from "react";
import { loadYT, type YTPlayer } from "./VideoPlayer";

/** Vertical (phones held upright) or the whole frame; each viewer can switch. */
export function usePortrait() {
  const [p, setP] = useState(() => typeof window !== "undefined" && window.matchMedia("(orientation: portrait)").matches);
  useEffect(() => {
    const m = window.matchMedia("(orientation: portrait)");
    const h = () => setP(m.matches);
    m.addEventListener("change", h);
    return () => m.removeEventListener("change", h);
  }, []);
  return p;
}

export type ClipState = "loading" | "playing" | "paused" | "ended";

/** Frames a 16:9 picture in the card: upright = a 9:16 cut around `focus`; wide = the whole frame.
 *  It is drawn 22 % bigger than the card so YouTube's title bar and logo fall outside, and it zooms in
 *  slowly while the clip plays (the "edited" look). */
export function Frame({ vertical, focus, zoomMs, children }: { vertical: boolean; focus: number; zoomMs: number; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const OVER = 1.22;
  let w: number, h: number;
  if (vertical) { h = box.h * OVER; w = (h * 16) / 9; }
  else { w = Math.min(box.w, (box.h * 16) / 9) * OVER; h = (w * 9) / 16; }
  // centre the play, without showing past the picture's edges
  const left = vertical ? Math.min(0, Math.max(box.w - w, box.w / 2 - focus * w)) : (box.w - w) / 2;
  const top = (box.h - h) / 2;
  return (
    <div ref={ref} className="absolute inset-0 overflow-hidden">
      <div className="absolute inset-0 origin-center" style={zoomMs ? { animation: `reelZoom ${zoomMs}ms linear forwards` } : undefined}>
        {box.w > 0 && <div className="pointer-events-none absolute" style={{ left, top, width: w, height: h }}>{children}</div>}
      </div>
    </div>
  );
}

/** One YouTube clip without YouTube's controls; plays muted by default (phones block sound on autoplay). */
export function YouTubeClip({ videoId, start, end, muted, onEnd, onTime, onState }: {
  videoId: string; start: number; end: number; muted: boolean; onEnd: () => void; onTime: (s: number) => void; onState: (s: ClipState) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<(YTPlayer & { mute?: () => void; unMute?: () => void }) | null>(null);
  const cb = useRef({ onEnd, muted, onTime, onState });
  useEffect(() => { cb.current = { onEnd, muted, onTime, onState }; });

  useEffect(() => {
    let cancelled = false;
    onState("loading");
    loadYT().then(() => {
      if (cancelled || !host.current || !window.YT) return;
      const el = document.createElement("div");
      host.current.innerHTML = "";
      host.current.appendChild(el);
      player.current = new window.YT.Player(el, {
        videoId, width: "100%", height: "100%",
        playerVars: { start: Math.floor(start), end: Math.ceil(end), autoplay: 1, mute: 1, playsinline: 1, controls: 0, rel: 0, modestbranding: 1, disablekb: 1, fs: 0, iv_load_policy: 3, cc_load_policy: 0 },
        events: {
          onReady: (e: { target: YTPlayer & { mute(): void; unMute(): void } }) => { if (cb.current.muted) e.target.mute(); else e.target.unMute(); e.target.playVideo(); },
          onStateChange: (e: { data: number }) => {
            if (e.data === 1) cb.current.onState("playing");
            else if (e.data === 2) cb.current.onState("paused");
            else if (e.data === 0) { cb.current.onState("ended"); cb.current.onEnd(); }
          },
        },
      }) as YTPlayer & { mute(): void; unMute(): void };
    });
    const tick = setInterval(() => { const p = player.current; if (p?.getCurrentTime) cb.current.onTime(p.getCurrentTime()); }, 200);
    const toggle = () => {
      const p = player.current;
      if (!p) return;
      const st = p.getPlayerState();
      if (st === 1) p.pauseVideo();
      else { if (st === 0) p.seekTo(start, true); p.playVideo(); }
    };
    window.addEventListener("reel:toggle", toggle);
    return () => { cancelled = true; clearInterval(tick); window.removeEventListener("reel:toggle", toggle); player.current?.destroy?.(); player.current = null; };
  }, [videoId, start, end]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (muted) player.current?.mute?.(); else player.current?.unMute?.(); }, [muted]);

  return <div ref={host} className="h-full w-full [&_iframe]:pointer-events-none [&_iframe]:h-full [&_iframe]:w-full" />;
}

export function UrlClip({ src, start, end, muted, onEnd, onTime, onState }: {
  src: string; start: number; end: number; muted: boolean; onEnd: () => void; onTime: (s: number) => void; onState: (s: ClipState) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const toggle = () => { const v = ref.current; if (!v) return; if (v.paused) { if (v.currentTime >= end) v.currentTime = start; void v.play(); } else v.pause(); };
    window.addEventListener("reel:toggle", toggle);
    return () => window.removeEventListener("reel:toggle", toggle);
  }, [start, end]);
  return (
    <video ref={ref} className="h-full w-full bg-black object-cover" src={`${src}#t=${Math.floor(start)},${Math.ceil(end)}`} autoPlay muted={muted} playsInline
      onLoadedMetadata={(e) => { e.currentTarget.currentTime = start; void e.currentTarget.play().catch(() => {}); }}
      onPlaying={() => onState("playing")} onPause={() => onState("paused")} onWaiting={() => onState("loading")}
      onTimeUpdate={(e) => { onTime(e.currentTarget.currentTime); if (e.currentTarget.currentTime >= end) { e.currentTarget.pause(); onState("ended"); onEnd(); } }} />
  );
}
