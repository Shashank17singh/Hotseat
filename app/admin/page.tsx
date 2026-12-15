"use client";

import { useEffect, useState } from "react";
import { TopBar } from "@/components/TopBar";
import type { Snapshot } from "../api/admin/route";

export default function Usage() {
  const [data, setData] = useState<Snapshot>();
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!data) return;
    const lock = () => setData(undefined);
    const timer = window.setTimeout(lock, 15 * 60_000);
    window.addEventListener("pagehide", lock);
    return () => { window.clearTimeout(timer); window.removeEventListener("pagehide", lock); };
  }, [data]);
  async function open(form: HTMLFormElement) {
    const code = String(new FormData(form).get("ticket")).trim();
    form.reset();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin", { method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({code}), cache:"no-store", credentials:"omit", redirect:"error", signal:AbortSignal.timeout(20000) });
      if (response.ok) setData(await response.json());
      else setError([400,401].includes(response.status) ? "Invalid, used or expired code." : "Dashboard unavailable. Try later.");
    } catch { setError("Could not reach the dashboard. Check your connection."); }
    finally { setBusy(false); }
  }
  const rows = data?.daily.slice(-days).reverse() ?? [];
  const total = (key: "registrations" | "writes" | "resets") => rows.reduce((n, row) => n + row[key], 0);
  return <><TopBar /><main className="page practice" id="main">
    <div className="page__head"><div><h1>Hotseat usage</h1><p className="page__sub">Owner dashboard · All dates in UTC</p></div>
      {data && <button className="btn" onClick={() => setData(undefined)}>Lock dashboard</button>}</div>
    {!data ? <section className="lab-panel">
      <h2>Owner access</h2>
      <p>Run this query in your Supabase SQL editor. The code works once and expires in ten minutes.</p>
      <code style={{overflowWrap:"anywhere"}}>select hotseat_private.issue_dashboard_code();</code>
      <form method="post" className="account-form" onSubmit={e => { e.preventDefault(); void open(e.currentTarget); }}>
        <label className="field">One-time code<input className="input" type="password" autoComplete="off" name="ticket" required /></label>
        <button className="btn btn--primary" disabled={busy}>{busy ? "Checking…" : "View usage"}</button>
      </form>
      {error && <p className="notice" role="alert">{error}</p>}
    </section> : <>
      <section className="lab-panel">
        <h2>{data.accounts} accounts</h2>
        <p>{data.protected} with an active recovery code · {data.groups} synced profiles including guests · {(data.bytes/1048576).toFixed(2)} MiB in account and progress tables</p>
        <p className="field__help">This snapshot locks in 15 minutes. Offline practice and interview content are excluded.</p>
      </section>
      <section className="section">
        <div className="lab-heading"><h2>Daily activity</h2><div className="btn-row">{[7,30].map(n =>
          <button key={n} className={days === n ? "btn btn--primary" : "btn"} aria-pressed={days===n} onClick={() => setDays(n)}>{n} days</button>)}</div></div>
        <p>{total("registrations")} signups · {total("writes")} sync updates · {total("resets")} password resets</p>
        <p className="field__help">Counting began on 15 December 2026. Earlier days have no recorded events.</p>
        <div className="lab-table"><table style={{width:"100%",textAlign:"left"}}>
          <thead><tr><th>Date</th><th>Signups</th><th>Updates</th><th>Resets</th></tr></thead>
          <tbody>{rows.map(r => <tr key={r.day}><td>{r.day}</td><td>{r.registrations}</td><td>{r.writes}</td><td>{r.resets}</td></tr>)}</tbody>
        </table></div>
      </section></>}
  </main></>;
}
