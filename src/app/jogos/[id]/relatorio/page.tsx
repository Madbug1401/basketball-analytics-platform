import { Suspense } from "react";
import { GameReportPage } from "./view";

// One prerendered shell ("_") so it also opens offline; the view reads the id from the URL.
export function generateStaticParams() {
  return [{ id: "_" }];
}

export default function Page() {
  return <Suspense><GameReportPage /></Suspense>;
}
