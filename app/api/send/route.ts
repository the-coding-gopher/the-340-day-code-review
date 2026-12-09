import { NextResponse } from "next/server";
import { inngest } from "@/src/client";

/** The demo page's buttons. Only these events, only these shapes. */
const ALLOWED = new Set(["pr/opened", "pr/approved", "pr/closed", "review/comment.typed", "pr/reacted"]);

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { events?: { name: string; data: Record<string, unknown> }[] } | null;
  const events = (body?.events ?? []).filter((e) => ALLOWED.has(e?.name)).slice(0, 60);
  if (!events.length) return NextResponse.json({ error: "no allowed events" }, { status: 400 });
  for (const e of events) {
    if (typeof e.data?.prId !== "string" || !/^[a-z0-9-]{3,40}$/.test(e.data.prId)) return NextResponse.json({ error: "bad prId" }, { status: 400 });
  }
  const { ids } = await inngest.send(events as never);
  return NextResponse.json({ ids });
}
