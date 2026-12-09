import { DATASETS } from "@/lib/open-data";
import { REPORTS } from "@/lib/exports";
import { Card, PageHeader } from "@/components/ui";
import { Database, Download, FileText } from "lucide-react";

export const metadata = { title: "Downloads" };
export default function Page() {
  return (
    <div>
      <PageHeader icon={Download} title="Download open data" subtitle="Published data only, free to reuse. Citizen reports contain no personal details." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card icon={Database} title="Datasets"><table className="tbl"><tbody>{Object.entries(DATASETS).map(([k, d]) => <tr key={k}><td>{d.label}</td><td className="r whitespace-nowrap"><a href={`/api/open-data/${k}?format=csv`}>CSV</a> · <a href={`/api/open-data/${k}?format=json`}>JSON</a> · <a href={`/api/open-data/${k}?format=xlsx`}>Excel</a></td></tr>)}</tbody></table></Card>
        <Card icon={FileText} tone="slate" title="Standard reports"><table className="tbl"><tbody>{Object.entries(REPORTS).map(([k, l]) => <tr key={k}><td>{l}</td><td className="r"><a href={`/api/export/${k}?format=pdf`}>PDF</a> · <a href={`/api/export/${k}?format=xlsx`}>Excel</a></td></tr>)}</tbody></table></Card>
      </div>
    </div>
  );
}
