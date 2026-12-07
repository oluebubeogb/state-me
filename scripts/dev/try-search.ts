import { reindexAll } from "@/lib/search/index";
import { runSearch } from "@/lib/search/service";
(async () => {
  const t = Date.now(); const n = await reindexAll(); console.log("indexed", n, Date.now() - t, "ms");
  for (const q of ["borehole", "clinic", "How much has been spent on health this year?", "Which projects are behind schedule?", "schol"]) {
    const r = await runSearch({ q, mode: "public", actor: null, answer: true });
    console.log(q, "=>", r.groups.map((g) => `${g.key}:${g.total}`).join(" "), r.answer ? JSON.stringify(r.answer.parts) : "");
  }
  process.exit(0);
})();
