"use client";
import { useEffect, useRef, useState } from "react";
import { useRealtime } from "inngest/react";
import type { LiveLine } from "@/src/live";

type Run = { id?: string; status: string; output?: { status?: string; story?: string[]; tone?: string } | string };
type Group = { label: string; ids: string[]; kind: "pr" | "comment" | "react" | "other" };
type Log = { t: string; text: string };

const COLOR: Record<string, string> = { info: "#7aa2f7", fail: "#e0af68", wait: "#bb9af7", good: "#8fd694", bad: "#f7768e" };
const PRIMITIVES = [
  ["1", "Durable steps", "CI runs once, even when GitHub flakes right after it"],
  ["2", "Fail fast", "12,000-line PRs are rejected for good; GitHub's 429 is retried exactly when it says"],
  ["3", "Invoke", "the reaction-GIF renderer gets its own 10 retries"],
  ["4", "Wait for event", "waits for the approval, one week (25 s in the demo) at a time"],
  ["5", "Sleep and cancel", "sleeps until Monday 9 AM; closing the PR cancels everything"],
  ["6", "Concurrency keys", "one lane per person being nagged"],
  ["7", "Throttling", "Slack: max 4 nudges per 10 s"],
  ["8", "Debounce", "the reviewer's comment posts once, after they stop typing"],
  ["9", "Fan-out", "each escalation round fans out one event per victim"],
  ["10", "Priority", "Mom's call jumps the queue"],
  ["11", "Batching", "10 emoji reactions land in 2 database writes (batches of 5), not 10"],
  ["12", "Agent evals", "humble vs confident description, scored on whether it got approved"],
];

export default function Page() {
  const [prId, setPrId] = useState("");
  const [log, setLog] = useState<Log[]>([]);
  const [runs, setRuns] = useState<Record<string, Run[]>>({});
  const groups = useRef<Group[]>([]);
  const [, bump] = useState(0);

  useEffect(() => setPrId(`pr-${Math.floor(1000 + Math.random() * 9000)}`), []);
  // Live timeline: every function in the machine publishes to this PR's realtime channel as it works.
  const [started, setStarted] = useState(false);
  const live = useRealtime({
    enabled: !!prId, // subscribe before the first event, so instant results (a rejected PR) are never missed
    channel: `pr:${prId}`,
    topics: ["log"],
    validate: false,
    token: () => fetch(`/api/token?prId=${prId}`).then((r) => r.json()),
    historyLimit: 200,
    pauseOnHidden: false,
  });
  const lines = (live.messages.all as { data: LiveLine; createdAt?: string | Date }[]).map((m) => m.data);
  const newPr = () => { setPrId(`pr-${Math.floor(1000 + Math.random() * 9000)}`); setStarted(false); groups.current = []; setLog([]); live.reset(); };

  async function send(events: { name: string; data: Record<string, unknown> }[], what: string, kind: Group["kind"] = "other") {
    setStarted(true);
    const r = await fetch("/api/send", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ events }) });
    const j = await r.json();
    if (j.ids) { groups.current.push({ label: what, ids: j.ids, kind }); bump((x) => x + 1); }
    setLog((l) => [{ t: new Date().toLocaleTimeString(), text: r.ok ? what : `Failed: ${j.error}` }, ...l]);
  }

  useEffect(() => {
    const t = setInterval(async () => {
      const all = groups.current.flatMap((g) => g.ids).slice(-30);
      if (!all.length) return;
      const r = await fetch(`/api/runs?ids=${all.join(",")}`).then((x) => x.json()).catch(() => null);
      if (r?.runs) setRuns((old) => ({ ...old, ...r.runs }));
    }, 3000);
    return () => clearInterval(t);
  }, []);

  const open = (lines: number) =>
    send([{ name: "pr/opened", data: { prId, title: "Fix typo in README", author: "you", linesChanged: lines, reviewer: "Dave", plan: "free" } }],
      lines > 5000 ? `Opened ${prId} with ${lines.toLocaleString()} lines. Watch it get rejected for good.` : `Opened ${prId} (1 line). The waiting begins.`, "pr");
  const typing = async () => {
    const words = "LGTM but have we considered rewriting the whole service in Rust first".split(" ");
    // One event per word, 250 ms apart, like real typing: debounce posts once, with the full comment.
    const ids: string[] = [];
    setStarted(true);
    for (let i = 0; i < words.length; i++) {
      const r = await fetch("/api/send", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ events: [{ name: "review/comment.typed", data: { prId, text: words.slice(0, i + 1).join(" ") } }] }) }).then((x) => x.json()).catch(() => null);
      if (r?.ids) ids.push(...r.ids);
      await new Promise((res) => setTimeout(res, 250));
    }
    groups.current.push({ label: `Dave typed ${words.length} words, one event each. One comment will be posted.`, ids, kind: "comment" }); bump((x) => x + 1);
    setLog((l) => [{ t: new Date().toLocaleTimeString(), text: `Dave typed ${words.length} keystroke-events.` }, ...l]);
  };
  const react = () =>
    send(["👀", "😭", "🎉", "💀", "🙏", "👀", "😭", "🔥", "👀", "🫠"].map((emoji, i) => ({ name: "pr/reacted", data: { prId, emoji, by: `dev${i}` } })), "10 reactions sent. Watch them land in 2 database writes, not 10.", "react");

  // Several events can share one run (a batch, a debounce): count each run once.
  const runsOf = (g: Group) => { const seen = new Set<string>(); return g.ids.flatMap((id) => runs[id] ?? []).filter((r) => { const k = r.id ?? Math.random().toString(); if (seen.has(k)) return false; seen.add(k); return true; }); };
  const story = (g: Group) => { const o = runsOf(g)[0]?.output; return typeof o === "object" && o ? o : null; };
  const btn: React.CSSProperties = { padding: "12px 16px", borderRadius: 10, border: "1px solid #2b2f3a", background: "#1a1d25", color: "#e8e8ea", fontSize: 15, cursor: "pointer" };

  return (
    <main style={{ maxWidth: 880, margin: "0 auto", padding: "40px 20px 80px" }}>
      <p style={{ color: "#8fd694", fontWeight: 700, margin: 0 }}>12 Days of [weird] Workflows · build-a-thon entry</p>
      <h1 style={{ fontSize: 42, lineHeight: 1.1, margin: "8px 0 12px" }}>The 340-Day Code Review</h1>
      <p style={{ fontSize: 18, color: "#b8bcc8", marginTop: 0 }}>
        You open a one-line PR. An Inngest workflow takes it from there: it writes the description, runs CI, waits for Monday,
        then waits for a review. Every week nobody reviews it, the circle gets bigger: the reviewer, the team channels, their
        manager, and finally their mom. It survives crashes, deploys and rate limits along the way. All twelve primitives,
        one PR. The demo runs a year in about two minutes.
      </p>

      <p style={{ fontFamily: "ui-monospace, monospace", color: "#ffd84d" }}>PR: {prId}</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        <button style={btn} onClick={() => open(1)}>1. Open a 1-line PR</button>
        <button style={btn} onClick={typing}>2. Dave starts typing a comment</button>
        <button style={btn} onClick={react}>3. The team reacts</button>
        <button style={{ ...btn, borderColor: "#3d8a42" }} onClick={() => send([{ name: "pr/approved", data: { prId, by: "Dave" } }], "Dave approved it. Finally.")}>4. Dave approves</button>
        <button style={{ ...btn, borderColor: "#7a2e2e" }} onClick={() => send([{ name: "pr/closed", data: { prId } }], "PR closed. Every pending nudge is cancelled.")}>Close the PR</button>
        <button style={{ ...btn, borderColor: "#7a2e2e" }} onClick={() => open(12000)}>Open a 12,000-line PR</button>
        <button style={{ ...btn, background: "transparent" }} onClick={newPr}>Start over with a new PR</button>
      </div>

      <section style={{ marginTop: 28 }} aria-live="polite">
        <h2 style={{ fontSize: 20, display: "flex", alignItems: "center", gap: 10 }}>Live timeline
          <span style={{ fontSize: 12, fontWeight: 600, color: live.connectionStatus === "open" ? "#8fd694" : "#8a8f9c", border: "1px solid #2b2f3a", borderRadius: 999, padding: "2px 8px" }}>{live.connectionStatus === "open" ? "● live (Inngest Realtime)" : live.connectionStatus}</span></h2>
        {!lines.length && <p style={{ color: "#8a8f9c" }}>{started ? "Waiting for the first step…" : "Open a PR. Every step, retry, sleep, nudge, debounce and batch appears here as it happens."}</p>}
        <ol style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 6 }}>
          {lines.map((l, i) => (
            <li key={i} style={{ display: "grid", gridTemplateColumns: "64px 1fr", gap: 10, alignItems: "baseline", background: "#151821", border: `1px solid ${COLOR[l.tone ?? "info"]}33`, borderLeft: `3px solid ${COLOR[l.tone ?? "info"]}`, borderRadius: 8, padding: "8px 12px" }}>
              <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 12, color: "#8a8f9c" }}>{l.day ? `Day ${l.day}` : ""}</span>
              <span style={{ color: "#e8e8ea", fontSize: 15 }}>{l.text}</span>
            </li>
          ))}
        </ol>
      </section>

      <section style={{ marginTop: 28 }}>
        <h2 style={{ fontSize: 20 }}>Runs</h2>
        {groups.current.length === 0 && <p style={{ color: "#8a8f9c" }}>Open a PR to start. Every run, step, retry, sleep and wait is also visible in the Inngest dashboard.</p>}
        {groups.current.map((g, i) => {
          const rs = runsOf(g); const st = story(g);
          return (
            <div key={i} style={{ background: "#151821", border: "1px solid #2b2f3a", borderRadius: 12, padding: "12px 16px", marginBottom: 10 }}>
              <b>{g.label}</b>
              <p style={{ margin: "6px 0 0", color: "#b8bcc8" }}>
                {g.kind === "comment" ? `${g.ids.length} keystroke events → ${rs.length} comment run${rs.length === 1 ? "" : "s"} (debounce)`
                  : g.kind === "react" ? `${g.ids.length} reactions → ${rs.length} database write${rs.length === 1 ? "" : "s"} (batching)`
                  : rs.length ? `Workflow: ${rs.map((r) => r.status).join(", ")}` : "Queued…"}
              </p>
              {st?.story?.map((line) => <p key={line} style={{ margin: "4px 0", color: "#8fd694" }}>• {line}</p>)}
            </div>
          );
        })}
        <ul style={{ listStyle: "none", padding: 0, fontFamily: "ui-monospace, monospace", fontSize: 14, color: "#b8bcc8" }}>
          {log.map((l, i) => <li key={i}>[{l.t}] {l.text}</li>)}
        </ul>
      </section>

      <section style={{ marginTop: 28 }}>
        <h2 style={{ fontSize: 20 }}>All twelve primitives</h2>
        <ol style={{ paddingLeft: 0, listStyle: "none", display: "grid", gap: 8 }}>
          {PRIMITIVES.map(([n, name, how]) => (
            <li key={n} style={{ background: "#151821", border: "1px solid #2b2f3a", borderRadius: 10, padding: "10px 14px" }}>
              <b>Day {n} · {name}:</b> <span style={{ color: "#b8bcc8" }}>{how}</span>
            </li>
          ))}
        </ol>
      </section>
      <p style={{ color: "#8a8f9c", fontSize: 14, marginTop: 32 }}>Built by The Coding Gopher with Inngest. <a href="https://github.com/the-coding-gopher/the-340-day-code-review" style={{ color: "#8fd694" }}>Source on GitHub</a>.</p>
    </main>
  );
}
