import { NextResponse } from "next/server";
import { getClientSubscriptionToken } from "inngest/react";
import { inngest } from "@/src/client";
import { prChannel } from "@/src/live";

/** A read-only realtime token for ONE PR's timeline (the browser subscribes with it). */
export async function GET(req: Request) {
  const prId = new URL(req.url).searchParams.get("prId") ?? "";
  if (!/^[a-z0-9-]{3,40}$/.test(prId)) return NextResponse.json({ error: "bad prId" }, { status: 400 });
  // Only the key goes to the browser (the channel schema is not serializable; the page names the channel itself).
  const token = await getClientSubscriptionToken(inngest, { channel: prChannel(prId), topics: ["log"] });
  const { key, apiBaseUrl } = token as { key: string; apiBaseUrl?: string };
  return NextResponse.json({ key, apiBaseUrl });
}
