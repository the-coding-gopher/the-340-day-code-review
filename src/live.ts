import { channel } from "inngest/realtime";
import { z } from "zod";

/**
 * One realtime channel per PR. Every function in the machine writes a line here as it happens, so the demo page shows
 * the retries, the sleep, the fan-out, the throttled nudges, the debounce and the batch live, not just the final result.
 */
export const prChannel = channel({
  name: (prId: string) => `pr:${prId}`,
  topics: {
    log: {
      schema: z.object({
        day: z.number().int().min(0).max(12), // which primitive this line shows (0 = none)
        text: z.string(),
        tone: z.enum(["info", "fail", "wait", "good", "bad"]).default("info"),
      }),
    },
  },
});
export type LiveLine = { day: number; text: string; tone?: "info" | "fail" | "wait" | "good" | "bad" };
