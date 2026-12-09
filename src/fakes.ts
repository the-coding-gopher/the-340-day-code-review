/**
 * Fake services. No API keys needed. Each one fails on cue (by attempt number), so every run shows the same drama:
 * the AI flakes, GitHub rate-limits us, the GIF renderer falls over. The primitives are what make it survive.
 */
export class ProviderError extends Error {
  constructor(message: string, public status = 500, public retryAfterMs?: number) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** "AI" that writes the PR description. Times out on the first two attempts, like real LLM APIs do at 4:59 PM. */
export async function writeDescription(title: string, attempt: number, tone: "humble" | "confident") {
  await sleep(150);
  if (attempt < 2) throw new ProviderError(`LLM timeout (attempt ${attempt + 1})`, 504);
  return tone === "humble"
    ? { text: `Tiny change: ${title}. Totally fine if you're busy, no rush at all, whenever you get a sec :)` }
    : { text: `${title}. One line. Tested. Please approve before the heat death of the universe.` };
}

/** CI. Always green. It's a one-line change. */
export async function runCi(linesChanged: number) {
  await sleep(120);
  return { passed: true, checks: 47, minutes: linesChanged > 100 ? 38 : 2 };
}

/** GitHub API. Rate limits us once, then tells us exactly when to come back. */
export async function postToGitHub(prId: string, what: string, attempt: number) {
  await sleep(80);
  if (attempt === 0) throw new ProviderError("GitHub secondary rate limit", 429, 3_000);
  return { url: `https://github.com/acme/monolith/pull/${prId.replace(/\D/g, "") || 4242}`, posted: what };
}

/** The reaction-GIF renderer. The flakiest service in the building: fails 3 times before it works. */
export async function renderGif(mood: string, attempt: number) {
  await sleep(200);
  if (attempt < 3) throw new ProviderError(`GIF renderer out of memory (attempt ${attempt + 1})`, 503);
  const gifs: Record<string, string> = {
    waiting: "skeleton-at-computer.gif",
    escalating: "this-is-fine-dog.gif",
    approved: "fireworks-over-the-office.gif",
  };
  return { gif: gifs[mood] ?? "shrug.gif" };
}

/** Slack / SMS / a phone call to Mom. */
export async function sendNudge(to: string, level: string, message: string) {
  await sleep(100);
  const channel = level === "mom" ? "phone call" : level === "manager" ? "Slack DM (cc: skip-level)" : "Slack";
  return { delivered: true, channel, to, message };
}

/** The "database". One INSERT per call, so batching is visible. */
export async function insertRows(table: string, rows: unknown[]) {
  await sleep(60);
  return { table, inserted: rows.length, writes: 1 };
}

/** Rejects PRs nobody could ever review. */
export function reviewability(linesChanged: number) {
  if (linesChanged > 5000) return { ok: false, reason: `${linesChanged.toLocaleString()} lines changed. No human will ever review this.` };
  return { ok: true as const };
}

export const nudgeText: Record<string, Record<string, string>> = {
  polite: {
    reviewer: "Hey! Whenever you have a minute, could you take a look at my PR? 🙏",
    "team-channel": "Friendly bump: one-line PR looking for a reviewer, anyone? 🙂",
    manager: "Hi! This one-line PR has been waiting a while. Could someone on the team grab it?",
    mom: "Hi Mom. Can you call Dave and ask him to review my pull request. Love you.",
  },
  "passive-aggressive": {
    reviewer: "Per my last 4 messages: the PR is still open. It is one line.",
    "team-channel": "Fun fact: this PR is now older than the intern.",
    manager: "Escalating: one line of code has outlived two sprint retros.",
    mom: "Mom, it's me. Dave won't review my code. You know what to do.",
  },
};
