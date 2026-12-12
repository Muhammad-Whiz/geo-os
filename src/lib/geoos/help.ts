// GEO OS help library: typed loader over public/geoos/help-content.json plus a
// small ranked search. The JSON is the single source of truth for the docs; it
// is served verbatim by /api/geoos/help and imported client-side by the Help
// app so search filtering runs with zero network round trips.
import helpFile from "../../../public/geoos/help-content.json";

// ---------- content types ----------

export type HelpStep = { n: number; title: string; app: string; body: string };

export type HelpAppDoc = {
  id: string;
  name: string;
  status: string;
  what: string;
  workflows: string[];
  tips: string[];
};

export type HelpApiParam = { name: string; in: string; required: boolean; description: string };

export type HelpApiDoc = {
  id: string;
  method: string;
  path: string;
  summary: string;
  params: HelpApiParam[];
  response: string;
  example: string;
};

export type HelpKeyRow = { keys: string; action: string };
export type HelpTip = { tip: string; detail: string };

export type HelpFormats = {
  title: string;
  import: { format: string; kind: string; note: string }[];
  export: { format: string; extension: string; contentType: string; note: string }[];
  notes: string[];
};

export type HelpLimitation = { title: string; detail: string };

export type HelpContent = {
  version: number;
  product: string;
  productVersion: string;
  docScope: string;
  sections: {
    "getting-started": { title: string; intro: string; steps: HelpStep[] };
    apps: HelpAppDoc[];
    api: HelpApiDoc[];
    "keyboard-and-tips": { title: string; keyboard: HelpKeyRow[]; keyboardNote: string; tips: HelpTip[] };
    "data-formats": HelpFormats;
    limitations: HelpLimitation[];
  };
};

const file = helpFile as unknown as HelpContent;

export const HELP_CONTENT: HelpContent = file;

export const HELP_SECTIONS: { key: keyof HelpContent["sections"]; title: string }[] = [
  { key: "getting-started", title: HELP_CONTENT.sections["getting-started"].title },
  { key: "apps", title: "Apps" },
  { key: "api", title: "API reference" },
  { key: "keyboard-and-tips", title: HELP_CONTENT.sections["keyboard-and-tips"].title },
  { key: "data-formats", title: HELP_CONTENT.sections["data-formats"].title },
  { key: "limitations", title: "Limitations" },
];

export function getSection(key: string): unknown | null {
  const sections = HELP_CONTENT.sections as Record<string, unknown>;
  return Object.prototype.hasOwnProperty.call(sections, key) ? sections[key] : null;
}

// ---------- search ----------

export type HelpSearchHit = {
  section: string;
  sectionTitle: string;
  id: string;
  title: string;
  path?: string;
  snippet: string;
  score: number;
  matched: string[];
};

export const HELP_SEARCH_CAP = 12;

type IndexedDoc = {
  section: string;
  sectionTitle: string;
  id: string;
  title: string;
  path?: string;
  body: string;
};

let indexCache: IndexedDoc[] | null = null;

function buildIndex(): IndexedDoc[] {
  const s = HELP_CONTENT.sections;
  const docs: IndexedDoc[] = [];
  for (const step of s["getting-started"].steps) {
    docs.push({
      section: "getting-started",
      sectionTitle: s["getting-started"].title,
      id: `step-${step.n}`,
      title: `${step.n}. ${step.title}`,
      path: step.app,
      body: `${step.body} ${step.app}`,
    });
  }
  for (const app of s.apps) {
    docs.push({
      section: "apps",
      sectionTitle: "Apps",
      id: app.id,
      title: `${app.name} app`,
      path: app.id,
      body: [app.status, app.what, ...app.workflows, ...app.tips].join(" "),
    });
  }
  for (const api of s.api) {
    docs.push({
      section: "api",
      sectionTitle: "API reference",
      id: api.id,
      title: `${api.method} ${api.path}`,
      path: api.path,
      body: [api.summary, ...api.params.map((p) => `${p.name} ${p.description}`), api.response, api.example].join(" "),
    });
  }
  const kt = s["keyboard-and-tips"];
  for (const row of kt.keyboard) {
    docs.push({ section: "keyboard-and-tips", sectionTitle: kt.title, id: row.keys, title: row.keys, body: row.action });
  }
  for (const tip of kt.tips) {
    docs.push({ section: "keyboard-and-tips", sectionTitle: kt.title, id: tip.tip, title: tip.tip, body: tip.detail });
  }
  for (const f of s["data-formats"].import) {
    docs.push({ section: "data-formats", sectionTitle: s["data-formats"].title, id: `import-${f.format}`, title: `${f.format} import`, body: `${f.kind} ${f.note}` });
  }
  for (const f of s["data-formats"].export) {
    docs.push({ section: "data-formats", sectionTitle: s["data-formats"].title, id: `export-${f.format}`, title: `${f.format} export`, path: `.${f.extension}`, body: `${f.contentType} ${f.note}` });
  }
  for (const note of s["data-formats"].notes) {
    docs.push({ section: "data-formats", sectionTitle: s["data-formats"].title, id: note.slice(0, 40), title: "Format note", body: note });
  }
  for (const lim of s.limitations) {
    docs.push({ section: "limitations", sectionTitle: "Limitations", id: lim.title, title: lim.title, body: lim.detail });
  }
  return docs;
}

function tokenize(query: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of query.toLowerCase().split(/[^a-z0-9_.{}-]+/)) {
    const t = raw.trim();
    if (t.length >= 2 && !seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
  }
  return out;
}

function snippetAround(body: string, tokens: string[], width = 160): string {
  const lower = body.toLowerCase();
  let at = -1;
  for (const t of tokens) {
    const i = lower.indexOf(t);
    if (i !== -1 && (at === -1 || i < at)) at = i;
  }
  if (at === -1) return body.slice(0, width).trim();
  const start = Math.max(0, at - Math.floor(width / 3));
  const cut = body.slice(start, start + width).trim();
  return start > 0 ? `... ${cut}` : cut;
}

// Rank docs for a query: title matches outweigh path matches, path matches
// outweigh body matches; every returned hit matched at least one token.
export function searchHelp(query: string, cap: number = HELP_SEARCH_CAP): HelpSearchHit[] {
  const tokens = tokenize(query);
  if (!tokens.length) return [];
  const docs = (indexCache ??= buildIndex());
  const hits: HelpSearchHit[] = [];
  for (const d of docs) {
    const title = d.title.toLowerCase();
    const path = (d.path ?? "").toLowerCase();
    const body = d.body.toLowerCase();
    let score = 0;
    const matched: string[] = [];
    for (const t of tokens) {
      const inTitle = title.includes(t);
      const inPath = path.includes(t);
      const inBody = body.includes(t);
      if (!inTitle && !inPath && !inBody) continue;
      matched.push(t);
      if (inTitle) score += 10;
      if (inPath) score += 6;
      if (inBody) score += 2;
      if (title === t || title.startsWith(t)) score += 3;
    }
    if (!matched.length || score <= 0) continue;
    hits.push({
      section: d.section,
      sectionTitle: d.sectionTitle,
      id: d.id,
      title: d.title,
      path: d.path,
      snippet: snippetAround(d.body, tokens),
      score,
      matched,
    });
  }
  hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  return hits.slice(0, cap);
}
