"use client";

import Link from "next/link";
import { useRouteId } from "@/lib/route";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, uid } from "@/lib/db";
import type { EventType, Game, GameEvent, ID, PlayTag, Player, Side, VideoNote } from "@/lib/types";
import { describe, fmtTs, periodLabel, pointsOf, sortEvents, walk } from "@/lib/stats";
import { t } from "@/lib/i18n";
import { isThree } from "@/lib/court";
import { Court } from "@/components/Court";
import { EventLog } from "@/components/EventLog";
import { Html5Player, StopwatchPlayer, YouTubePlayer, youtubeId, type PlayerHandle } from "@/components/VideoPlayer";
import { useAccess, useAuth } from "@/lib/auth";
import { askText } from "@/components/Dialog";
import { LineupPicker } from "@/components/LineupPicker";
import { FeedbackComposer } from "@/components/Feedback";
import { CLIP_AFTER, CLIP_BEFORE } from "@/components/EventLog";
import { ACTIONS, type ActionDef } from "@/lib/actions";
import { TagPicker, toggleTag } from "@/components/TagPicker";

type Actor = { kind: "slot"; i: number } | { kind: "player"; id: ID } | { kind: "opp" };

/** wall clock (outside components: only called from handlers) */
const nowMs = () => Date.now();

const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

type Follow =
  | { kind: "assist"; shotId: ID; shooter?: ID }
  | { kind: "rebound"; shotSide: Side; shotId: ID; ft?: boolean }
  | { kind: "foul"; foulId: ID; drawnBy?: ID } // opponent foul: ask the jersey number
  | null;

/** context carried to the next shot/turnover of a team (after a rebound: transition, 2nd chance) */
type Carry = { side: Side; tags: PlayTag[]; until: number } | null;

export function LoggerPageGuarded() {
  return <LoggerPage />;
}

function LoggerPage() {
  const id = useRouteId();
  const game = useLiveQuery(() => db.games.get(id), [id]);
  const players = useLiveQuery(
    async () => (game ? db.players.where("teamId").equals(game.teamId).filter((p) => p.active).sortBy("number") : []),
    [game?.teamId],
  );
  const events = useLiveQuery(() => db.events.where("gameId").equals(id).toArray(), [id]);
  const notes = useLiveQuery(() => db.notes.where("gameId").equals(id).toArray(), [id]);

  if (game === undefined || !players || !events) return null;
  if (!game) return <p className="text-muted">{t("Jogo não encontrado.")}</p>;
  return <Access game={game} players={players} events={events} notes={notes ?? []} />;
}

function Access(props: { game: Game; players: Player[]; events: GameEvent[]; notes: VideoNote[] }) {
  const a = useAccess(props.game.teamId);
  return <Logger {...props} notes={a.canEdit ? props.notes : []} readOnly={!a.canEdit} />;
}

function Logger({ game, players, events, notes, readOnly }: { game: Game; players: Player[]; events: GameEvent[]; notes: VideoNote[]; readOnly: boolean }) {
  const video = useRef<PlayerHandle>(null);
  const [now, setNow] = useState(0);
  const [rate, setRate] = useState(1);
  const [actor, setActor] = useState<Actor>({ kind: "slot", i: 0 });
  const [pendingShot, setPendingShot] = useState<ID | null>(null); // shot waiting for a court click
  const [pendingLoc, setPendingLoc] = useState<{ x: number; y: number } | null>(null); // click waiting for a result
  const [follow, setFollow] = useState<Follow>(null);
  const [carry, setCarry] = useState<Carry>(null);
  const [next, setNext] = useState<"transicao" | "organizado" | null>(null); // continuation picked in the rebound window
  const [oppNo, setOppNo] = useState("");
  const [sub, setSub] = useState<{ out?: ID; in?: ID } | null>(null);
  const [lineupDraft, setLineupDraft] = useState<ID[] | null>(null);
  const [numBuf, setNumBuf] = useState("");
  const [flash, setFlash] = useState<string>("");
  const [help, setHelp] = useState(false);
  const [lastPlay, setLastPlay] = useState<ID | null>(null); // event that can get a context tag
  const [sending, setSending] = useState<GameEvent | null>(null); // play being sent to a player
  const [sendingNote, setSendingNote] = useState<VideoNote | null>(null);
  const { profile } = useAuth();
  const addNote = async () => {
    const ts = video.current?.getTime() ?? now;
    video.current?.pause();
    const text = await askText(t("Nota em {time} (só a equipa técnica vê)", { time: fmtTs(ts) }), { confirmText: t("Guardar") });
    if (!text?.trim()) return;
    await db.notes.add({ id: uid(), teamId: game.teamId, gameId: game.id, videoTs: ts, period: periodNow, text: text.trim(), author: profile?.fullName || undefined, createdAt: nowMs() });
    toast(t("Nota guardada"));
  };

  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const name = useCallback((pid?: ID) => { const p = pid ? byId.get(pid) : undefined; return p ? `#${p.number} ${p.name}` : "?"; }, [byId]);

  // poll the video clock
  useEffect(() => {
    const i = setInterval(() => setNow(video.current?.getTime() ?? 0), 200);
    return () => clearInterval(i);
  }, []);

  const sorted = useMemo(() => sortEvents(events), [events]);

  // state of the game at the current video time
  const state = useMemo(() => {
    const upto = sorted.filter((e) => e.videoTs <= now + 0.05);
    let period = 0;
    let us = 0, opp = 0, teamFouls = { us: 0, opp: 0 };
    const fouls = new Map<ID, number>();
    const onCourt = walk(upto, () => {});
    for (const e of upto) {
      if (e.type === "PERIOD_START") { period = e.period; if (e.period <= game.periods) teamFouls = { us: 0, opp: 0 }; } // FIBA: overtime counts as the 4th period
      const pts = pointsOf(e);
      if (e.side === "us") us += pts; else opp += pts;
      if (e.type === "FOUL") {
        teamFouls[e.side]++;
        if (e.playerId) fouls.set(e.playerId, (fouls.get(e.playerId) ?? 0) + 1);
      }
    }
    return { period, onCourt, us, opp, fouls, teamFouls };
  }, [sorted, now, game.periods]);

  const periodNow = Math.max(1, state.period);
  const started = state.period > 0;
  const bench = players.filter((p) => !state.onCourt.includes(p.id));

  const actorPlayer = (a: Actor = actor): ID | undefined =>
    a.kind === "slot" ? state.onCourt[a.i] : a.kind === "player" ? a.id : undefined;
  const actorSide = (a: Actor = actor): Side => (a.kind === "opp" ? "opp" : "us");

  const toast = (msg: string) => { setFlash(msg); setTimeout(() => setFlash((f) => (f === msg ? "" : f)), 1500); };

  const log = useCallback(
    async (type: EventType, side: Side, playerId: ID | undefined, meta?: GameEvent["meta"], loc?: { x: number; y: number }, ts?: number) => {
      const e: GameEvent = {
        id: uid(), teamId: game.teamId, gameId: game.id, side, playerId, type,
        period: periodNow, videoTs: ts ?? video.current?.getTime() ?? now, meta, createdAt: nowMs(),
        ...(loc ? { x: loc.x, y: loc.y } : {}),
      };
      await db.events.add(e);
      return e;
    },
    [game.teamId, game.id, periodNow, now],
  );

  const doAction = async (def: ActionDef, a: Actor = actor) => {
    const side = actorSide(a);
    const pid = actorPlayer(a);
    if (side === "us" && !pid) return toast(t("Escolhe um jogador (1–5)"));
    let meta = def.meta ? { ...def.meta } : undefined;
    let loc: { x: number; y: number } | undefined;
    if (def.type === "SHOT" && pendingLoc) {
      loc = pendingLoc;
      setPendingLoc(null);
    }
    // context carried from the rebound (transition, 2nd chance) goes onto this team's next shot/turnover
    const ts = video.current?.getTime() ?? now;
    if ((def.type === "SHOT" || def.type === "TOV") && carry && carry.side === side && ts <= carry.until && carry.tags.length) meta = { ...(meta ?? {}), tags: [...carry.tags] };
    if (def.type === "SHOT" || def.type === "TOV" || def.type === "FOUL_DRAWN") setCarry(null);
    const e = await log(def.type, side, pid, meta, loc);
    toast(`${side === "opp" ? t("Adversário") : name(pid)} — ${t(def.label)}`);
    setFollow(null); setNext(null); setOppNo("");
    // shots get their context in the window; turnovers keep the small panel
    setLastPlay(def.type === "TOV" ? e.id : null);
    if (def.type === "SHOT") {
      if (!loc) setPendingShot(e.id);
      if (meta?.made && side === "us") setFollow({ kind: "assist", shotId: e.id, shooter: pid });
      else if (!meta?.made) setFollow({ kind: "rebound", shotSide: side, shotId: e.id });
    } else if (def.type === "FT" && !meta?.made) {
      setFollow({ kind: "rebound", shotSide: side, shotId: e.id, ft: true });
    } else if (def.type === "FOUL_DRAWN" && side === "us") {
      // the matching opponent foul, so their team fouls (and our bonus) are right
      const f = await log("FOUL", "opp", undefined, { linkedTo: e.id }, undefined, ts);
      setFollow({ kind: "foul", foulId: f.id, drawnBy: pid });
    } else if (def.type === "FOUL" && side === "opp") {
      setFollow({ kind: "foul", foulId: e.id });
    }
    meta = undefined;
  };

  const courtClick = async (x: number, y: number) => {
    if (pendingShot) {
      const three = isThree(x, y);
      const shot = events.find((e) => e.id === pendingShot);
      await db.events.update(pendingShot, { x, y });
      if (shot && (shot.meta?.pts === 3) !== three) toast(three ? t("Local marcado (atenção: clique fora da linha de 3)") : t("Local marcado (atenção: clique dentro da linha de 3)"));
      else toast(t("Local do lançamento marcado"));
      setPendingShot(null);
      return;
    }
    setPendingLoc({ x, y });
  };

  const resolveLoc = async (made: boolean) => {
    if (!pendingLoc) return;
    const pts = isThree(pendingLoc.x, pendingLoc.y) ? 3 : 2;
    const def = ACTIONS.find((d) => d.type === "SHOT" && d.meta?.pts === pts && d.meta?.made === made)!;
    await doAction(def);
  };

  const handleFollow = async (slot: number | "opp" | "none"): Promise<boolean> => {
    if (!follow || follow.kind === "foul") return false;
    if (follow.kind === "assist") {
      if (slot === "opp" || slot === "none") { setFollow(null); toast(t("Sem assistência")); return slot === "none"; }
      const pid = state.onCourt[slot];
      if (!pid || pid === follow.shooter) return false;
      // the pass comes just before the basket: place it ~1.5 s earlier in the video
      const shot = events.find((x) => x.id === follow.shotId);
      await log("AST", "us", pid, { linkedTo: follow.shotId }, undefined, shot ? Math.max(0, shot.videoTs - 1.5) : undefined);
      toast(`${name(pid)} — ${t("Assistência")}`);
      setFollow(null);
      return true;
    }
    // rebound (+ how the play went on)
    const shot = events.find((x) => x.id === follow.shotId);
    const ts = video.current?.getTime() ?? now;
    const nextMeta = next ? { next, tags: next === "transicao" ? (["transicao"] as PlayTag[]) : undefined } : {};
    if (slot === "none") {
      setFollow(null); setNext(null);
      return true;
    }
    let rebSide: Side;
    if (slot === "opp") {
      rebSide = "opp";
      await log("REB", "opp", undefined, { off: follow.shotSide === "opp", linkedTo: follow.shotId, ...nextMeta }, undefined, shot && ts < shot.videoTs ? shot.videoTs + 1 : undefined);
      toast(`${t("Adversário")} — ${follow.shotSide === "opp" ? t("Ressalto Of") : t("Ressalto Def")}`);
    } else {
      const pid = state.onCourt[slot];
      if (!pid) return false;
      rebSide = "us";
      await log("REB", "us", pid, { off: follow.shotSide === "us", linkedTo: follow.shotId, ...nextMeta }, undefined, shot && ts < shot.videoTs ? shot.videoTs + 1 : undefined);
      toast(`${name(pid)} — ${follow.shotSide === "us" ? t("Ressalto Of") : t("Ressalto Def")}`);
    }
    // carry the context to the next shot/turnover of the team that got the ball
    const tags: PlayTag[] = [];
    if (next === "transicao") tags.push("transicao");
    if (rebSide === follow.shotSide) tags.push("segunda");
    setCarry(tags.length ? { side: rebSide, tags, until: ts + 30 } : null);
    setFollow(null); setNext(null);
    return true;
  };

  const finishFoul = async (skip = false) => {
    if (follow?.kind !== "foul") return;
    if (skip) { await db.events.delete(follow.foulId); toast(t("Falta do adversário não registada")); }
    else {
      const no = oppNo.trim();
      const f = events.find((x) => x.id === follow.foulId);
      if (no) await db.events.update(follow.foulId, { meta: { ...(f?.meta ?? {}), oppNo: no } });
      toast(no ? t("Falta do adversário nº {n}", { n: no }) : t("Falta do adversário registada"));
    }
    setFollow(null); setOppNo("");
  };

  const doSub = async (outId: ID, inId: ID) => {
    await log("SUB", "us", undefined, { in: inId, out: outId });
    toast(t("Entra {in} · Sai {out}", { in: name(inId), out: name(outId) }));
    setSub(null);
    setNumBuf("");
  };

  const clickOnCourt = (i: number) => {
    const pid = state.onCourt[i];
    if (sub) {
      if (sub.in) doSub(pid, sub.in);
      else setSub({ out: pid });
      return;
    }
    setActor({ kind: "slot", i });
  };

  const clickBench = (p: Player) => {
    if (!started) return;
    if (sub?.out) doSub(sub.out, p.id);
    else setSub({ in: p.id });
  };

  const startPeriod = async (lineup: ID[]) => {
    const next = started ? state.period + 1 : 1;
    await db.events.add({
      id: uid(), teamId: game.teamId, gameId: game.id, side: "us", type: "PERIOD_START",
      period: next, videoTs: video.current?.getTime() ?? now, meta: { lineup }, createdAt: nowMs(),
    });
    setLineupDraft(null);
    toast(t("Início do {n}.º período", { n: next }));
  };

  const undo = async () => {
    const last = [...events].sort((a, b) => b.createdAt - a.createdAt)[0];
    if (!last) return;
    await db.events.delete(last.id);
    setPendingShot(null);
    setFollow(null); setCarry(null);
    toast(t("Anulado: {what}", { what: describe(last, name) }));
  };

  // keyboard
  const handler = useRef<(e: KeyboardEvent) => void>(() => {});
  const onKey = async (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    const k = e.key.toLowerCase();
    const v = video.current;

    if ((e.ctrlKey || e.metaKey) && k === "z") { e.preventDefault(); if (readOnly) return; return undo(); }
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (k === " ") { e.preventDefault(); v?.toggle(); return; }
    if (k === "arrowleft" || k === "arrowright") {
      e.preventDefault();
      const d = (e.shiftKey ? 1 : 5) * (k === "arrowleft" ? -1 : 1);
      v?.nudge(d);
      return;
    }
    if (k === "," || k === ".") {
      const i = RATES.indexOf(rate);
      const r = RATES[Math.min(RATES.length - 1, Math.max(0, (i < 0 ? 2 : i) + (k === "." ? 1 : -1)))];
      v?.setRate(r); setRate(r); toast(t("Velocidade {r}x", { r }));
      return;
    }
    if (k === "?" ) { setHelp((h) => !h); return; }
    if (k === "escape") {
      if (follow?.kind === "foul") return finishFoul();
      if (follow && !pendingShot) { await handleFollow("none"); return; }
      setFollow(null); setPendingShot(null); setPendingLoc(null); setSub(null); setNumBuf(""); setHelp(false); return;
    }
    if (follow?.kind === "foul") return; // typing goes to the number box

    if (readOnly || !started) return;

    // substitution: jersey number typing
    if (sub && /^[0-9]$/.test(k) && (sub.out || sub.in)) {
      setNumBuf((b) => (b + k).slice(-2));
      return;
    }
    if (sub && k === "enter" && numBuf) {
      const p = players.find((pl) => String(pl.number) === numBuf);
      if (!p) { toast(t("Nº {n} não encontrado", { n: numBuf })); setNumBuf(""); return; }
      if (sub.out && !state.onCourt.includes(p.id)) return doSub(sub.out, p.id);
      if (sub.in && state.onCourt.includes(p.id)) return doSub(p.id, sub.in);
      toast(t("Número inválido para esta troca")); setNumBuf("");
      return;
    }
    if (sub && /^[1-5]$/.test(k) && !sub.out && !sub.in) { setSub({ out: state.onCourt[Number(k) - 1] }); return; }

    if (/^[1-5]$/.test(k)) {
      const slot = Number(k) - 1;
      if (await handleFollow(slot)) return;
      setActor({ kind: "slot", i: slot });
      return;
    }
    if (k === "0" || k === "`" || k === "'") {
      if (await handleFollow("opp")) return;
      setActor({ kind: "opp" });
      return;
    }
    if (k === "u") { setSub({}); return; }
    if (k === "n") { e.preventDefault(); return addNote(); }
    if (k === "enter" && pendingLoc) return resolveLoc(true);
    if (k === "backspace" && pendingLoc) { e.preventDefault(); return resolveLoc(false); }

    const def = ACTIONS.find((a) => a.key === k);
    if (def) { e.preventDefault(); return doAction(def); }
  };
  useEffect(() => { handler.current = onKey; });
  useEffect(() => {
    const h = (e: KeyboardEvent) => handler.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const shots = events.filter((e) => e.type === "SHOT" && e.x !== undefined).map((e) => ({
    id: e.id, x: e.x!, y: e.y!, made: !!e.meta?.made, side: e.side, highlight: Math.abs(e.videoTs - now) < 3,
  }));

  const firstStart = sorted.find((e) => e.type === "PERIOD_START");
  const lastEvent = sorted[sorted.length - 1];
  const seekTo = (sec: number) => video.current?.seek(sec);

  const actorLabel = actor.kind === "opp" ? t("Adversário") : name(actorPlayer());

  return (
    <div className={`grid gap-4 ${readOnly ? "mx-auto max-w-5xl" : "xl:grid-cols-[1fr_440px] xl:grid-rows-[auto_1fr]"}`}>
      {/* video (top-left) */}
      <div className="min-w-0 xl:col-start-1 xl:row-start-1">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <Link href={`/jogos/${game.id}`} className="tap text-sm text-muted hover:text-fg">{t("← Estatísticas do jogo")}</Link>
          <div className="flex items-center gap-2 text-xs text-muted">
            <span>{t("Vídeo")} {fmtTs(now)} · {rate}x</span>
            {!readOnly && <button className="btn py-1 text-xs" onClick={addNote}>{t("📝 Nota")} <span className="kbd pointer-coarse:hidden">N</span></button>}
            <button className="btn py-1 text-xs pointer-coarse:hidden" onClick={() => setHelp(true)}>{t("Atalhos")} <span className="kbd">?</span></button>
          </div>
        </div>
        <VideoArea game={game} playerRef={video} readOnly={readOnly} />
        {game.video.kind !== "none" && (
          <div className="mt-2 hidden grid-cols-5 gap-1.5 pointer-coarse:grid">
            <button className="btn px-1 text-xs" onClick={() => video.current?.nudge(-5)} aria-label={t("Recuar 5 segundos")}>−5s</button>
            <button className="btn px-1 text-xs" onClick={() => video.current?.nudge(-1)} aria-label={t("Recuar 1 segundo")}>−1s</button>
            <button className="btn btn-primary px-1" onClick={() => video.current?.toggle()} aria-label={t("Play / pausa")}>▶❚❚</button>
            <button className="btn px-1 text-xs" onClick={() => video.current?.nudge(1)} aria-label={t("Avançar 1 segundo")}>+1s</button>
            <button className="btn px-1 text-xs" onClick={() => video.current?.nudge(5)} aria-label={t("Avançar 5 segundos")}>+5s</button>
            <div className="col-span-5 flex gap-1.5">
              {RATES.map((r) => (
                <button key={r} className={`btn flex-1 px-1 text-xs ${rate === r ? "border-brand text-brand" : ""}`}
                  onClick={() => { video.current?.setRate(r); setRate(r); }}>{r}x</button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* RIGHT: control pad */}
      {!readOnly && (
      <div className="grid h-fit gap-3 xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:sticky xl:top-[4.25rem] xl:max-h-[calc(100vh-5rem)] xl:overflow-y-auto xl:pr-1">
        <div className="card flex items-center justify-between px-4 py-3">
          <div className="text-center">
            <div className="text-xs text-muted">{t("NÓS")}</div>
            <div className="font-mono text-3xl font-bold tabular-nums">{state.us}</div>
            <div className={`text-[10px] ${state.teamFouls.us >= 4 ? "font-semibold text-bad" : "text-muted"}`}>{t("faltas {n}", { n: state.teamFouls.us })}{state.teamFouls.us >= 4 ? ` · ${t("bónus adv.")}` : ""}</div>
          </div>
          <div className="text-center">
            <div className="rounded bg-panel-2 px-2 py-0.5 font-mono text-sm">{started ? periodLabel(periodNow) : "—"}</div>
            <button className="btn mt-2 px-2 py-1 text-xs" onClick={() => setLineupDraft(started ? [...state.onCourt] : [])}>
              {started ? t("Próx. período") : t("Definir 5 inicial")}
            </button>
          </div>
          <div className="text-center">
            <div className="max-w-28 truncate text-xs text-muted">{game.opponent.toUpperCase()}</div>
            <div className="font-mono text-3xl font-bold tabular-nums text-opp">{state.opp}</div>
            <div className={`text-[10px] ${state.teamFouls.opp >= 4 ? "font-semibold text-good" : "text-muted"}`}>{t("faltas {n}", { n: state.teamFouls.opp })}{state.teamFouls.opp >= 4 ? ` · ${t("bónus nosso")}` : ""}</div>
          </div>
        </div>

        {!started && !lineupDraft && (firstStart && lastEvent ? (
            <div className="card border-brand/50 p-4 text-sm">
              {t("Este jogo já tem")} <b>{t("{n} eventos", { n: sorted.length })}</b>. {t("O vídeo está antes do início ({time}).", { time: fmtTs(firstStart.videoTs) })}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button className="btn" onClick={() => seekTo(firstStart.videoTs)}>{t("Ir para o início")}</button>
                <button className="btn btn-primary" onClick={() => seekTo(lastEvent.videoTs + 1)}>{t("Continuar ({time})", { time: fmtTs(lastEvent.videoTs) })}</button>
              </div>
            </div>
          ) : (
            <div className="card border-brand/50 p-4 text-sm">
              <b>{t("Passo 1:")}</b> {t("avança o vídeo até ao salto inicial e define o 5 inicial.")}
              <button className="btn btn-primary mt-3 w-full" onClick={() => setLineupDraft([])}>{t("Definir 5 inicial")}</button>
            </div>
          ))}

        {lineupDraft && (
          <LineupPicker players={players} value={lineupDraft} onChange={setLineupDraft}
            title={started ? t("5 em campo no início do {n}.º período", { n: state.period + 1 }) : t("5 inicial")}
            onConfirm={() => startPeriod(lineupDraft)} onCancel={() => setLineupDraft(null)} />
        )}

        {started && !lineupDraft && (
          <>
            {/* status banner */}
            <div className={`rounded-lg border px-3 py-2 text-sm ${follow || pendingShot || sub || pendingLoc ? "border-brand bg-brand/10" : "border-line bg-panel"}`}>
              {sub ? (
                sub.out ? <>{t("Troca: sai")} <b>{name(sub.out)}</b> — {t("escolhe quem entra (clica ou escreve o nº + Enter)")} {numBuf && <span className="kbd">{numBuf}</span>}</>
                  : sub.in ? <>{t("Troca: entra")} <b>{name(sub.in)}</b> — {t("escolhe quem sai (clica)")}</>
                  : <>{t("Troca: escolhe quem sai")} (<span className="kbd">1</span>–<span className="kbd">5</span> {t("ou clica")})</>
              ) : pendingLoc ? (
                <>{t("Local marcado")} — <span className="kbd">Enter</span> {t("convertido")} · <span className="kbd">⌫</span> {t("falhado")} · {t("ou tecla de lançamento")}</>
              ) : follow?.kind === "assist" ? (
                <>{t("Assistência?")} <span className="kbd">1</span>–<span className="kbd">5</span> · <span className="kbd">Esc</span> {t("sem assist.")}{pendingShot && ` · ${t("clica no campo para o local")}`}</>
              ) : follow?.kind === "rebound" ? (
                <>{t("Ressalto?")} <span className="kbd">1</span>–<span className="kbd">5</span> {t("nós")} · <span className="kbd">0</span> {t("adv.")}{pendingShot && ` · ${t("clica no campo para o local")}`}</>
              ) : pendingShot ? (
                <>{t("Clica no campo onde foi o lançamento")} (<span className="kbd">Esc</span> {t("para saltar")})</>
              ) : (
                <>{t("A registar para:")} <b className={actor.kind === "opp" ? "text-opp" : "text-brand"}>{actorLabel}</b></>
              )}
              {flash && <div className="mt-1 text-xs text-muted">✓ {flash}</div>}
            </div>

            {lastPlay && (() => {
              const ev = events.find((x) => x.id === lastPlay);
              if (!ev) return null;
              return (
                <div className="rounded-lg border border-line bg-panel px-3 py-2">
                  <div className="mb-1.5 flex items-center justify-between text-xs text-muted">
                    <span>{t("Contexto da jogada")} <span className="opacity-70">{t("(opcional)")}</span></span>
                    <button className="tap -my-2 px-1 hover:text-fg" onClick={() => setLastPlay(null)} aria-label={t("Fechar contexto")}>✕</button>
                  </div>
                  <TagPicker compact value={ev.meta?.tags ?? []}
                    onToggle={(tag) => db.events.update(ev.id, { meta: { ...(ev.meta ?? {}), tags: toggleTag(ev.meta?.tags, tag) } })} />
                </div>
              );
            })()}

            {/* on court */}
            <div>
              <div className="mb-1 flex items-center justify-between text-xs text-muted">
                <span>{t("EM CAMPO")}</span>
                <button className={`btn px-2 py-0.5 text-xs ${sub ? "btn-primary" : ""}`} onClick={() => setSub(sub ? null : {})}>
                  {t("Substituição")} <span className="kbd pointer-coarse:hidden">U</span>
                </button>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {[0, 1, 2, 3, 4].map((i) => {
                  const pid = state.onCourt[i];
                  const p = pid ? byId.get(pid) : undefined;
                  const sel = actor.kind === "slot" && actor.i === i;
                  const out = sub?.out === pid;
                  const f = pid ? state.fouls.get(pid) ?? 0 : 0;
                  return (
                    <button key={i} onClick={() => clickOnCourt(i)}
                      className={`relative rounded-lg border px-1 py-2 text-center ${out ? "border-bad bg-bad/15" : sel ? "border-brand bg-brand/15" : "border-line bg-panel hover:border-muted"}`}>
                      <span className="kbd absolute left-1 top-1 pointer-coarse:hidden">{i + 1}</span>
                      <div className="font-mono text-xl font-bold">{p?.number ?? "–"}</div>
                      <div className="truncate text-[11px] text-muted">{p?.name.split(" ")[0] ?? ""}</div>
                      {f > 0 && <div className={`absolute right-1 top-1 text-[10px] ${f >= 4 ? "text-bad" : "text-muted"}`}>{"●".repeat(Math.min(f, 5))}</div>}
                    </button>
                  );
                })}
                <button onClick={() => setActor({ kind: "opp" })}
                  className={`relative rounded-lg border px-1 py-2 text-center ${actor.kind === "opp" ? "border-opp bg-opp/15" : "border-line bg-panel hover:border-muted"}`}>
                  <span className="kbd absolute left-1 top-1 pointer-coarse:hidden">0</span>
                  <div className="font-mono text-xl font-bold text-opp">{t("ADV")}</div>
                  <div className="truncate text-[11px] text-muted">{t("equipa")}</div>
                </button>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {bench.map((p) => (
                  <button key={p.id} onClick={() => clickBench(p)}
                    className={`rounded-md border px-2 py-1 text-xs ${sub?.in === p.id ? "border-good bg-good/15" : "border-line text-muted hover:text-fg"}`}
                    title={t("Clica para fazer entrar")}>
                    #{p.number} {p.name.split(" ")[0]}
                  </button>
                ))}
              </div>
            </div>

            {/* court */}
            <div className="card p-2">
              <Court shots={shots} onPick={courtClick} pending={pendingLoc} className="mx-auto max-w-[340px]" />
              {pendingLoc && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button className="btn border-good text-good" onClick={() => resolveLoc(true)}>{t("✓ Convertido")}</button>
                  <button className="btn border-bad text-bad" onClick={() => resolveLoc(false)}>{t("✗ Falhado")}</button>
                </div>
              )}
              <p className="mt-1 px-1 text-[11px] text-muted">
                {t("Clica no campo e depois escolhe o resultado — 2 ou 3 pontos é detetado pela posição. Ou carrega na tecla e clica o local a seguir.")}
              </p>
            </div>
            {/* actions */}
            <div className="grid grid-cols-4 gap-1.5">
              {ACTIONS.map((a) => (
                <button key={a.key} onClick={() => doAction(a)}
                  className={`flex flex-col items-center gap-0.5 rounded-lg border border-line bg-panel px-1 py-1.5 text-sm font-medium hover:border-muted active:scale-95 ${a.tone === "good" ? "text-good" : a.tone === "bad" ? "text-bad" : ""}`}>
                  <span className="whitespace-nowrap">{t(a.label)}</span>
                  <span className="kbd uppercase pointer-coarse:hidden">{a.key}</span>
                </button>
              ))}
              <button onClick={undo} className="col-span-2 rounded-lg border border-line bg-panel px-1 py-2.5 text-sm text-muted hover:border-muted">
                {t("Anular último")} <span className="kbd pointer-coarse:hidden">Ctrl Z</span>
              </button>
            </div>

          </>
        )}
      </div>
      )}

      {/* event log (below the video on desktop, below the pad on phones) */}
      <div className="min-w-0 xl:col-start-1 xl:row-start-2 [&>.card]:mt-0">
        <EventLog events={sorted} players={players} now={now} name={name} video={video} readOnly={readOnly} onSend={readOnly ? undefined : setSending} notes={notes} onSendNote={readOnly ? undefined : setSendingNote} />
      </div>

      {follow && !pendingShot && !readOnly && (
        <PlayWindow follow={follow} events={events} onCourt={state.onCourt} byId={byId} name={name}
          next={next} setNext={setNext} oppNo={oppNo} setOppNo={setOppNo}
          onPick={(slot) => void handleFollow(slot)} onFoul={(skip) => void finishFoul(skip)} />
      )}
      {help && <HelpOverlay onClose={() => setHelp(false)} />}
      {sendingNote && (
        <FeedbackComposer teamId={game.teamId} players={players} onClose={() => setSendingNote(null)}
          initial={{ gameId: game.id, clipStart: Math.max(0, sendingNote.videoTs - CLIP_BEFORE), clipEnd: sendingNote.videoTs + CLIP_AFTER + 4, text: sendingNote.text,
            context: `${t("Nota em {time}", { time: fmtTs(sendingNote.videoTs) })} · ${periodLabel(sendingNote.period)}` }} />
      )}
      {sending && (
        <FeedbackComposer teamId={game.teamId} players={players} onClose={() => setSending(null)}
          initial={{
            playerId: sending.playerId ?? sending.meta?.in, gameId: game.id, eventIds: [sending.id],
            clipStart: Math.max(0, sending.videoTs - CLIP_BEFORE), clipEnd: sending.videoTs + CLIP_AFTER,
            context: `${fmtTs(sending.videoTs)} · ${periodLabel(sending.period)} · ${sending.side === "opp" ? `${t("Adversário")} — ` : ""}${describe(sending, name)}`,
          }} />
      )}
    </div>
  );
}

/* ---------------- sub components ---------------- */

function VideoArea({ game, playerRef, readOnly }: { game: Game; playerRef: React.Ref<PlayerHandle>; readOnly: boolean }) {
  const [src, setSrc] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const handle = useLiveQuery(() => db.videoHandles.get(game.id), [game.id]);

  useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);

  if (game.video.kind === "youtube") {
    const vid = youtubeId(game.video.url);
    return vid ? <YouTubePlayer ref={playerRef} videoId={vid} /> : <p className="text-bad">{t("Link do YouTube inválido.")}</p>;
  }
  if (game.video.kind === "url") return <Html5Player ref={playerRef} src={game.video.url} />;
  if (game.video.kind === "none") return <StopwatchPlayer ref={playerRef} />;

  // local file
  if (src) return <><Html5Player ref={playerRef} src={src} /><p className="mt-1 text-xs text-muted">{fileName}</p></>;

  const loadFile = async (file: File) => {
    setSrc(URL.createObjectURL(file));
    setFileName(file.name);
    if (!readOnly) await db.games.update(game.id, { video: { kind: "file", fileName: file.name } }); // a player only watches locally
  };

  const pick = async () => {
    const w = window as unknown as { showOpenFilePicker?: (o: unknown) => Promise<FileSystemFileHandle[]> };
    if (w.showOpenFilePicker) {
      try {
        const [h] = await w.showOpenFilePicker({ types: [{ description: t("Vídeo"), accept: { "video/*": [".mp4", ".mov", ".webm", ".mkv"] } }] });
        await db.videoHandles.put({ gameId: game.id, handle: h });
        await loadFile(await h.getFile());
      } catch { /* cancelled */ }
    } else {
      document.getElementById("file-fallback")?.click();
    }
  };

  const reopen = async () => {
    if (!handle) return;
    const h = handle.handle as FileSystemFileHandle & { requestPermission?: (o: unknown) => Promise<string> };
    try {
      if (h.requestPermission && (await h.requestPermission({ mode: "read" })) !== "granted") return;
      await loadFile(await h.getFile());
    } catch { pick(); }
  };

  return (
    <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-line bg-panel p-6 text-center">
      <p className="text-muted">{t("Escolhe o ficheiro de vídeo do jogo (fica só no teu computador).")}</p>
      <div className="flex gap-2">
        {handle && <button className="btn btn-primary" onClick={reopen}>{t("Reabrir {name}", { name: game.video.kind === "file" ? game.video.fileName : t("vídeo") })}</button>}
        <button className={`btn ${handle ? "" : "btn-primary"}`} onClick={pick}>{t("Escolher MP4…")}</button>
      </div>
      <input id="file-fallback" type="file" accept="video/*" className="hidden" onChange={(e) => e.target.files?.[0] && loadFile(e.target.files[0])} />
    </div>
  );
}


/** The window after a basket, a miss or a foul: assist / rebound / context / opponent number. */
function PlayWindow({ follow, events, onCourt, byId, name, next, setNext, oppNo, setOppNo, onPick, onFoul }: {
  follow: NonNullable<Follow>; events: GameEvent[]; onCourt: ID[]; byId: Map<ID, Player>; name: (id?: ID) => string;
  next: "transicao" | "organizado" | null; setNext: (v: "transicao" | "organizado" | null) => void;
  oppNo: string; setOppNo: (v: string) => void;
  onPick: (slot: number | "opp" | "none") => void; onFoul: (skip?: boolean) => void;
}) {
  const shot = follow.kind !== "foul" ? events.find((x) => x.id === follow.shotId) : undefined;
  const drawn = follow.kind === "foul" && follow.drawnBy ? name(follow.drawnBy) : null;
  const title = follow.kind === "assist" ? t("Cesto de {who} — houve assistência?", { who: name(shot?.playerId) })
    : follow.kind === "rebound" ? (follow.ft ? t("Lance livre falhado — quem ganhou o ressalto?") : t("Lançamento falhado — quem ganhou o ressalto?"))
    : drawn ? t("Falta sofrida por {who} — falta de que jogador adversário?", { who: drawn }) : t("Falta do adversário — de que jogador?");
  const tagger = shot && !(follow.kind === "rebound" && follow.ft) && (
    <div>
      <div className="mb-1 text-xs text-muted">{t("Contexto do lançamento")} <span className="opacity-70">{t("(opcional)")}</span></div>
      <TagPicker value={shot.meta?.tags ?? []} onToggle={(tag) => db.events.update(shot.id, { meta: { ...(shot.meta ?? {}), tags: toggleTag(shot.meta?.tags, tag) } })} />
    </div>
  );
  const slotBtn = (i: number, disabled = false) => {
    const pid = onCourt[i]; const p = pid ? byId.get(pid) : undefined;
    return (
      <button key={i} disabled={disabled || !p} onClick={() => onPick(i)}
        className="relative rounded-lg border border-line bg-panel px-1 py-2.5 text-center hover:border-brand disabled:opacity-30">
        <span className="kbd absolute left-1 top-1 pointer-coarse:hidden">{i + 1}</span>
        <div className="font-mono text-lg font-bold">{p?.number ?? "–"}</div>
        <div className="truncate text-[11px] text-muted">{p?.name.split(" ")[0] ?? ""}</div>
      </button>
    );
  };
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-3" role="dialog" aria-modal="true" aria-label={title}>
      <div className="card grid w-full max-w-md gap-4 p-4 shadow-2xl">
        <h3 className="font-semibold">{title}</h3>
        {follow.kind === "assist" && (
          <>
            {tagger}
            <div>
              <div className="mb-1 text-xs text-muted">{t("Assistência de")}</div>
              <div className="grid grid-cols-5 gap-1.5">{[0, 1, 2, 3, 4].map((i) => slotBtn(i, onCourt[i] === follow.shooter))}</div>
              <button className="btn mt-2 w-full" onClick={() => onPick("none")}>{t("Sem assistência")} <span className="kbd pointer-coarse:hidden">Esc</span></button>
            </div>
          </>
        )}
        {follow.kind === "rebound" && (
          <>
            {tagger}
            <div>
              <div className="mb-1 text-xs text-muted">{t("Continuação da jogada")} <span className="opacity-70">{t("(opcional, escolher antes do ressalto)")}</span></div>
              <div className="grid grid-cols-2 gap-1.5">
                {(["transicao", "organizado"] as const).map((v) => (
                  <button key={v} aria-pressed={next === v} onClick={() => setNext(next === v ? null : v)}
                    className={`rounded-lg border px-2 py-2 text-sm ${next === v ? "border-brand bg-brand/15 text-brand" : "border-line text-muted hover:text-fg"}`}>
                    {v === "transicao" ? t("Transição ofensiva") : t("Ataque organizado")}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1 text-xs text-muted">{t("Ressalto de")}</div>
              <div className="grid grid-cols-6 gap-1.5">
                {[0, 1, 2, 3, 4].map((i) => slotBtn(i))}
                <button onClick={() => onPick("opp")} className="relative rounded-lg border border-line bg-panel px-1 py-2.5 text-center hover:border-opp">
                  <span className="kbd absolute left-1 top-1 pointer-coarse:hidden">0</span>
                  <div className="font-mono text-lg font-bold text-opp">{t("ADV")}</div>
                  <div className="truncate text-[11px] text-muted">{t("equipa")}</div>
                </button>
              </div>
              <button className="btn mt-2 w-full" onClick={() => onPick("none")}>{t("Sem ressalto (bola fora, falta…)")} <span className="kbd pointer-coarse:hidden">Esc</span></button>
            </div>
          </>
        )}
        {follow.kind === "foul" && (
          <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); onFoul(); }}>
            <label className="text-xs text-muted" htmlFor="opp-no">{t("Nº da camisola (opcional)")}</label>
            <input id="opp-no" autoFocus className="input text-center font-mono text-2xl" inputMode="numeric" maxLength={3} value={oppNo}
              onChange={(e) => setOppNo(e.target.value.replace(/[^0-9]/g, ""))}
              onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); onFoul(); } }} placeholder="—" />
            <p className="text-[11px] text-muted">{t("A falta conta para as faltas de equipa do adversário. Com o número, ficam também as faltas por jogador.")}</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="btn" onClick={() => onFoul(true)}>{t("Não registar")}</button>
              <button className="btn btn-primary">{oppNo ? t("Guardar nº {n}", { n: oppNo }) : t("Guardar sem nº")} <span className="kbd pointer-coarse:hidden">Enter</span></button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function HelpOverlay({ onClose }: { onClose: () => void }) {
  const rows: [string, string][] = [
    ["1 – 5", t("Escolher jogador em campo (ou assistência / ressalto logo após um lançamento)")],
    ["0", t("Adversário")],
    ["Q / W", t("2 pontos convertido / falhado")],
    ["E / R", t("3 pontos convertido / falhado")],
    ["T / Y", t("Lance livre convertido / falhado")],
    ["O / D", t("Ressalto ofensivo / defensivo")],
    ["A S B P", t("Assistência · Roubo · Desarme · Perda de bola")],
    ["F / G", t("Falta / Falta sofrida")],
    ["U", t("Substituição (depois 1–5 para quem sai e o nº de quem entra + Enter)")],
    [t("Clique no campo"), t("Marca o local; Enter = convertido, ⌫ = falhado")],
    [t("Espaço"), t("Play / pausa")],
    ["← / →", t("Recuar / avançar 5 s (Shift = 1 s)")],
    [", / .", t("Mais lento / mais rápido")],
    ["Ctrl + Z", t("Anular último evento")],
    ["Esc", t("Cancelar o que está pendente")],
    [t("✎ na lista"), t("Editar um evento (jogador, tipo, resultado, tempo)")],
    [t("Ver sequência"), t("Filtra a lista (ex.: perdas do #7) e vê as jogadas seguidas")],
  ];
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={onClose}>
      <div className="card w-full max-w-lg p-5" onClick={(e) => e.stopPropagation()}>
        <h3 className="mb-3 text-lg font-semibold">{t("Atalhos de teclado")}</h3>
        <table className="w-full text-sm">
          <tbody>
            {rows.map(([k, d]) => (
              <tr key={k} className="border-b border-line/50">
                <td className="whitespace-nowrap py-1.5 pr-4 font-mono text-brand">{k}</td>
                <td className="py-1.5 text-muted">{d}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-muted">{t("Fluxo típico:")} <b>2</b> ({t("jogador")}) → <b>Q</b> (2PT ✓) → <b>4</b> ({t("assistência")}) → {t("clique no campo.")} {t("Falhado:")} <b>W</b> → <b>3</b> ({t("ressalto")}).</p>
        <button className="btn mt-4 w-full" onClick={onClose}>{t("Fechar")}</button>
      </div>
    </div>
  );
}
