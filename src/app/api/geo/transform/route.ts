import { NextResponse } from "next/server";
import { z } from "zod";
import { CrsError, transformPoints } from "@/lib/geo-os/crs";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  from: z.string().min(3),
  to: z.string().min(3),
  points: z
    .array(z.tuple([z.number(), z.number()]))
    .min(1)
    .max(5000),
});

export async function POST(request: Request) {
  let parsedBody: unknown;
  try {
    parsedBody = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "request body must be valid JSON" },
      { status: 400 },
    );
  }

  const parsed = bodySchema.safeParse(parsedBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: "body failed validation",
        details: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
      },
      { status: 400 },
    );
  }

  try {
    const result = transformPoints(parsed.data.from, parsed.data.to, parsed.data.points);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof CrsError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: 400 });
    }
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
