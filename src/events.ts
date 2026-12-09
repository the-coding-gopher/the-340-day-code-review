import { eventType, staticSchema } from "inngest";

export type PullRequest = {
  prId: string;
  title: string;
  author: string;
  linesChanged: number;
  reviewer: string;
  plan: "free" | "enterprise"; // whose PR it is decides who gets nagged first (Day 10)
};

/** Someone opens a one-line PR. The machine takes it from here. */
export const prOpened = eventType("pr/opened", { schema: staticSchema<PullRequest>() });
/** The moment we've all been waiting for. */
export const prApproved = eventType("pr/approved", { schema: staticSchema<{ prId: string; by: string }>() });
/** The author gives up and closes it. Every pending nudge must stop (Day 5). */
export const prClosed = eventType("pr/closed", { schema: staticSchema<{ prId: string }>() });
/** One nudge for one person. Fanned out, throttled, prioritised, one lane per victim. */
export const nudgeRequested = eventType("nudge/requested", {
  schema: staticSchema<{ prId: string; to: string; level: Level; tone: string; round: number }>(),
});
/** The reviewer is typing a comment. Debounced: we only post when they stop (Day 8). */
export const commentTyped = eventType("review/comment.typed", { schema: staticSchema<{ prId: string; text: string }>() });
/** Every emoji reaction on the PR. Batched into one write (Day 11). */
export const prReacted = eventType("pr/reacted", { schema: staticSchema<{ prId: string; emoji: string; by: string }>() });
/** Internal: rendering the reaction GIF is its own function with its own retries (Day 3). */
export const gifRequested = eventType("gif/requested", { schema: staticSchema<{ prId: string; mood: string }>() });

export type Level = "reviewer" | "team-channel" | "manager" | "mom";
