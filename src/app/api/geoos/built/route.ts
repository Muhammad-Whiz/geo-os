// GEO OS built environment API route: civil engineering and urban planning
// tools on user-supplied real GeoJSON and DEM grids (fixture or field data).
// All computation is deterministic; validation errors surface verbatim; no
// tool invents data. Live fetchers (Overpass street network, Open-Meteo
// elevation grid) stay in the lib for direct use and are not proxied here.
import { clientIp, jsonError } from "@/lib/geoos/http";
import { rateLimit } from "@/lib/rate-limit";
import {
  type SetbackRules,
  alignmentGeometry,
  cutFillVolumes,
  facilityCoverage,
  landUseMixEntropy,
  setbackEnvelopeCheck,
  streetNetworkStats,
  validateDemGrid,
  walkabilityIndex,
} from "@/lib/geoos/built";

export const dynamic = "force-dynamic";

// Sample payloads for the Built app UI: real Karachi fixtures used by the
// verification harness as well. Read from disk at request time; the file set
// is whitelisted, never user-controlled.
const SAMPLES: Record<string, string> = {
  dem: "tests/fixtures/built-karachi-dem.json",
  parcels: "tests/fixtures/built-karachi-parcels.json",
  streets: "tests/fixtures/built-karachi-streets.json",
  landuse: "tests/fixtures/built-karachi-landuse.json",
  facilities: "tests/fixtures/built-karachi-facilities.json",
};

const CAPABILITY = {
  app: "built",
  endpoint: "/api/geoos/built",
  method: "POST",
  body: { tool: "one of the ops below", params: "tool-specific object" },
  ops: [
    "cut-fill: params { existing: DemGrid, proposed: DemGrid, options? } earthworks volumes between two real DEM grids",
    "alignment: params { fc: GeoJSON line FeatureCollection, options? } chainage, bearings, curvature radii",
    "setback: params { parcelsFc, roadsFc, rules, buildingsFc? } zoning envelope violations",
    "street-stats: params { fc, options? } intersection density, block sizes, dead ends",
    "land-use-mix: params { fc, options? } Shannon entropy over land-use class areas",
    "walkability: params { streets, landUse?, areaPolygon?, weights? } prototype composite index",
    "coverage: params { networkFc, facilitiesFc, options? } street length share inside facility buffers",
  ],
  demGridShape: "DemGrid { origin: [lon, lat], dLatDeg, dLonDeg, rows, cols, elevationsM: row-major, row 0 southernmost }",
  rateLimit: "120 calls per minute per IP (all tools are local deterministic compute, no upstream calls)",
  honesty: "every tool is deterministic on its inputs; failures surface verbatim; nothing is synthesized",
};

export async function GET(req: Request) {
  const sample = new URL(req.url).searchParams.get("sample");
  if (sample === null) return Response.json(CAPABILITY);
  const rel = SAMPLES[sample];
  if (!rel) return jsonError(400, `unknown sample "${sample}"; must be one of ${Object.keys(SAMPLES).join(", ")}`);
  try {
    const { readFile } = await import("node:fs/promises");
    const { join } = await import("node:path");
    const abs = join(process.cwd(), rel);
    const text = await readFile(abs, "utf8");
    return new Response(text, { headers: { "Content-Type": "application/json" } });
  } catch (e) {
    return jsonError(500, `sample "${sample}" could not be read: ${(e as Error).message}`);
  }
}

function parseBody(raw: unknown): { tool: string; params: Record<string, unknown> } {
  if (!raw || typeof raw !== "object") throw new Error("request body must be a JSON object with tool and params");
  const b = raw as { tool?: unknown; params?: unknown };
  if (typeof b.tool !== "string" || b.tool.trim() === "") throw new Error("tool is required as a non-empty string");
  if (!b.params || typeof b.params !== "object" || Array.isArray(b.params)) throw new Error("params is required as a JSON object");
  return { tool: b.tool, params: b.params as Record<string, unknown> };
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(`built:${ip}`, 120, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 30 calls per minute; retry after ${rl.retryAfterSec}s`);

  let raw: unknown;
  try {
    raw = await req.json();
  } catch (e) {
    return jsonError(400, `request body is not valid JSON: ${(e as Error).message}`);
  }
  let body: { tool: string; params: Record<string, unknown> };
  try {
    body = parseBody(raw);
  } catch (e) {
    return jsonError(400, (e as Error).message);
  }

  try {
    switch (body.tool) {
      case "cut-fill": {
        const existing = validateDemGrid(body.params.existing, "params.existing");
        const proposed = validateDemGrid(body.params.proposed, "params.proposed");
        const options = (body.params.options ?? undefined) as Record<string, unknown> | undefined;
        return Response.json({ tool: body.tool, ...cutFillVolumes(existing, proposed, options as never) });
      }
      case "alignment":
        return Response.json({ tool: body.tool, ...alignmentGeometry(body.params.fc, body.params.options as never) });
      case "setback":
        return Response.json({
          tool: body.tool,
          ...setbackEnvelopeCheck(
            body.params.parcelsFc,
            body.params.roadsFc,
            body.params.rules as SetbackRules,
            body.params.buildingsFc,
          ),
        });
      case "street-stats":
        return Response.json({ tool: body.tool, ...streetNetworkStats(body.params.fc, body.params.options as never) });
      case "land-use-mix":
        return Response.json({ tool: body.tool, ...landUseMixEntropy(body.params.fc, body.params.options as never) });
      case "walkability":
        return Response.json({
          tool: body.tool,
          ...walkabilityIndex({
            streets: body.params.streets,
            landUse: body.params.landUse,
            areaPolygon: body.params.areaPolygon,
            weights: body.params.weights as never,
          }),
        });
      case "coverage":
        return Response.json({
          tool: body.tool,
          ...facilityCoverage(body.params.networkFc, body.params.facilitiesFc, body.params.options as never),
        });
      default:
        return jsonError(400, `unknown tool "${body.tool}"; must be one of ${CAPABILITY.ops.map((o) => o.split(":")[0]).join(", ")}`);
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return jsonError(400, message);
  }
}
