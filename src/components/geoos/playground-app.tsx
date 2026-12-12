"use client";

// GEO OS API Playground: a live endpoint testing console over the real API
// surface. The catalogue comes from src/lib/geoos/playground.ts (derived from
// the actual route files); every Send is a real HTTP call from the browser to
// this server, responses are shown verbatim (pretty JSON with collapsible
// depth or raw text), requests preview as their curl equivalent, and the last
// 10 requests stay replayable. No mock data anywhere in this app.

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight, Copy, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ENDPOINTS, buildRequest, describeResponse, endpointById } from "@/lib/geoos/playground";
import type { BuiltRequest, DescribedResponse, PlaygroundEndpoint, PlaygroundParam } from "@/lib/geoos/playground";

const METHOD_STYLES: Record<string, string> = {
  GET: "border-emerald-800 bg-emerald-950/50 text-emerald-300",
  POST: "border-amber-800 bg-amber-950/50 text-amber-300",
  PATCH: "border-sky-800 bg-sky-950/50 text-sky-300",
  DELETE: "border-red-800 bg-red-950/50 text-red-300",
};

const MAX_NODE_CHILDREN = 50;
const RAW_TEXT_CAP = 200_000;
const HISTORY_CAP = 10;

type HistoryItem = {
  seq: number;
  endpointId: string;
  method: string;
  displayUrl: string;
  status: number;
  latencyMs: number;
  // Built request for replay; null when the request carried a file upload,
  // because file bytes are not retained after the send.
  request: BuiltRequest | null;
};

function methodChipClass(method: string): string {
  return METHOD_STYLES[method] ?? "border-zinc-700 bg-zinc-900 text-zinc-300";
}

function statusChipClass(status: number): string {
  if (status >= 200 && status < 300) return "border-emerald-800 bg-emerald-950/50 text-emerald-300";
  if (status >= 300 && status < 400) return "border-sky-800 bg-sky-950/50 text-sky-300";
  if (status >= 400 && status < 500) return "border-amber-800 bg-amber-950/50 text-amber-300";
  return "border-red-800 bg-red-950/50 text-red-300";
}

async function copyWithFallback(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the textarea path
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1048576).toFixed(2)} MB`;
}

function formatScalar(v: unknown): string {
  if (typeof v === "string") {
    const q = JSON.stringify(v);
    return q.length > 220 ? `${q.slice(0, 217)}... (${q.length} chars)` : q;
  }
  if (v === null) return "null";
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return JSON.stringify(v);
}

function JsonNode({ label, value, depth }: { label: string; value: unknown; depth: number }) {
  const [open, setOpen] = useState(depth < 2);
  const isArray = Array.isArray(value);
  const isObject = !isArray && typeof value === "object" && value !== null;

  if (!isArray && !isObject) {
    return (
      <div className="flex gap-1.5 py-px">
        <span className="shrink-0 text-zinc-400">{label}:</span>
        <span className="break-all text-emerald-300">{formatScalar(value)}</span>
      </div>
    );
  }

  const entries: [string, unknown][] = isArray
    ? (value as unknown[]).map((v, i) => [String(i), v])
    : Object.entries(value as Record<string, unknown>);
  const total = entries.length;

  if (total === 0) {
    return (
      <div className="py-px">
        <span className="text-zinc-400">{label}:</span> <span className="text-zinc-500">{isArray ? "[]" : "{}"}</span>
      </div>
    );
  }

  const shown = entries.slice(0, MAX_NODE_CHILDREN);

  return (
    <div className="min-w-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`${open ? "Collapse" : "Expand"} ${label}`}
        className="flex max-w-full items-center gap-1 py-px text-left"
      >
        {open ? <ChevronDown className="h-3 w-3 shrink-0 text-zinc-500" /> : <ChevronRight className="h-3 w-3 shrink-0 text-zinc-500" />}
        <span className="text-zinc-400">{label}:</span>
        <span className="text-zinc-500">{isArray ? `Array(${total})` : `Object(${total})`}</span>
      </button>
      {open ? (
        <div className="ml-3 border-l border-zinc-800 pl-2">
          {shown.map(([k, v]) => (
            <JsonNode key={k} label={k} value={v} depth={depth + 1} />
          ))}
          {total > shown.length ? <div className="py-px text-zinc-500">+ {total - shown.length} more entries not rendered</div> : null}
        </div>
      ) : null}
    </div>
  );
}

function initialValues(endpoint: PlaygroundEndpoint): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of endpoint.params) {
    if (p.type === "file") {
      out[p.name] = "";
      continue;
    }
    if (p.in === "body") {
      const s = endpoint.sampleBody?.[p.name];
      if (s === undefined) {
        out[p.name] = "";
      } else if (p.type === "json") {
        out[p.name] = JSON.stringify(s, null, 2);
      } else {
        out[p.name] = String(s);
      }
      continue;
    }
    out[p.name] = endpoint.sampleValues?.[p.name] ?? "";
  }
  return out;
}

function ParamRow({
  param,
  value,
  file,
  onText,
  onFile,
}: {
  param: PlaygroundParam;
  value: string;
  file: File | null;
  onText: (name: string, v: string) => void;
  onFile: (name: string, f: File | null) => void;
}) {
  const inputId = `pg-param-${param.name}`;
  const numeric = param.type === "number" || param.type === "integer";
  return (
    <div className="min-w-0">
      <label htmlFor={inputId} className="flex flex-wrap items-baseline gap-x-2 text-xs text-zinc-300">
        <span className="font-mono text-zinc-100">
          {param.name}
          {param.required ? <span className="text-emerald-400"> *</span> : null}
        </span>
        <span className="text-[10px] uppercase tracking-wide text-zinc-500">
          {param.in} / {param.type}
        </span>
      </label>
      {param.type === "file" ? (
        <input
          id={inputId}
          type="file"
          accept=".tif,.tiff,.cog"
          aria-label={`Upload file for ${param.name}`}
          className="mt-1 w-full min-w-0 text-xs text-zinc-400 file:mr-2 file:rounded file:border file:border-zinc-700 file:bg-zinc-800 file:px-2 file:py-1 file:text-xs file:text-zinc-200"
          onChange={(e) => onFile(param.name, e.target.files?.[0] ?? null)}
        />
      ) : param.type === "json" ? (
        <Textarea
          id={inputId}
          value={value}
          rows={5}
          aria-label={`Param ${param.name} JSON value`}
          className="mt-1 min-w-0 resize-y border-zinc-800 bg-zinc-950 font-mono text-xs text-zinc-100 focus-visible:ring-emerald-700"
          onChange={(e) => onText(param.name, e.target.value)}
        />
      ) : (
        <Input
          id={inputId}
          value={value}
          inputMode={numeric ? "decimal" : "text"}
          aria-label={`Param ${param.name}${param.in === "query" ? " (query)" : param.in === "path" ? " (path)" : ""}`}
          className="mt-1 min-w-0 border-zinc-800 bg-zinc-950 font-mono text-xs text-zinc-100 focus-visible:ring-emerald-700"
          onChange={(e) => onText(param.name, e.target.value)}
        />
      )}
      {param.type === "file" && file ? (
        <p className="mt-1 text-[11px] text-emerald-400">
          {file.name}, {formatBytes(file.size)}
        </p>
      ) : null}
      <p className="mt-1 text-[11px] leading-snug text-zinc-500">{param.description}</p>
    </div>
  );
}

export function PlaygroundApp() {
  const [filter, setFilter] = useState("");
  const [selectedId, setSelectedId] = useState(ENDPOINTS[0]?.id ?? "");
  const [text, setText] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const [sending, setSending] = useState(false);
  const [response, setResponse] = useState<DescribedResponse | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [rawView, setRawView] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [origin, setOrigin] = useState("");
  const [curlCopied, setCurlCopied] = useState(false);
  const seqRef = useRef(1);

  const selected = endpointById(selectedId) ?? ENDPOINTS[0];

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    const ep = endpointById(selectedId);
    if (ep) {
      setText(initialValues(ep));
      setFiles({});
    }
  }, [selectedId]);

  const groups = useMemo(() => [...new Set(ENDPOINTS.map((e) => e.group))], []);
  const pathCount = useMemo(() => new Set(ENDPOINTS.map((e) => e.path)).size, []);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return ENDPOINTS;
    return ENDPOINTS.filter(
      (e) => e.id.toLowerCase().includes(q) || e.path.toLowerCase().includes(q) || e.method.toLowerCase().includes(q) || e.description.toLowerCase().includes(q)
    );
  }, [filter]);

  const converted = useMemo(() => {
    const out: Record<string, unknown> = {};
    if (!selected) return out;
    for (const p of selected.params) {
      if (p.type === "file") continue;
      const t = (text[p.name] ?? "").trim();
      if (t !== "") out[p.name] = t;
    }
    return out;
  }, [selected, text]);

  const preview = useMemo(() => {
    if (!selected) return { req: null as BuiltRequest | null, err: null as string | null };
    try {
      return { req: buildRequest(selected, converted, origin), err: null };
    } catch (e) {
      return { req: null, err: (e as Error).message };
    }
  }, [selected, converted, origin]);

  function recordHistory(ep: PlaygroundEndpoint, req: BuiltRequest, status: number, latencyMs: number, keepsFile: boolean) {
    const item: HistoryItem = {
      seq: seqRef.current++,
      endpointId: ep.id,
      method: req.method,
      displayUrl: req.url.replace(/^https?:\/\/[^/]+/, ""),
      status,
      latencyMs,
      request: keepsFile ? null : req,
    };
    setHistory((h) => [item, ...h].slice(0, HISTORY_CAP));
  }

  async function performSend(ep: PlaygroundEndpoint, req: BuiltRequest, formData: FormData | null) {
    const started = performance.now();
    let res: Response;
    try {
      res = await fetch(req.url, formData ? { method: req.method, body: formData } : { method: req.method, headers: req.headers, body: req.body });
    } catch (e) {
      setSendError(`request failed before a response arrived: ${(e as Error).message}`);
      setSending(false);
      return;
    }
    const latencyMs = Math.round((performance.now() - started) * 100) / 100;
    let bodyText = "";
    try {
      bodyText = new TextDecoder().decode(await res.arrayBuffer());
    } catch (e) {
      bodyText = `(response body could not be decoded: ${(e as Error).message})`;
    }
    const described = describeResponse(res.status, res.headers, bodyText, latencyMs);
    setResponse(described);
    setRawView(!described.isJson);
    setSendError(null);
    recordHistory(ep, req, described.status, described.latencyMs, formData !== null);
    setSending(false);
  }

  async function send() {
    if (!selected || sending) return;
    setSending(true);
    setSendError(null);
    try {
      if (selected.requiresFile) {
        const fd = new FormData();
        for (const p of selected.params) {
          if (p.type === "file") {
            const f = files[p.name];
            if (p.required && !f) throw new Error(p.missingError ?? `missing required file "${p.name}"`);
            if (f) fd.append(p.name, f);
            continue;
          }
          const t = (text[p.name] ?? "").trim();
          if (t !== "") fd.append(p.name, t);
        }
        const req = buildRequest(selected, converted, origin);
        await performSend(selected, req, fd);
      } else {
        // buildRequest throws the verbatim validation error when a required
        // param is missing; nothing is sent in that case.
        const req = buildRequest(selected, converted, origin);
        await performSend(selected, req, null);
      }
    } catch (e) {
      setSendError((e as Error).message);
      setSending(false);
    }
  }

  async function replay(item: HistoryItem) {
    if (!item.request) {
      setSendError("replay unavailable: this request carried a file upload and file bytes are not retained; pick the file again and send it fresh");
      return;
    }
    const ep = endpointById(item.endpointId);
    if (!ep) {
      setSendError(`replay unavailable: endpoint ${item.endpointId} is no longer in the catalogue`);
      return;
    }
    setSending(true);
    setSendError(null);
    await performSend(ep, item.request, null);
  }

  function resetSample() {
    if (!selected) return;
    setText(initialValues(selected));
    setFiles({});
    setSendError(null);
  }

  async function copyCurl() {
    if (!preview.req) return;
    const ok = await copyWithFallback(preview.req.curl);
    if (ok) {
      setCurlCopied(true);
      window.setTimeout(() => setCurlCopied(false), 1500);
    }
  }

  if (!selected) {
    return (
      <section aria-label="Playground" className="rounded-lg border border-zinc-800 bg-zinc-900 p-6 text-sm text-zinc-400">
        Playground catalogue is empty.
      </section>
    );
  }

  return (
    <section aria-label="Playground" className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-sm font-semibold text-zinc-100">API Playground</h2>
        <span className="text-xs text-zinc-500">
          {ENDPOINTS.length} methods across {pathCount} paths; every send is a real HTTP call to this server
        </span>
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-[minmax(230px,300px)_minmax(0,1fr)]">
        {/* endpoint catalogue */}
        <nav aria-label="Endpoint catalogue" className="flex min-w-0 flex-col gap-2 rounded-lg border border-zinc-800 bg-zinc-900 p-2">
          <Input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter endpoints"
            aria-label="Filter endpoints"
            className="h-8 min-w-0 border-zinc-800 bg-zinc-950 text-xs text-zinc-100 focus-visible:ring-emerald-700"
          />
          <div className="max-h-72 min-w-0 overflow-auto lg:max-h-[62vh]" aria-label="Endpoint catalogue">
            {groups.map((g) => {
              const items = filtered.filter((e) => e.group === g);
              if (items.length === 0) return null;
              return (
                <div key={g} className="mb-2">
                  <div className="px-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">{g}</div>
                  <ul className="flex flex-col gap-0.5">
                    {items.map((e) => (
                      <li key={e.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedId(e.id)}
                          aria-label={`Select endpoint ${e.method} ${e.path}`}
                          aria-current={e.id === selected.id}
                          className={`flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs ${
                            e.id === selected.id ? "bg-emerald-950/60 text-emerald-200" : "text-zinc-300 hover:bg-zinc-800"
                          }`}
                        >
                          <span className={`shrink-0 rounded border px-1 py-px font-mono text-[10px] ${methodChipClass(e.method)}`}>{e.method}</span>
                          <span className="min-w-0 break-all font-mono text-[11px] leading-tight">{e.path}</span>
                          {e.requiresFile ? <span className="shrink-0 rounded border border-zinc-700 px-1 text-[9px] uppercase text-zinc-400">file</span> : null}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
            {filtered.length === 0 ? <p className="px-1 py-2 text-xs text-zinc-500">no endpoint matches &quot;{filter}&quot;</p> : null}
          </div>
        </nav>

        {/* detail pane */}
        <div className="flex min-w-0 flex-col gap-3">
          <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${methodChipClass(selected.method)}`}>{selected.method}</span>
              <span className="min-w-0 break-all font-mono text-xs text-zinc-100">{selected.path}</span>
            </div>
            <p className="mt-1.5 text-xs leading-snug text-zinc-400">{selected.description}</p>
          </div>

          <div role="group" aria-label={`Parameters for ${selected.method} ${selected.path}`} className="rounded-lg border border-zinc-800 bg-zinc-900 p-3">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Parameters</div>
            {selected.params.length === 0 ? (
              <p className="text-xs text-zinc-500">This endpoint takes no parameters.</p>
            ) : (
              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                {selected.params.map((p) => (
                  <ParamRow
                    key={p.name}
                    param={p}
                    value={text[p.name] ?? ""}
                    file={files[p.name] ?? null}
                    onText={(name, v) => setText((t) => ({ ...t, [name]: v }))}
                    onFile={(name, f) => setFiles((fs) => ({ ...fs, [name]: f }))}
                  />
                ))}
              </div>
            )}
            {selected.params.some((p) => p.in === "path") ? (
              <p className="mt-2 text-[11px] text-zinc-500">
                Path id fields prefill with tokens like {"{{datasetId}}"}: replace them with a real id (copy one from a list response or the history).
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={sending}
              aria-label={`Send ${selected.method} request to ${selected.path}`}
              className="gap-1.5 bg-emerald-600 px-3 text-xs text-zinc-50 hover:bg-emerald-500"
              onClick={send}
            >
              <Play className="h-3.5 w-3.5" />
              {sending ? "Sending..." : "Send"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label="Reset form to sample values"
              className="gap-1.5 border-zinc-800 px-2 text-xs text-zinc-300 hover:border-emerald-700 hover:text-emerald-300"
              onClick={resetSample}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset sample
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!preview.req}
              aria-label="Copy request as curl"
              className="gap-1.5 border-zinc-800 px-2 text-xs text-zinc-300 hover:border-emerald-700 hover:text-emerald-300"
              onClick={copyCurl}
            >
              {curlCopied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              Copy as curl
            </Button>
          </div>

          {/* request preview */}
          <section aria-label="Request preview" className="rounded-lg border border-zinc-800 bg-zinc-900 p-3">
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Request preview</div>
            {preview.err ? (
              <p className="break-words font-mono text-xs text-amber-400" role="alert">
                {preview.err}
              </p>
            ) : preview.req ? (
              <div className="flex min-w-0 flex-col gap-1.5">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className={`shrink-0 rounded border px-1 py-px font-mono text-[10px] ${methodChipClass(preview.req.method)}`}>{preview.req.method}</span>
                  <span className="min-w-0 break-all font-mono text-xs text-zinc-100">{preview.req.url}</span>
                </div>
                {preview.req.body !== null ? (
                  <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded border border-zinc-800 bg-zinc-950 p-2 font-mono text-xs text-zinc-300">{preview.req.body}</pre>
                ) : null}
                <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded border border-zinc-800 bg-zinc-950 p-2 font-mono text-xs text-emerald-300" aria-label="curl equivalent">{preview.req.curl}</pre>
                {selected.requiresFile ? (
                  <p className="text-[11px] text-zinc-500">Multipart send: the picked file is attached as FormData alongside the fields above (the curl line shows the file placeholder).</p>
                ) : null}
              </div>
            ) : null}
          </section>

          {sendError ? (
            <p className="break-words rounded-lg border border-amber-900 bg-amber-950/40 p-2 font-mono text-xs text-amber-300" role="alert">
              {sendError}
            </p>
          ) : null}

          {/* response viewer */}
          {response ? (
            <section aria-label="Response viewer" className="rounded-lg border border-zinc-800 bg-zinc-900 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${statusChipClass(response.status)}`}>{response.status}</span>
                <span className="font-mono text-xs text-zinc-300">{response.latencyMs} ms</span>
                <span className="font-mono text-xs text-zinc-500">{formatBytes(response.sizeBytes)}</span>
                <span className="min-w-0 break-all font-mono text-[11px] text-zinc-500">{response.contentType}</span>
                <div className="ml-auto flex gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant={rawView ? "outline" : "secondary"}
                    aria-label="Show raw response body"
                    aria-pressed={rawView}
                    className="h-7 border-zinc-800 px-2 text-[11px] text-zinc-300"
                    onClick={() => setRawView(true)}
                  >
                    Raw
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={rawView ? "secondary" : "outline"}
                    aria-label="Show pretty JSON response body"
                    aria-pressed={!rawView}
                    className="h-7 border-zinc-800 px-2 text-[11px] text-zinc-300"
                    onClick={() => setRawView(false)}
                  >
                    Pretty
                  </Button>
                </div>
              </div>

              <div className="mt-2 min-w-0">
                {rawView ? (
                  <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all rounded border border-zinc-800 bg-zinc-950 p-2 font-mono text-xs text-zinc-300">
                    {response.bodyText.length > RAW_TEXT_CAP
                      ? `${response.bodyText.slice(0, RAW_TEXT_CAP)}\n... (truncated preview: ${response.bodyText.length} chars total)`
                      : response.bodyText}
                  </pre>
                ) : response.isJson ? (
                  <div className="max-h-72 overflow-auto rounded border border-zinc-800 bg-zinc-950 p-2 font-mono text-xs">
                    <JsonNode label="root" value={response.json} depth={0} />
                  </div>
                ) : (
                  <p className="text-xs text-zinc-500">
                    Non-JSON response ({response.contentType}); switch to Raw for the body{response.contentType.includes("octet-stream") || response.contentType.includes("zip") ? " (binary content previews garbled, size is exact)" : ""}.
                  </p>
                )}
              </div>

              <details className="mt-2">
                <summary className="cursor-pointer text-[11px] text-zinc-500">Response headers ({response.headers.length})</summary>
                <ul className="mt-1 flex flex-col gap-0.5">
                  {response.headers.map((h) => (
                    <li key={`${h.name}:${h.value}`} className="flex min-w-0 flex-wrap gap-x-2 font-mono text-[11px]">
                      <span className="text-zinc-400">{h.name}:</span>
                      <span className="min-w-0 break-all text-zinc-300">{h.value}</span>
                    </li>
                  ))}
                </ul>
              </details>
            </section>
          ) : null}

          {/* history */}
          <section aria-label="Request history" className="rounded-lg border border-zinc-800 bg-zinc-900 p-3">
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">History (last {HISTORY_CAP})</div>
            {history.length === 0 ? (
              <p className="text-xs text-zinc-500">No requests sent yet.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {history.map((h) => (
                  <li key={h.seq} className="flex min-w-0 flex-wrap items-center gap-2 rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5">
                    <span className={`shrink-0 rounded border px-1 py-px font-mono text-[10px] ${methodChipClass(h.method)}`}>{h.method}</span>
                    <span className="min-w-0 flex-1 break-all font-mono text-[11px] text-zinc-300">{h.displayUrl}</span>
                    <span className={`shrink-0 rounded border px-1 font-mono text-[10px] ${statusChipClass(h.status)}`}>{h.status}</span>
                    <span className="shrink-0 font-mono text-[10px] text-zinc-500">{h.latencyMs} ms</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={sending}
                      aria-label={`Replay ${h.method} ${h.displayUrl}`}
                      className="h-6 shrink-0 gap-1 border-zinc-800 px-1.5 text-[10px] text-zinc-300 hover:border-emerald-700 hover:text-emerald-300"
                      onClick={() => replay(h)}
                    >
                      <RotateCcw className="h-3 w-3" />
                      Replay
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </section>
  );
}
