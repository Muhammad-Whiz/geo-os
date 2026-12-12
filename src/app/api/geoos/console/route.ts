// GEO OS console server route. POST executes the pure console commands with
// the exact same registry the browser uses (no duplicate logic, no eval);
// GET returns the command catalogue. Client-only commands come back as
// { kind: "client", action } descriptors for the UI to apply.

import { rateLimit } from "@/lib/rate-limit";
import { commandCatalogue, getCommand, runConsole, splitCommand } from "@/lib/geoos/console-commands";
import type { ConsoleResult } from "@/lib/geoos/console-commands";

export const dynamic = "force-dynamic";

const VER_CLIENT_RESULT: ConsoleResult = {
  kind: "client",
  action: { type: "ver" },
  lines: ["ver runs in the browser UI: it fetches /api/geoos/health relative to the app origin"],
};

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = rateLimit(`geoos-console:${ip}`, 120, 60_000);
  if (!rl.ok) {
    return Response.json({ error: `rate limited: retry after ${rl.retryAfterSec}s` }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'request body must be JSON of shape { command: "..." }' }, { status: 400 });
  }
  const command = typeof body === "object" && body !== null ? (body as { command?: unknown }).command : undefined;
  if (typeof command !== "string" || command.trim().length === 0) {
    return Response.json({ error: 'missing command string: POST { command: "dist 52.52 13.405 48.8566 2.3522" }' }, { status: 400 });
  }

  const { name } = splitCommand(command);
  const def = name ? getCommand(name) : null;
  // ver does a same-origin fetch that only exists in the browser context
  if (def && def.name === "ver") {
    return Response.json(VER_CLIENT_RESULT);
  }

  const result = await runConsole(command);
  return Response.json(result);
}

export async function GET() {
  return Response.json({
    app: "geo-os console",
    version: "1.2.0",
    post: "POST { command: string } to execute; unknown commands return a verbatim error with suggestions",
    commands: commandCatalogue(),
  });
}
