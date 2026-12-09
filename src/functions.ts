import { NonRetriableError, RetryAfterError, experiment } from "inngest";
import { createScorer } from "inngest/experimental";
import { z } from "zod";
import { T, inngest } from "./client";
import { commentTyped, gifRequested, nudgeRequested, prApproved, prClosed, prOpened, prReacted, type Level } from "./events";
import {
  ProviderError, insertRows, nudgeText, postToGitHub, renderGif, reviewability, runCi, sendNudge, writeDescription,
} from "./fakes";

/** Who gets nagged in each round of waiting. The list only ever gets longer. */
const ESCALATION: { level: Level; who: (pr: { reviewer: string; author: string }) => string[] }[] = [
  { level: "reviewer", who: (pr) => [pr.reviewer] },
  { level: "team-channel", who: () => ["#backend", "#frontend", "#random"] },
  { level: "manager", who: (pr) => [`${pr.reviewer}'s manager`, `${pr.reviewer}'s skip-level`] },
  { level: "mom", who: (pr) => [`${pr.reviewer}'s mom`] },
];

/** Turns any provider error into the right Inngest error: give up, or come back exactly when we're told. (Day 2) */
function failFast(err: unknown): never {
  if (err instanceof ProviderError && err.status === 429) {
    throw new RetryAfterError(err.message, err.retryAfterMs ?? "1m");
  }
  throw err;
}

// ─── Day 3: the flakiest service gets its own function and its own retry budget ────────────────────────────
export const renderReactionGif = inngest.createFunction(
  { id: "render-reaction-gif", retries: 10, triggers: [gifRequested], throttle: { limit: 2, period: "10s" } },
  async ({ event, step, attempt }) => step.run("render", () => renderGif(event.data.mood, attempt)),
);

// ─── Day 12: did the passive-aggressive tone actually get the PR approved faster? Scored when the approval lands.
export const approvalScorer = createScorer(
  inngest,
  { id: "score-approval", schema: z.object({ prId: z.string() }) },
  async ({ step }) => {
    const approval = await step.waitForEvent("wait-for-approval", {
      event: prApproved,
      match: "data.prId",
      timeout: T("340d", "3m"),
    });
    return { name: "got-approved", value: approval !== null };
  },
);

/**
 * The main machine. One PR. Up to 340 days. Every primitive.
 * Day 1 durable steps, Day 2 fail fast, Day 3 invoke, Day 4 wait for event, Day 5 sleep + cancel,
 * Day 9 fan-out, Day 12 experiment + scores. Days 6, 7, 8, 10, 11 live on the helper functions below.
 */
export const reviewMachine = inngest.createFunction(
  {
    id: "the-340-day-code-review",
    triggers: [prOpened],
    // Day 5: if the author closes the PR, every pending wait, sleep and nudge round stops right there.
    cancelOn: [{ event: prClosed, match: "data.prId" }],
    // Day 2: when the machine gives up, it tells the author why.
    onFailure: async ({ event, error, step }) => {
      const pr = event.data.event.data;
      await step.run("tell-the-author", () =>
        sendNudge(pr.author, "author", `Your PR ${pr.prId} was rejected by the machine: ${error.message}`),
      );
    },
  },
  async ({ event, step, attempt, group, defer, logger }) => {
    const pr = event.data;
    const story: string[] = [];

    // Day 2: a 12,000-line PR is never going to get reviewed. Don't retry. Don't even try.
    await step.run("check-reviewability", () => {
      const verdict = reviewability(pr.linesChanged);
      if (!verdict.ok) throw new NonRetriableError(verdict.reason);
      return verdict;
    });

    // Day 12: two description tones, split 50/50, remembered per run.
    const { result: description, variant: tone, experimentRef } = await group.experiment("description-tone", {
      variants: {
        humble: () => step.run("write-humble-description", () => writeDescription(pr.title, attempt, "humble")),
        confident: () => step.run("write-confident-description", () => writeDescription(pr.title, attempt, "confident")),
      },
      select: experiment.weighted({ humble: 50, confident: 50 }),
    });
    await step.score("score-description", { name: "fits-in-a-tweet", value: description.text.length <= 280 });
    defer("score-approval", { function: approvalScorer, data: { prId: pr.prId }, experiment: experimentRef });
    story.push(`Description (${tone}): "${description.text}"`);

    // Day 1: CI runs once. When GitHub flakes on the next step, CI is NOT re-run and NOT re-billed.
    const ci = await step.run("run-ci", () => runCi(pr.linesChanged));
    story.push(`CI: ${ci.checks} checks green in ${ci.minutes} min`);

    // Day 2: GitHub says "come back in 3 seconds". We come back in exactly 3 seconds.
    const posted = await step.run("open-pr-on-github", async () => {
      try { return await postToGitHub(pr.prId, description.text, attempt); } catch (e) { failFast(e); }
    });
    story.push(`PR opened: ${posted.url}`);

    // Day 3: the GIF renderer fails three times. It gets 10 retries of its own; we keep our default 4.
    const gif = await step.invoke("attach-waiting-gif", { function: renderReactionGif, data: { prId: pr.prId, mood: "waiting" } });
    story.push(`Attached ${gif.gif}`);

    // Day 5: nobody reviews on a Friday afternoon. Sleep until Monday 9 AM before the first nudge.
    const monday = await step.run("pick-next-monday", () => nextMondayNine().toISOString());
    await step.sleepUntil("wait-for-monday-morning", monday);

    // Day 4 + Day 9: wait for a human. Every round we wait a week, then fan out nudges to an ever-larger audience.
    for (let round = 0; round < ESCALATION.length; round++) {
      const approval = await step.waitForEvent(`wait-for-review-${round + 1}`, {
        event: prApproved,
        match: "data.prId",
        timeout: T("12w", "25s"),
      });
      if (approval) {
        const party = await step.invoke("attach-celebration-gif", { function: renderReactionGif, data: { prId: pr.prId, mood: "approved" } });
        story.push(`APPROVED by ${approval.data.by} after ${round} rounds of nudging. ${party.gif}`);
        logger.info(story.join("\n"));
        return { status: "approved", rounds: round, tone, story };
      }
      const step_ = ESCALATION[round];
      const nudges = step_.who(pr).map((to) =>
        nudgeRequested.create({ prId: pr.prId, to, level: step_.level, tone: tone === "humble" ? "polite" : "passive-aggressive", round: round + 1 }),
      );
      await step.sendEvent(`escalate-to-${step_.level}`, nudges); // Day 9: one event per victim
      story.push(`Round ${round + 1}: nudged ${step_.who(pr).join(", ")}`);
    }

    // 340 days later.
    const last = await step.waitForEvent("wait-for-review-final", { event: prApproved, match: "data.prId", timeout: T("4w", "25s") });
    if (last) return { status: "approved", rounds: ESCALATION.length, tone, story: [...story, `APPROVED by ${last.data.by}. Mom works.`] };
    story.push("340 days. No review. The PR is now a load-bearing part of the company's history.");
    return { status: "abandoned", rounds: ESCALATION.length, tone, story };
  },
);

/**
 * Delivers one nudge.
 * Day 6: one lane per victim (a person never gets two pings at once; everyone else isn't stuck behind them).
 * Day 7: Slack allows 4 messages per 10 s, so we throttle instead of retry-storming.
 * Day 10: an enterprise customer's PR jumps the queue; and Mom always goes first.
 */
export const deliverNudge = inngest.createFunction(
  {
    id: "deliver-nudge",
    triggers: [nudgeRequested],
    concurrency: [{ limit: 5 }, { key: "event.data.to", limit: 1 }],
    throttle: { limit: 4, period: "10s" },
    priority: { run: "event.data.level == 'mom' ? 600 : (event.data.level == 'manager' ? 120 : 0)" },
  },
  async ({ event, step }) => {
    const { to, level, tone, prId } = event.data;
    return step.run("send", () => sendNudge(to, level, `${nudgeText[tone]?.[level] ?? "Please review."} (PR ${prId})`));
  },
);

/** Day 8: the reviewer types a 600-word comment one keystroke at a time. We post once, 5 s after they stop. */
export const postReviewComment = inngest.createFunction(
  { id: "post-review-comment", triggers: [commentTyped], debounce: { key: "event.data.prId", period: "5s" } },
  async ({ event, step, attempt }) =>
    step.run("post-comment", async () => {
      try { return await postToGitHub(event.data.prId, event.data.text, attempt); } catch (e) { failFast(e); }
    }),
);

/** Day 11: 👀 🎉 😭 reactions arrive one by one. We write them to the database in batches, not one INSERT each. */
export const recordReactions = inngest.createFunction(
  { id: "record-reactions", triggers: [prReacted], batchEvents: { maxSize: 100, timeout: "5s" } },
  async ({ events, step }) => step.run("insert-reactions", () => insertRows("pr_reactions", events.map((e) => e.data))),
);

export const functions = [reviewMachine, renderReactionGif, deliverNudge, postReviewComment, recordReactions, approvalScorer];

function nextMondayNine(): Date {
  if (process.env.DEMO === "1") return new Date(Date.now() + 10_000); // "Monday" is 10 seconds away in the demo
  const d = new Date();
  const add = (8 - d.getUTCDay()) % 7 || 7;
  d.setUTCDate(d.getUTCDate() + add);
  d.setUTCHours(14, 0, 0, 0); // 9 AM US Eastern
  return d;
}
