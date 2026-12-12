// GEO OS help API: serves the static product documentation JSON.
//   GET /api/geoos/help              -> the full doc
//   GET /api/geoos/help?section=key  -> one section (unknown key: 400 with the valid list)
//   GET /api/geoos/help?q=text       -> ranked search hits across titles, paths and bodies
// The content is statically imported from public/geoos/help-content.json (the
// same file the Help app imports client-side), so no fs reads are needed.
import { HELP_CONTENT, HELP_SECTIONS, getSection, searchHelp } from "@/lib/geoos/help";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = url.searchParams.get("q")?.trim() ?? "";
  const section = url.searchParams.get("section")?.trim() ?? "";

  if (q) {
    return Response.json({
      query: q,
      hits: searchHelp(q),
    });
  }

  if (section) {
    const data = getSection(section);
    if (data === null) {
      return Response.json(
        { error: `unknown section "${section}"; valid sections: ${HELP_SECTIONS.map((s) => s.key).join(", ")}` },
        { status: 400 },
      );
    }
    return Response.json({ section, data });
  }

  return Response.json(HELP_CONTENT);
}
