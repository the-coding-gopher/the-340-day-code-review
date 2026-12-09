import { Inngest } from "inngest";
import { scoreMiddleware } from "inngest/experimental";

export const inngest = new Inngest({
  id: "the-340-day-code-review",
  middleware: [scoreMiddleware()],
});

/**
 * Real life runs on weeks. The demo runs on seconds, so a judge can watch a PR wait "a year" in about two minutes.
 * DEMO=1 (the deployed preview) uses the short value; leave it unset for the full, gloriously slow version.
 */
export const T = (real: string, demo: string) => (process.env.DEMO === "1" ? demo : real);
