"use client";

import { useEffect, useRef, useState } from "react";
import { type Cell, type Task } from "@/lib/lab";
import { isRemote, languages, runRemote } from "@/lib/remote-lab";
import { LIMITS } from "@/lib/types";

type Result = { actual: Cell[][] | string; columns?: string[]; passed: boolean };

export function LabEditor({ task, source, onChange, exam = false, inRoom = false, disabled = false }: {
  task: Task; source: string; onChange: (code: string) => void; inRoom?: boolean; exam?: boolean; disabled?: boolean;
}) {
  const editor=useRef<HTMLTextAreaElement>(null);
  const [results, setResults] = useState<Result[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<Worker | null>(null);
  const timer = useRef<number>(0);
  const remote = isRemote(task.language);
  const [consent, setConsent] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const sql = task.language === "sql";
  useEffect(() => () => {
    controller.current?.abort();
    controller.current = null;
    active.current?.terminate();
    window.clearTimeout(timer.current);
  }, []);

  function change(value: string) {
    setResults([]);
    setError("");
    onChange(value);
  }

  function stop(message = "") {
    controller.current?.abort();
    controller.current = null;
    active.current?.terminate();
    active.current = null;
    window.clearTimeout(timer.current);
    setRunning(false);
    setError(message);
  }

  function run() {
    if (active.current || controller.current || !source.trim() || (remote && !consent)) return;
    setRunning(true);
    setResults([]);
    setError("");
    if (remote) {
      const current = new AbortController();
      controller.current = current;
      timer.current = window.setTimeout(() => stop("Wandbox took too long. Try again later."), 45000);
      void runRemote(task, source, current.signal).then(rows => {
        if (controller.current !== current) return;
        setResults(rows);
        stop();
      }).catch(error => {
        if (controller.current === current) stop(error.message || "Could not run this solution.");
      });
      return;
    }
    const fail = () => stop("Could not load the local runner. Check your connection and retry.");
    try {
      const worker = new Worker("/lab/v1/" + task.language + ".js", { type: "module" });
      active.current = worker;
      worker.onerror = worker.onmessageerror = fail;
      timer.current = window.setTimeout(fail, 30000);
      worker.onmessage = ({ data }) => {
        if (active.current !== worker) return;
        if (data.ready) {
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => stop("Time limit exceeded. Try a simpler solution."), 3500);
          return;
        }
        stop(data.error);
        if (data.results) setResults(data.results);
      };
      worker.postMessage({ source, cases: task.cases });
    } catch { fail(); }
  }

  return <div className="lab-editor">
    <div className="lab-heading">
      <label className="field__label" htmlFor="code">{inRoom ? "Your code" : "Solution"} · {languages[task.language]}</label>
      {(!source || !inRoom) && <button type="button" className="textlink" disabled={running || disabled || source === task.starter}
        onClick={() => change(task.starter)}>{source ? "Reset code" : "Use starter code"}</button>}
    </div>
    {sql ? <details className="lab-example" open>
      <summary>Sample database</summary><pre>{String(task.cases[0].input)}</pre>
    </details> : <div className="lab-example">
      <span>Example</span> <code>solve({(task.cases[0].input as unknown[]).map((v) => JSON.stringify(v)).join(", ")}) returns {JSON.stringify(task.cases[0].expected)}</code>
    </div>}
    <textarea ref={editor} onKeyDown={event=>{
      if((event.ctrlKey||event.metaKey)&&event.key==="Enter"&&!exam&&!running&&!disabled){
        event.preventDefault();
        if(!remote||consent)run();
      }
    }} id="code" className="input input--code" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
      disabled={running || disabled} maxLength={LIMITS.codeChars} value={source} placeholder={task.starter} onChange={(event) => change(event.target.value)} />
    <div className="code-tools">
      {["  ","()","[]","{}","=",";",":","_"].map(token=><button type="button" key={token} className="btn"
        aria-label={token==="  "?"Insert two spaces":"Insert "+token} disabled={running||disabled}
        onMouseDown={e=>e.preventDefault()} onClick={()=>{
          const el=editor.current;if(!el)return;
          const {selectionStart:a,selectionEnd:b}=el;
          const pair=token.length===2&&token.trim();
          const snippet=pair?token[0]+source.slice(a,b)+token[1]:token;
          if(source.length+snippet.length-(b-a)>LIMITS.codeChars)return;
          change(source.slice(0,a)+snippet+source.slice(b));
          const caret=a+snippet.length-(pair?1:0);
          el.focus();requestAnimationFrame(()=>el.setSelectionRange(caret,caret));
        }}>{token==="  "?"Indent":token}</button>)}
    </div>
    {remote && <label className="lab-consent">
      <input type="checkbox" checked={consent} disabled={running || disabled} onChange={e => setConsent(e.target.checked)} />
      <span>Allow this browser to send my code and test cases to Wandbox when I run it. Leave out secrets and personal details.</span>
    </label>}
    {exam ? <p className="field__help">Strict round · Your code will run after submission.</p> : <div className="btn-row">
      {running ? <button type="button" className="btn" onClick={() => stop(remote ? "Stopped waiting. The submitted run may still finish." : "Run stopped.")}>Stop run</button> :
        <button type="button" className="btn btn--primary" onClick={run} disabled={!source.trim() || disabled || (remote && !consent)}>{remote ? "Run on Wandbox" : sql ? "Run query" : "Run tests"}</button>}
      <span role="status" className="field__help">{running ? (remote ? "Running on Wandbox…" : "Running locally…") : results.length ?
        results.filter((r) => r.passed).length + " of " + results.length + " passed" : remote ? "External runner" : "Runs in this browser"}</span>
    </div>}
    {error && <p role="alert" className="notice">{error}</p>}
    {results.length > 0 && <div className="lab-results">
      {results.map((result, index) => {
        const sample = task.cases[index];
        return <details key={index} open={!result.passed || (sql && index === 0)}>
          <summary><span className={result.passed ? "lab-ok" : "lab-miss"}>{result.passed ? "Passed" : "Check"}</span> · {sql ? (task.extra ? ["Sample data","Ties and repeated days","No orders"] : ["Sample data", "Ties and empty teams", "No employees"])[index] : "Test " + (index + 1)}</summary>
          {!sql && <p>Input <code>{JSON.stringify(sample.input)}</code></p>}
          {sql && index > 0 && <pre>{String(sample.input)}</pre>}
          {Array.isArray(result.actual) ? <div className="lab-table">
            <table><thead><tr>{result.columns?.map((label, i) => <th key={i}>{label}</th>)}</tr></thead>
              <tbody>{result.actual.map((row, i) => <tr key={i}>{row.map((v, j) => <td key={j}>{v ?? "NULL"}</td>)}</tr>)}</tbody></table>
            {!result.actual.length && <p>No rows</p>}</div> : <p>Returned <code>{result.actual}</code></p>}
          {!result.passed && <p>Expected <code>{JSON.stringify(sample.expected)}</code></p>}
        </details>;
      })}
    </div>}
  </div>;
}
