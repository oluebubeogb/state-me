import { PageHeader, Card } from "@/components/ui";
import UploadForm from "@/components/ingest/UploadForm";
import { requireViewer } from "@/lib/auth";
import { FileUp, Table } from "lucide-react";

export const metadata = { title: "Import budget" };
export default async function Page() {
  await requireViewer("budget.edit");
  return (
    <div>
      <PageHeader icon={FileUp} title="Import budget lines" subtitle="Upload the appropriation, release or expenditure schedule as CSV or Excel. Columns are mapped in the next step (AI suggests a mapping when configured)." />
      <Card><UploadForm intent="budget_line" /></Card>
      <Card icon={Table} tone="slate" className="mt-4" title="Expected columns">
        <p className="text-sm">code, description, mda (code or name), programme, sector, lga/area, econ (economic class code), appropriation, revised, released, spent. Headers do not need to match exactly.</p>
      </Card>
    </div>
  );
}
