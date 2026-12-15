/* Highlights: the good plays of every player, cut automatically from the logged events of the
   games that have an online video (YouTube or a direct link). Nothing is stored: the clips are
   the game video between a few seconds before and after the event. The staff can star a play
   (meta.hl = "star", shown first) or hide it (meta.hl = "hide"). */

import { sortEvents } from "./stats";
import type { Game, GameEvent, ID, Player } from "./types";
import { L } from "./i18n";

export type HLKind = "three" | "and1" | "putback" | "two" | "ast" | "stl" | "blk";

export interface Highlight {
  id: ID; // the event id
  gameId: ID;
  playerId: ID;
  kind: HLKind;
  start: number; // video seconds
  end: number;
  ts: number; // the moment of the play
  period: number;
  /** the other player of the play (who assisted / who scored) */
  partner?: ID;
  star: boolean;
  weight: number;
  /** upright cut: where the play is across the frame (set by the staff) */
  focus?: number;
}

export const HL_LABEL: Record<HLKind, string> = {
  three: L("Triplo"), and1: L("Cesto e falta"), putback: L("Ressalto ofensivo e cesto"), two: L("Cesto|jogada"),
  ast: L("Assistência"), stl: L("Roubo de bola"), blk: L("Desarme"),
};

const BEFORE = 6, AFTER = 3;

export const hasOnlineVideo = (g: Game) => g.video.kind === "youtube" || g.video.kind === "url";

/** The highlights of one game, in video order. Hidden ones are left out unless `withHidden`. */
export function gameHighlights(game: Game, events: GameEvent[], withHidden = false): Highlight[] {
  if (!hasOnlineVideo(game)) return [];
  const evs = sortEvents(events).filter((e) => e.side === "us");
  const out: Highlight[] = [];
  const byId = new Map(evs.map((e) => [e.id, e]));
  for (const e of evs) {
    if (!e.playerId) continue;
    const hide = e.meta?.hl === "hide";
    if (hide && !withHidden) continue;
    const star = e.meta?.hl === "star";
    const clip = (kind: HLKind, weight: number, extra: Partial<Highlight> = {}): Highlight => ({
      id: e.id, gameId: game.id, playerId: e.playerId!, kind, ts: e.videoTs, period: e.period,
      start: Math.max(0, e.videoTs - BEFORE), end: e.videoTs + AFTER, star, weight: weight + (star ? 10 : 0), focus: e.meta?.hlx, ...extra,
    });
    if (e.type === "SHOT" && e.meta?.made) {
      const and1 = evs.some((o) => o.type === "FOUL_DRAWN" && o.playerId === e.playerId && Math.abs(o.videoTs - e.videoTs) <= 3);
      const putback = evs.some((o) => o.type === "REB" && o.meta?.off && o.playerId === e.playerId && e.videoTs - o.videoTs >= 0 && e.videoTs - o.videoTs <= 6);
      const ast = evs.find((o) => o.type === "AST" && o.meta?.linkedTo === e.id);
      const kind: HLKind = and1 ? "and1" : e.meta.pts === 3 ? "three" : putback ? "putback" : "two";
      out.push(clip(kind, kind === "two" ? 2 : 4, { partner: ast?.playerId }));
    } else if (e.type === "AST") {
      // the assist clip shows the pass and the basket
      const shot = e.meta?.linkedTo ? byId.get(e.meta.linkedTo) : undefined;
      const at = shot?.videoTs ?? e.videoTs + 1.5;
      out.push(clip("ast", 3, { ts: at, start: Math.max(0, at - BEFORE - 1), end: at + AFTER, partner: shot?.playerId }));
    } else if (e.type === "STL") out.push(clip("stl", 3));
    else if (e.type === "BLK") out.push(clip("blk", 3));
  }
  return out;
}

/** The feed: newest game first; inside a game the starred plays first, then in video order. */
export function feed(games: { game: Game; events: GameEvent[] }[], opts: { playerId?: ID; gameId?: ID; withHidden?: boolean } = {}): Highlight[] {
  const sorted = [...games].sort((a, b) => b.game.date.localeCompare(a.game.date) || b.game.createdAt - a.game.createdAt);
  const out: Highlight[] = [];
  for (const { game, events } of sorted) {
    if (opts.gameId && game.id !== opts.gameId) continue;
    let list = gameHighlights(game, events, opts.withHidden);
    if (opts.playerId) list = list.filter((h) => h.playerId === opts.playerId);
    out.push(...list.filter((h) => h.star), ...list.filter((h) => !h.star));
  }
  return out;
}

export const playerShort = (p?: Player) => (p ? `#${p.number} ${p.name.split(" ")[0]}` : "?");
