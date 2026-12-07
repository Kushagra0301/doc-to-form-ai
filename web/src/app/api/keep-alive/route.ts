// Render's free plan puts the API to sleep after 15 minutes without traffic, and the next
// visitor then waits about a minute. A Vercel cron job (web/vercel.json) calls this route
// every 10 minutes, and this route calls the API's /health to keep it awake.
// Vercel sends "Authorization: Bearer <CRON_SECRET>" with cron requests; anything else is refused.

// Waking a sleeping API can take close to a minute.
export const maxDuration = 60;

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080").replace(/\/$/, "");

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const started = Date.now();
  try {
    const res = await fetch(`${API_URL}/health`, { cache: "no-store", signal: AbortSignal.timeout(55_000) });
    return Response.json({ api: res.status, ms: Date.now() - started }, { status: res.ok ? 200 : 502 });
  } catch (e) {
    return Response.json({ api: "unreachable", error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
