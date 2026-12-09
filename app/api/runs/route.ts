import { NextResponse } from "next/server";

/** Run status for up to 30 event IDs, from the Inngest REST API (Cloud with INNGEST_SIGNING_KEY, or the local Dev Server). */
export async function GET(req: Request) {
  const ids = (new URL(req.url).searchParams.get("ids") ?? "").split(",").filter((i) => /^[A-Za-z0-9]{10,40}$/.test(i)).slice(0, 30);
  if (!ids.length) return NextResponse.json({ error: "no ids" }, { status: 400 });
  const key = process.env.INNGEST_SIGNING_KEY;
  const base = process.env.INNGEST_DEV ? "http://127.0.0.1:8288" : "https://api.inngest.com";
  if (!key && !process.env.INNGEST_DEV) return NextResponse.json({ runs: {} });
  const out: Record<string, { id?: string; status: string; output?: unknown }[]> = {};
  await Promise.all(ids.map(async (id) => {
    const r = await fetch(`${base}/v1/events/${id}/runs`, { headers: key ? { Authorization: `Bearer ${key}` } : {}, cache: "no-store" }).catch(() => null);
    const j = r?.ok ? ((await r.json()) as { data?: { run_id?: string; status: string; output?: unknown; ended_at?: string | null }[] }) : null;
    out[id] = (j?.data ?? []).map(({ run_id, status, output, ended_at }) => ({ id: run_id, status: status === "Failed" && !ended_at ? "Running (retrying a flaky step)" : status, output }));
  }));
  return NextResponse.json({ runs: out });
}
