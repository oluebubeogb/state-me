import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx, one, type Sp } from "@/lib/page";
import { inScope } from "@/lib/rbac";
import { FIELDS, TABLE_TARGETS, TARGET_LABEL, suggestMappingRules, type TableTarget } from "@/lib/ingest/targets";
import type { Extracted } from "@/lib/ingest/extract";
import { CONTENT_KINDS } from "@/lib/ingest/pipeline";
import { approveItemAction, mappingAction, rejectItemAction, reprocessAction, retargetAction, visibilityAction } from "@/app/actions/ingest";
import { Card, Notice, PageHeader, StatusChip } from "@/components/ui";
import { Columns3, Eye, FileStack, ListChecks } from "lucide-react";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Sp }) {
  const { id } = await params;
  const sp = await searchParams;
  const { lk, v } = await pageCtx();
  const [f] = await db.select().from(schema.sourceFiles).where(eq(schema.sourceFiles.id, id));
  if (!f || !inScope(v!.actor, { mdaId: f.mdaId })) notFound();
  const [mapRow] = await db.select().from(schema.ingestMappings).where(eq(schema.ingestMappings.sourceFileId, id));
  const items = await db.select().from(schema.ingestItems).where(eq(schema.ingestItems.sourceFileId, id)).orderBy(asc(schema.ingestItems.createdAt));
  const ex = f.extracted as Extracted | null;
  const target = ((one(sp.target) || mapRow?.targetType || "project") as TableTarget);
  const sheet = ex?.kind === "table" ? ex.sheets.find((x) => x.name === mapRow?.sheet) ?? ex.sheets[0] : null;
  const mapping = mapRow && mapRow.targetType === target ? mapRow.mapping : sheet ? suggestMappingRules(sheet.headers, target) : {};
  const back = `/ingest/${id}`;
  const pending = items.filter((i) => i.status === "pending");
  const label = (k: string) => k.replace(/_/g, " ");
  return (
    <div>
      <PageHeader icon={FileStack} title={f.filename} subtitle={<span className="inline-flex flex-wrap gap-2"><StatusChip tone="blue">{f.fileType.toUpperCase()}</StatusChip><StatusChip tone={f.visibility === "public" ? "green" : "slate"}>{f.visibility} source</StatusChip><StatusChip tone={f.status === "failed" ? "red" : "amber"}>{f.status}</StatusChip>{f.mdaId && <span>{lk.byId.get(f.mdaId)?.name}</span>}</span>}
        actions={<><a className="btn-soft btn-sm" href={`/sources/${f.id}`}>Download original</a>
          <form action={visibilityAction}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="back" value={back} /><input type="hidden" name="visibility" value={f.visibility === "public" ? "private" : "public"} /><button className="btn-soft btn-sm">Make {f.visibility === "public" ? "private" : "public"}</button></form>
          <form action={reprocessAction}><input type="hidden" name="id" value={f.id} /><button className="btn-soft btn-sm">Re-extract</button></form></>} />
      {sp.err && <div className="mb-3"><Notice tone="error">{one(sp.err)}</Notice></div>}
      {f.error && <div className="mb-3"><Notice tone="error">Extraction failed: {f.error}</Notice></div>}
      {f.status === "queued" || f.status === "processing" ? <Notice>The worker is extracting this file. Refresh in a moment.</Notice> : null}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card icon={Eye} tone="sky" title="Source preview" className="max-h-[80vh] overflow-auto">
          {ex?.kind === "table" && sheet ? (
            <>
              <p className="mb-2 text-xs muted">Sheet “{sheet.name}”, {sheet.rows.length} rows. Row numbers match the original file.</p>
              <table className="tbl text-xs"><thead><tr><th>Row</th>{sheet.headers.map((h) => <th key={h}>{h}</th>)}</tr></thead>
                <tbody>{sheet.rows.slice(0, 200).map((r, i) => <tr key={i} id={`row-${i + 2}`}><td className="muted">{i + 2}</td>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table>
            </>
          ) : ex?.kind === "text" ? ex.pages.map((p, i) => <div key={i} id={`page-${i + 1}`} className="mb-4"><div className="label">Page {i + 1}</div><pre className="whitespace-pre-wrap rounded bg-slate-50 p-3 text-xs">{p || "(no text on this page)"}</pre></div>) : <p className="muted">Nothing extracted yet.</p>}
        </Card>
        <div className="space-y-4">
          {ex?.kind === "table" && sheet && (
            <Card icon={Columns3} tone="violet" title="Column mapping">
              <form action={retargetAction} className="mb-3 flex items-end gap-2"><input type="hidden" name="id" value={f.id} /><div className="flex-1"><label className="label">These rows are</label><select name="target" defaultValue={target} className="input">{TABLE_TARGETS.map((t) => <option key={t} value={t}>{TARGET_LABEL[t]}</option>)}</select></div><button className="btn-soft">Change</button></form>
              <form action={mappingAction} className="space-y-2">
                <input type="hidden" name="id" value={f.id} /><input type="hidden" name="target" value={target} /><input type="hidden" name="sheet" value={sheet.name} />
                <p className="text-xs muted">Suggested by {mapRow?.targetType === target ? (mapRow.suggestedBy === "ai" ? "AI (check it)" : "header-matching rules") : "header-matching rules"}{mapRow?.confirmedAt ? ", confirmed" : ""}. Choose the column for each field.</p>
                {FIELDS[target].map((fd) => (
                  <div key={fd.key} className="grid grid-cols-2 items-center gap-2 text-sm"><span>{fd.label}{fd.required ? " *" : ""}</span>
                    <select name={`map_${fd.key}`} defaultValue={mapping[fd.key] ?? ""} className="input py-1"><option value="">(not in file)</option>{sheet.headers.map((h) => <option key={h} value={h}>{h}</option>)}</select></div>
                ))}
                <button className="btn-primary">Confirm mapping and propose {sheet.rows.length} records</button>
              </form>
            </Card>
          )}
          <Card icon={ListChecks} tone="amber" title={`Review queue (${pending.length} pending)`} id="review">
            {!items.length && <p className="text-sm muted">No proposed records yet.</p>}
            <div className="space-y-3">
              {items.map((it) => {
                const anchor = it.sourceRef.startsWith("page:") ? `#page-${it.sourceRef.slice(5)}` : `#row-${it.sourceRef.split("row:")[1]}`;
                const p = it.payload as Record<string, unknown>;
                const fields = it.targetType === "content_item" ? ["kind", "title", "body", "projectCode"] : FIELDS[it.targetType as TableTarget]?.map((x) => x.key) ?? Object.keys(p);
                return (
                  <div key={it.id} className={`rounded-lg border p-3 ${it.status === "pending" ? "border-slate-200" : "border-slate-100 bg-slate-50 opacity-80"}`}>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs"><span><a href={anchor}>{it.sourceRef}</a> → {it.targetType.replace("_", " ")}</span>
                      <StatusChip tone={it.status === "approved" ? "green" : it.status === "rejected" ? "red" : "amber"}>{it.status}</StatusChip></div>
                    {(it.errors as string[]).length > 0 && <ul className="mb-2 list-disc pl-5 text-xs text-red-700">{(it.errors as string[]).map((e) => <li key={e}>{e}</li>)}</ul>}
                    {it.status === "pending" ? (
                      <form action={approveItemAction} className="space-y-1.5">
                        <input type="hidden" name="itemId" value={it.id} /><input type="hidden" name="back" value={back} />
                        {fields.map((k) => k === "body" ? <div key={k}><label className="label">{label(k)}</label><textarea name={`f_${k}`} defaultValue={String(p[k] ?? "")} rows={4} className="input text-sm" /></div>
                          : k === "kind" ? <div key={k}><label className="label">Content type</label><select name="f_kind" defaultValue={String(p.kind ?? "document_text")} className="input py-1 text-sm">{CONTENT_KINDS.map((c) => <option key={c} value={c}>{c.replace(/_/g, " ")}</option>)}</select></div>
                          : <div key={k} className="grid grid-cols-3 items-center gap-2"><label className="text-xs text-slate-600">{label(k)}</label><input name={`f_${k}`} defaultValue={p[k] == null ? "" : String(p[k])} className="input col-span-2 py-1 text-sm" /></div>)}
                        <div className="flex gap-2 pt-1"><button className="btn-primary btn-sm">Approve as draft</button><button formAction={rejectItemAction} className="btn-danger btn-sm">Reject</button></div>
                      </form>
                    ) : it.createdRecordId ? <p className="text-xs">Created {it.createdRecordType?.replace("_", " ")} <Link href={recordHref(it.createdRecordType!, it.createdRecordId, p)}>{String(p.title ?? p.code ?? p.certificate_no ?? it.createdRecordId).slice(0, 80)}</Link> (draft).</p> : null}
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function recordHref(type: string, id: string, p: Record<string, unknown>) {
  if (type === "project") return `/projects/${id}`;
  if (type === "budget_line") return `/budget/lines/${id}`;
  if (type === "indicator_actual") return `/results/indicators/${p.indicatorId}`;
  if (type === "milestone" || type === "payment") return `/projects/${p.projectId}`;
  return `/content/${id}`;
}
