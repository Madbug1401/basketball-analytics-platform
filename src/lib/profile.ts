/* Player profile: season records, badges ("conquistas") and the order of the mixtape. */

import { eff, reb, type Line } from "./stats";
import type { SeasonData } from "./season";
import type { Highlight } from "./highlights";
import type { Game, ID } from "./types";
import { L } from "./i18n";

export interface Record_ { key: string; label: string; value: number; game: Game }

const STATS: { key: string; label: string; get: (l: Line) => number }[] = [
  { key: "pts", label: L("Pontos"), get: (l) => l.pts },
  { key: "reb", label: L("Ressaltos"), get: (l) => reb(l) },
  { key: "ast", label: L("Assistências"), get: (l) => l.ast },
  { key: "stl", label: L("Roubos"), get: (l) => l.stl },
  { key: "p3m", label: L("Triplos"), get: (l) => l.p3m },
  { key: "eff", label: L("Eficiência"), get: (l) => eff(l) },
];

/** Best game of the season for each stat (only stats with at least 1). */
export function records(s: SeasonData, playerId: ID): Record_[] {
  const out: Record_[] = [];
  for (const st of STATS) {
    let best: Record_ | null = null;
    for (const { game, stats } of s.games) {
      const l = stats.players.get(playerId);
      if (!l?.gp) continue;
      const v = st.get(l);
      if (v > 0 && (!best || v > best.value)) best = { key: st.key, label: st.label, value: v, game };
    }
    if (best) out.push(best);
  }
  return out;
}

export interface Badge { key: string; icon: string; label: string; detail: string; game?: Game }

/** Badges the player has earned this season (first game where it happened). */
export function badges(s: SeasonData, playerId: ID, highlights: Highlight[]): Badge[] {
  const out: Badge[] = [];
  const first = (key: string, icon: string, label: string, detail: string, test: (l: Line) => boolean) => {
    const g = s.games.find(({ stats }) => { const l = stats.players.get(playerId); return !!l?.gp && test(l); });
    if (g) out.push({ key, icon, label, detail, game: g.game });
  };
  first("debut", "🏀", L("Estreia"), L("Primeiro jogo registado"), () => true);
  first("three", "🎯", L("Atirador"), L("Primeiro triplo convertido"), (l) => l.p3m > 0);
  first("pts10", "🔥", L("Dois dígitos"), L("10 ou mais pontos num jogo"), (l) => l.pts >= 10);
  first("pts20", "💥", L("Explosão"), L("20 ou mais pontos num jogo"), (l) => l.pts >= 20);
  first("dd", "🧱", L("Duplo-duplo"), L("10+ em duas estatísticas no mesmo jogo"), (l) => [l.pts, reb(l), l.ast, l.stl, l.blk].filter((v) => v >= 10).length >= 2);
  first("ast5", "🎁", L("Generoso"), L("5 ou mais assistências num jogo"), (l) => l.ast >= 5);
  first("reb8", "🪝", L("Dono das tábuas"), L("8 ou mais ressaltos num jogo"), (l) => reb(l) >= 8);
  first("stl3", "🧤", L("Mãos rápidas"), L("3 ou mais roubos num jogo"), (l) => l.stl >= 3);
  first("blk2", "🛡️", L("Muralha"), L("2 ou mais desarmes num jogo"), (l) => l.blk >= 2);
  first("clean", "🧼", L("Sem perdas"), L("Jogou 10+ minutos sem perder a bola"), (l) => l.min >= 10 && l.tov === 0);
  const att = s.attendancePct.get(playerId);
  if (att !== null && att !== undefined && att >= 90) out.push({ key: "att", icon: "📅", label: L("Sempre presente"), detail: L("Assiduidade de 90% ou mais nos treinos") });
  if (highlights.some((h) => h.star)) out.push({ key: "star", icon: "⭐", label: L("Destaque do treinador"), detail: L("Uma jogada destacada pela equipa técnica") });
  return out;
}

/** Mixtape order: the staff's stars first, then the most spectacular plays, then by date/time. */
export function mixtapeOrder(list: Highlight[], dates: Map<ID, string>): Highlight[] {
  return [...list].sort((a, b) => (b.star ? 1 : 0) - (a.star ? 1 : 0) || b.weight - a.weight
    || (dates.get(b.gameId) ?? "").localeCompare(dates.get(a.gameId) ?? "") || a.ts - b.ts);
}
