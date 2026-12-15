"use client";

import { useEffect, useState } from "react";

type InstallEvent = Event & { prompt: () => Promise<{ outcome: string }> };
let offer: InstallEvent | undefined;
export function OfflineSupport() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => undefined);
    function available(e: Event) {
      e.preventDefault();
      offer = e as InstallEvent;
      window.dispatchEvent(new Event("hotseat-install"));
    }
    function done() {
      offer = undefined;
      window.dispatchEvent(new Event("hotseat-install"));
    }
    window.addEventListener("beforeinstallprompt", available);
    window.addEventListener("appinstalled", done);
    return () => {
      window.removeEventListener("beforeinstallprompt", available);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  return null;
}

export function Install() {
  const [available, setAvailable] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    function refresh() { setAvailable(Boolean(offer)); }
    refresh();
    window.addEventListener("hotseat-install", refresh);
    if ("serviceWorker" in navigator) void navigator.serviceWorker.ready.then(() => { if (live) setReady(true); });
    return () => { live = false; window.removeEventListener("hotseat-install", refresh); };
  }, []);
  return <section className="section" aria-labelledby="offline-title">
    <h2 id="offline-title">Install Hotseat</h2>
    <p className="section__note">Use Install app in your browser menu, or Share → Add to Home Screen on iPhone. Open Hotseat once while connected to prepare the offline interview and coding tests.</p>
    <div className="btn-row">
      {available && <button type="button" className="btn btn--primary" onClick={() => {
        void offer?.prompt().catch(() => undefined);
        offer = undefined;
        setAvailable(false);
      }}>Install app</button>}
      <a className="btn" href="/offline.html">Open offline practice</a>
    </div>
    <p className="field__help" role="status">{ready ? "Offline interview and cards ready on this device." : "Online features require a connection."} AI interviews and sync need internet access.</p>
  </section>;
}
