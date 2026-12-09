import FieldCapture from "@/components/FieldCapture";
import { PageHeader } from "@/components/ui";
import { requireViewer } from "@/lib/auth";
import { Camera } from "lucide-react";

export const metadata = { title: "Site visit" };
export default async function Page({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  await requireViewer("visit.create");
  const { project } = await searchParams;
  return (
    <div>
      <PageHeader icon={Camera} title="Field site visit" subtitle="Works offline once this page has been opened. Install the app from the browser menu for the best experience in the field." />
      <FieldCapture initialProject={project} />
    </div>
  );
}
