import { PageHeader } from "@/components/ui";
import AskBox from "@/components/AskBox";
import { requireViewer } from "@/lib/auth";

export const metadata = { title: "Ask the data" };
export default async function Page() {
  await requireViewer();
  return <div><PageHeader title="Ask the data" subtitle="Questions are answered only from database queries within your access. Every answer lists the records it used; click one to check it." /><AskBox /></div>;
}
