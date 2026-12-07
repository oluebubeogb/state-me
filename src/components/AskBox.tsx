"use client";
import { useActionState } from "react";
import { askAction } from "@/app/actions/ai";

const EXAMPLES = ["Which MDAs have the lowest budget performance?", "Where are projects stalled?", "Which projects have payments ahead of progress?", "Which indicators are off track?", "Where are most open citizen complaints?"];
export default function AskBox() {
  const [res, act, pending] = useActionState(askAction, null);
  return (
    <div>
      <form action={act} className="flex gap-2"><input name="q" placeholder="Ask about budgets, projects, indicators or citizen reports…" className="input" defaultValue={res && "question" in res ? res.question : ""} /><button className="btn-primary" disabled={pending}>{pending ? "Working…" : "Ask"}</button></form>
      <div className="mt-2 flex flex-wrap gap-2">{EXAMPLES.map((e) => <form key={e} action={act}><input type="hidden" name="q" value={e} /><button className="chip bg-slate-100 text-slate-700 hover:bg-slate-200">{e}</button></form>)}</div>
      {res && "error" in res && <p className="mt-3 text-sm text-red-700">{res.error}</p>}
      {res && "answer" in res && (
        <div className="card mt-4 p-4">
          <p className="whitespace-pre-wrap">{res.answer}</p>
          <div className="mt-3 text-xs muted">Query run: <b>{res.queryLabel}</b> · question matched by {res.routedBy === "ai" ? "AI" : "keyword rules"} · answer worded by {res.phrasedBy === "ai" ? "AI (from the rows below only)" : "template"}</div>
          <table className="tbl mt-2"><thead><tr><th>Source rows</th><th className="r">Value</th></tr></thead><tbody>{res.rows.map((r) => <tr key={r.href + r.label}><td><a href={r.href} className="drill">{r.label}</a></td><td className="r">{r.value}</td></tr>)}</tbody></table>
          {!res.rows.length && <p className="text-sm muted">No matching records.</p>}
        </div>
      )}
    </div>
  );
}
