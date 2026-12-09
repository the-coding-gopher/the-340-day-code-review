# The 340-Day Code Review

A gloriously overengineered [Inngest](https://www.inngest.com) workflow that does one simple thing: gets a **one-line pull request** approved.

You open the PR. The machine writes the description, runs CI, opens it on GitHub, attaches a reaction GIF, waits until Monday morning, and then waits for a review. Every week nobody reviews it, the circle gets bigger: first the reviewer, then three team channels, then the reviewer's manager and skip-level, and finally the reviewer's mom. It survives LLM timeouts, GitHub rate limits, a GIF renderer that crashes three times, deploys and restarts, for up to 340 days.

Built for Inngest's **12 Days of [weird] Workflows** build-a-thon. It uses all twelve primitives.

## All twelve primitives

| Day | Primitive | Where it shows up |
| --- | --- | --- |
| 1 | Durable steps | `run-ci`, `open-pr-on-github`, …: when GitHub flakes, CI is not re-run or re-billed |
| 2 | Fail fast | a 12,000-line PR throws `NonRetriableError` (no human will ever review it) and `onFailure` tells the author; GitHub's 429 becomes `RetryAfterError` with the exact wait GitHub asked for |
| 3 | Invoke | `render-reaction-gif` is its own function with `retries: 10`, called with `step.invoke` |
| 4 | Wait for event | `step.waitForEvent("pr/approved")`, one week at a time (25 s in the demo) |
| 5 | Sleep and cancel | `step.sleepUntil` next Monday 9 AM; `cancelOn: pr/closed` stops every pending wait and nudge |
| 6 | Concurrency keys | `deliver-nudge` has `{ key: "event.data.to", limit: 1 }`: one lane per person being nagged |
| 7 | Throttling | Slack allows 4 messages / 10 s, so `deliver-nudge` and the GIF renderer are throttled |
| 8 | Debounce | the reviewer types a comment one keystroke-event at a time; `post-review-comment` posts once, 5 s after they stop |
| 9 | Fan-out | each escalation round `step.sendEvent`s one `nudge/requested` per victim |
| 10 | Priority | `priority.run`: Mom's call jumps the queue, then the manager |
| 11 | Batching | emoji reactions are written with `batchEvents: { maxSize: 5, timeout: "5s" }`: one INSERT per batch of 5, not one per 👀 |
| 12 | Agent evals | `group.experiment("description-tone")` splits humble vs confident PR descriptions; `step.score` checks it fits in a tweet, and a deferred `createScorer` scores whether that tone actually got the PR approved |

## Watch it live

The demo page subscribes to the PR's own **Inngest Realtime** channel (`src/live.ts`). Every function publishes a line as it works, so you see each retry, the Monday sleep, every fan-out round, the throttled nudges, the debounced comment and the batched write the moment they happen. A full "year" plays out in about two and a half minutes (`DEMO=1`: weeks become seconds and flaky calls retry after 1 s instead of exponential backoff). In real mode the timeouts add up to exactly 340 days: four rounds of 12 weeks plus a final 4 days.

All the outside services (the LLM, GitHub, the GIF renderer, Slack, the database) are fakes in `src/fakes.ts`. They fail on cue by attempt number, so every run shows the same drama. No API keys needed.

## Run it locally

```sh
npm install
npm run dev          # Next.js on :3000
npm run inngest      # Inngest Dev Server on :8288, pointed at /api/inngest
```

Open http://localhost:3000, press **Open a 1-line PR**, and watch the runs in the Dev Server at http://localhost:8288.

Set `DEMO=1` to compress time: a week becomes 25 seconds and "Monday 9 AM" is 10 seconds away. Without it, the machine runs on real weeks.

## Try the demo

1. **Open a 1-line PR.** Watch the description retry twice, GitHub rate-limit once, the GIF renderer crash three times, and the run sleep until "Monday".
2. **Dave starts typing a comment.** 13 keystroke-events, one posted comment.
3. **The team reacts.** 10 reactions, one database write.
4. Wait. Every 25 seconds the nudges escalate: Dave, the team channels, his manager, his mom.
5. **Dave approves** (or **Close the PR** to cancel everything).
6. **Open a 12,000-line PR** to see it rejected for good, with the author told why.

## Deploy

Deployed on Vercel with `INNGEST_SIGNING_KEY`, `INNGEST_EVENT_KEY` and `DEMO=1`, synced to Inngest Cloud at `/api/inngest`.

Made by [The Coding Gopher](https://www.youtube.com/@TheCodingGopher).
