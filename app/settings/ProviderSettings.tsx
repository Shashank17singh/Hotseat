"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AI_PROVIDERS, keyProblem, PROVIDER_IDS, usesBrowserCaptions } from "@/lib/ai-access";
import type { AIProvider, PersonalKey } from "@/lib/ai-access";
import { checkConnection } from "@/lib/api-client";
import { readPersonalKey, writePersonalKey } from "@/lib/storage";

type Status = { error?: string; model?: string; busy?: boolean };

export function ProviderSettings({ disabled }: { disabled: boolean }) {
  const [personal, setPersonal] = useState<PersonalKey | null>(null);
  const [server, setServer] = useState<{ serverKey: boolean; local?: boolean; mock?: boolean }>();
  const [status, setStatus] = useState<Status>({});
  const [storageFailed, setStorageFailed] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const revision = useRef(0);
  const provider = personal?.provider ?? "groq";
  const info = AI_PROVIDERS[provider];
  const problem = personal?.key ? keyProblem(personal) : undefined;
  const error = storageFailed ? "Could not update this tab. Allow browser storage and try again." : problem ?? status.error;

  useEffect(() => {
    // Read tab storage only after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPersonal(readPersonalKey());
    fetch("/api/health").then((r) => r.json()).then(setServer).catch(() => undefined);
    return () => { revision.current = -1; };
  }, []);

  function change(next: PersonalKey | null) {
    revision.current++;
    setStatus({});
    const saved = writePersonalKey(next);
    setStorageFailed(!saved);
    setPersonal(saved ? next : readPersonalKey());
  }

  async function importKey(file: File) {
    const current = ++revision.current;
    setStatus({ busy: true });
    try {
      if (!/\.txt$/i.test(file.name) || file.size > 1024) throw new Error();
      const key = (await file.text()).trim();
      if (current !== revision.current) return;
      const problem = keyProblem({ provider, key });
      if (problem) setStatus({ error: problem });
      else change({ provider, key });
    } catch {
      if (current === revision.current) setStatus({ error: "Choose a .txt file under 1 KB containing only your API key." });
    }
  }

  async function testKey() {
    const current = ++revision.current;
    setStatus({ busy: true });
    try {
      const result = await checkConnection();
      if (current === revision.current) setStatus({ model: result.model });
    } catch (error) {
      if (current === revision.current) setStatus({ error: error instanceof Error ? error.message : "Connection failed. Try again." });
    }
  }

  const defaultAccess = server?.mock ? "Demo mode uses simulated replies." : server?.local ? "A local model runs on the Hotseat server."
    : server?.serverKey ? "Shared AI access has an hourly limit." : "Guided practice works without a key.";
  return (
    <section className="section" aria-labelledby="key-head">
      <h2 id="key-head">AI access</h2>
      <p className="section__note">{personal
        ? personal.key && !problem ? `This tab uses your ${info.name} quota for AI interviews and lessons.` : `Enter your ${info.name} key to use AI in this tab.`
        : `${defaultAccess} Add a personal key to use your own quota.`}</p>
      <div className="grid-2">
        <div className="field">
          <label className="field__label" htmlFor="provider">Personal AI provider</label>
          <select id="provider" className="input" value={provider} disabled={disabled}
            onChange={(event) => change({ provider: event.target.value as AIProvider, key: "" })}>
            {PROVIDER_IDS.map((id) => <option key={id} value={id}>{AI_PROVIDERS[id].label}</option>)}
          </select>
          <p className="field__help"><a href={info.keys} target="_blank" rel="noreferrer">Manage {info.name} keys</a></p>
        </div>
        <div className="field">
          <label className="field__label" htmlFor="key">{info.name} API key</label>
          <input id="key" className="input" type="password" autoComplete="off" spellCheck={false} disabled={disabled}
            aria-describedby="key-help key-status" aria-invalid={Boolean(problem)} placeholder="Paste your key"
            value={personal?.key ?? ""} onChange={(event) => change({ provider, key: event.target.value.trim() })} />
          <p className="field__help">Switching providers clears this key.</p>
        </div>
      </div>
      <div className="btn-row provider-actions">
        <button type="button" className="btn btn--primary" disabled={disabled || !personal?.key || Boolean(problem) || storageFailed || status.busy}
          aria-busy={Boolean(status.busy)} onClick={() => void testKey()}>Test connection</button>
        <input hidden type="file" accept=".txt,text/plain" ref={fileInput} aria-label="API key file" onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void importKey(file);
        }} />
        <button type="button" className="btn" disabled={disabled || status.busy} onClick={() => fileInput.current?.click()}>Import .txt</button>
        {personal && <button type="button" className="btn" disabled={disabled} onClick={() => change(null)}>
          {personal.key ? "Remove key" : "Cancel personal access"}
        </button>}
      </div>
      <div id="key-status" aria-live="polite">
        {error ? <p className="notice" role="alert">{error}</p>
          : status.model ? <p className="provider-success" role="status">Connected to {info.name} with {status.model}.</p>
          : status.busy ? <p className="field__help">Checking {info.name}…</p> : null}
      </div>
      <div id="key-help" className="field__help provider-help">
        <p>This tab stores your key for the session. Hotseat’s server forwards it only to {info.name}. Testing makes one short API request.</p>
        {(provider === "openai" || provider === "anthropic") && <p>API charges are separate from your {provider === "openai" ? "ChatGPT" : "Claude"} subscription. Use a dedicated key and remove it when you finish.</p>}
        <p>{usesBrowserCaptions(provider) ? `${info.name} receives text only. Your browser may process live captions online. You can also type.` :
          "Groq transcribes recorded answers. You can also type."}</p>
      </div>
      {personal?.key && !error && !status.busy && <Link className="provider-setup" href="/setup?review=ai">Set up an AI interview</Link>}
    </section>
  );
}
