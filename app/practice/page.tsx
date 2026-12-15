import Link from "next/link";
import { Suspense } from "react";
import { TopBar } from "@/components/TopBar";
import { Practice } from "./Practice";

export const metadata = { title: "Placement practice and code playgrounds · Hotseat" };

export default function PracticePage() {
  return <>
    <TopBar />
    <main id="main" className="page practice">
      <div className="page__head">
        <div><h1>Practice lab</h1><p className="page__sub">Rehearse a placement round or work through a single problem.</p></div>
        <Link className="textlink" href="/settings#account">Account and sync</Link>
      </div>
      <Suspense fallback={<div className="skeleton" />}><Practice /></Suspense>
    </main>
  </>;
}
