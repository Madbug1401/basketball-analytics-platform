"use client";

import Link from "next/link";
import type { ID, Player } from "@/lib/types";
import { eff, fmtMin, fmtPct, reb, type Line } from "@/lib/stats";
import { t } from "@/lib/i18n";
import { SortNote, SortPicker, SortTh, useSort, type SortCol } from "./Sortable";

type Row = { p: Player; l: Line };

export function BoxTable({
  rows,
  total,
  perGame = false,
}: {
  rows: { p: Player; l: Line }[];
  total?: Line;
  perGame?: boolean;
}) {
  const per = (l: Line, v: number) => (perGame ? (l.gp ? v / l.gp : null) : v);
  const pct = (m: number, a: number) => (a ? m / a : null);
  const cols: SortCol<Row>[] = [
    { key: "name", label: t("Nome"), value: (r) => r.p.name },
    ...(perGame ? [{ key: "gp", label: t("Jogos"), value: (r: Row) => r.l.gp, desc: true }] : []),
    { key: "min", label: t("MIN"), value: (r) => (r.l.min ? per(r.l, r.l.min) : null), desc: true },
    { key: "pts", label: t("PTS"), value: (r) => per(r.l, r.l.pts), desc: true },
    { key: "fg", label: t("LC"), value: (r) => per(r.l, r.l.fgm), desc: true },
    { key: "fgp", label: `${t("LC")} %`, value: (r) => pct(r.l.fgm, r.l.fga), desc: true },
    { key: "p3", label: t("3P"), value: (r) => per(r.l, r.l.p3m), desc: true },
    { key: "p3p", label: `${t("3P")} %`, value: (r) => pct(r.l.p3m, r.l.p3a), desc: true },
    { key: "ft", label: t("LL"), value: (r) => per(r.l, r.l.ftm), desc: true },
    { key: "ftp", label: `${t("LL")} %`, value: (r) => pct(r.l.ftm, r.l.fta), desc: true },
    { key: "oreb", label: t("RO"), value: (r) => per(r.l, r.l.oreb), desc: true },
    { key: "dreb", label: t("RD"), value: (r) => per(r.l, r.l.dreb), desc: true },
    { key: "reb", label: t("RT"), value: (r) => per(r.l, reb(r.l)), desc: true },
    { key: "ast", label: t("AST"), value: (r) => per(r.l, r.l.ast), desc: true },
    { key: "stl", label: t("ROU"), value: (r) => per(r.l, r.l.stl), desc: true },
    { key: "blk", label: t("DES"), value: (r) => per(r.l, r.l.blk), desc: true },
    { key: "tov", label: t("PB"), value: (r) => per(r.l, r.l.tov), desc: true },
    { key: "pf", label: t("F"), value: (r) => per(r.l, r.l.pf), desc: true },
    { key: "pm", label: "+/-", value: (r) => per(r.l, r.l.pm), desc: true },
    { key: "eff", label: t("EF"), value: (r) => per(r.l, eff(r.l)), desc: true },
  ];
  const sort = useSort(cols);
  const c = (k: string) => cols.find((x) => x.key === k)!;
  const f = (v: number, gp: number) => (perGame ? (gp ? (v / gp).toFixed(1) : "–") : String(v));
  const cells = (l: Line, gp: number) => (
    <>
      {perGame && <td>{l.gp}</td>}
      <td className="text-muted">{perGame ? (gp && l.min ? (l.min / gp).toFixed(1) : "–") : fmtMin(l.min)}</td>
      <td className="font-semibold">{f(l.pts, gp)}</td>
      <td>{perGame ? f(l.fgm, gp) + "/" + f(l.fga, gp) : `${l.fgm}/${l.fga}`}</td>
      <td className="text-muted">{fmtPct(l.fgm, l.fga)}</td>
      <td>{perGame ? f(l.p3m, gp) + "/" + f(l.p3a, gp) : `${l.p3m}/${l.p3a}`}</td>
      <td className="text-muted">{fmtPct(l.p3m, l.p3a)}</td>
      <td>{perGame ? f(l.ftm, gp) + "/" + f(l.fta, gp) : `${l.ftm}/${l.fta}`}</td>
      <td className="text-muted">{fmtPct(l.ftm, l.fta)}</td>
      <td>{f(l.oreb, gp)}</td>
      <td>{f(l.dreb, gp)}</td>
      <td>{f(reb(l), gp)}</td>
      <td>{f(l.ast, gp)}</td>
      <td>{f(l.stl, gp)}</td>
      <td>{f(l.blk, gp)}</td>
      <td>{f(l.tov, gp)}</td>
      <td>{f(l.pf, gp)}</td>
      <td className={l.pm > 0 ? "text-good" : l.pm < 0 ? "text-bad" : ""}>{perGame ? f(l.pm, gp) : (l.pm > 0 ? "+" : "") + l.pm}</td>
      <td>{f(eff(l), gp)}</td>
    </>
  );
  return (
    <div className="card overflow-x-auto">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2 sm:hidden print:hidden"><SortPicker cols={cols} sort={sort} className="w-full" /></div>
      {sort.s && <div className="hidden border-b border-line px-3 py-1.5 sm:block print:hidden"><SortNote cols={cols} sort={sort} /></div>}
      <table className="tbl">
        <thead>
          <tr>
            <SortTh col={c("name")} sort={sort}>{t("Jogador")}</SortTh>{perGame && <SortTh col={c("gp")} sort={sort}>{t("J")}</SortTh>}
            <SortTh col={c("min")} sort={sort} title={t("Minutos estimados pelo tempo de vídeo")} />
            {["pts", "fg", "fgp", "p3", "p3p", "ft", "ftp", "oreb", "dreb", "reb", "ast", "stl", "blk", "tov", "pf", "pm", "eff"].map((k) =>
              <SortTh key={k} col={c(k)} sort={sort}>{k.endsWith("p") && k !== "pm" ? "%" : undefined}</SortTh>)}
          </tr>
        </thead>
        <tbody>
          {sort.apply(rows).map(({ p, l }) => (
            <tr key={p.id}>
              <td className="whitespace-nowrap">
                <Link href={`/jogadores/${p.id}`} className="-my-1 inline-block py-1 hover:text-brand pointer-coarse:py-2">
                  <span className="mr-2 inline-block w-6 font-mono text-muted">{p.number}</span>{p.name}
                </Link>
              </td>
              {cells(l, perGame ? l.gp : 1)}
            </tr>
          ))}
          {total && (
            <tr className="bg-panel-2/60 font-semibold">
              <td>{t("Equipa")}</td>
              {cells(total, perGame ? total.gp : 1)}
            </tr>
          )}
        </tbody>
      </table>
      <p className="border-t border-line px-3 py-2 text-[11px] text-muted">
        {t("LC lançamentos de campo · RO/RD/RT ressaltos of./def./total · ROU roubos · DES desarmes · PB perdas de bola · EF eficiência (PTS+RT+AST+ROU+DES−falhados−PB) · MIN estimados pelo tempo de vídeo (±1–2 min)")}
      </p>
    </div>
  );
}

export function sortRows(players: Player[], lines: Map<ID, Line>) {
  return players
    .filter((p) => lines.has(p.id))
    .map((p) => ({ p, l: lines.get(p.id)! }))
    .sort((a, b) => a.p.number - b.p.number);
}
