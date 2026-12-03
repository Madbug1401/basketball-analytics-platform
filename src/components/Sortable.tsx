"use client";

/* Sort a table by clicking its headers (desktop) or with an "Ordenar por" picker (phone).
   Missing values always go to the end, whatever the direction; text sorts alphabetically
   (accents and numbers handled), numbers numerically. */

import { useState } from "react";
import { locale, t } from "@/lib/i18n";

export type SortValue = string | number | null | undefined;
export type SortCol<R> = { key: string; label: string; value: (r: R) => SortValue; desc?: boolean };
export type SortState = { key: string; dir: "asc" | "desc" };

const missing = (v: SortValue) => v === null || v === undefined || v === "" || (typeof v === "number" && !Number.isFinite(v));

export function sortBy<R>(rows: R[], cols: SortCol<R>[], s: SortState | null): R[] {
  const c = s && cols.find((x) => x.key === s.key);
  if (!c || !s) return rows;
  const coll = new Intl.Collator(locale(), { numeric: true, sensitivity: "base" });
  const sign = s.dir === "asc" ? 1 : -1;
  return rows
    .map((r, i) => ({ r, i, v: c.value(r) }))
    .sort((a, b) => {
      const ma = missing(a.v), mb = missing(b.v);
      if (ma || mb) return ma === mb ? a.i - b.i : ma ? 1 : -1;
      const d = typeof a.v === "number" && typeof b.v === "number" ? a.v - b.v : coll.compare(String(a.v), String(b.v));
      return d === 0 ? a.i - b.i : d * sign;
    })
    .map((x) => x.r);
}

export function useSort<R>(cols: SortCol<R>[], initial: SortState | null = null) {
  const [s, setS] = useState<SortState | null>(initial);
  const toggle = (key: string) => {
    const c = cols.find((x) => x.key === key);
    if (!s || s.key !== key) setS({ key, dir: c?.desc ? "desc" : "asc" });
    else setS({ key, dir: s.dir === "asc" ? "desc" : "asc" });
  };
  return { s, setS, toggle, apply: (rows: R[]) => sortBy(rows, cols, s) };
}

/** A clickable header cell with ▲/▼ on the active column. */
export function SortTh<R>({ col, sort, className, title, children }: {
  col: SortCol<R>; sort: ReturnType<typeof useSort<R>>; className?: string; title?: string; children?: React.ReactNode;
}) {
  const on = sort.s?.key === col.key;
  return (
    <th className={className} aria-sort={on ? (sort.s!.dir === "asc" ? "ascending" : "descending") : "none"} title={title}>
      <button type="button" onClick={() => sort.toggle(col.key)}
        className={`-mx-1 inline-flex items-center gap-0.5 whitespace-nowrap rounded px-1 hover:text-fg ${on ? "text-brand" : ""}`}>
        {children ?? col.label}
        <span aria-hidden className={`text-[9px] ${on ? "" : "opacity-0"}`}>{on && sort.s!.dir === "desc" ? "▼" : "▲"}</span>
      </button>
    </th>
  );
}

/** Phone: "Ordenar por" select plus a direction toggle. */
export function SortPicker<R>({ cols, sort, className = "" }: { cols: SortCol<R>[]; sort: ReturnType<typeof useSort<R>>; className?: string }) {
  return (
    <div className={`flex items-center gap-1.5 ${className}`}>
      <label className="shrink-0 text-xs text-muted" htmlFor="sort-by">{t("Ordenar por")}</label>
      <select id="sort-by" className="input h-9 min-w-0 flex-1 py-1 text-sm" value={sort.s?.key ?? ""}
        onChange={(e) => { const c = cols.find((x) => x.key === e.target.value); sort.setS(c ? { key: c.key, dir: c.desc ? "desc" : "asc" } : null); }}>
        <option value="">{t("Número")}</option>
        {cols.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
      </select>
      <button type="button" className="btn h-9 px-3" disabled={!sort.s} onClick={() => sort.s && sort.setS({ ...sort.s, dir: sort.s.dir === "asc" ? "desc" : "asc" })}
        aria-label={sort.s?.dir === "desc" ? t("Ordem decrescente") : t("Ordem crescente")} title={sort.s?.dir === "desc" ? t("Ordem decrescente") : t("Ordem crescente")}>
        {sort.s?.dir === "desc" ? "▼" : "▲"}
      </button>
    </div>
  );
}

/** "Ordenado por Altura ▼" line, so the active criterion is always visible. */
export function SortNote<R>({ cols, sort }: { cols: SortCol<R>[]; sort: ReturnType<typeof useSort<R>> }) {
  const c = sort.s && cols.find((x) => x.key === sort.s!.key);
  if (!c) return null;
  return (
    <span className="text-xs text-muted">
      {t("Ordenado por {col}", { col: c.label })} {sort.s!.dir === "desc" ? "▼" : "▲"} ·{" "}
      <button type="button" className="text-brand hover:underline" onClick={() => sort.setS(null)}>{t("repor")}</button>
    </span>
  );
}
