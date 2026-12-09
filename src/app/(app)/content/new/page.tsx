import { pageCtx } from "@/lib/page";
import { mustCan } from "@/lib/auth";
import { Card, PageHeader } from "@/components/ui";
import ContentForm from "@/components/ContentForm";
import { Library } from "lucide-react";

export default async function Page() {
  const v = await mustCan("content.edit");
  const { lk } = await pageCtx();
  return <div><PageHeader icon={Library} title="New content" subtitle="Saved as a draft; publishing needs review." /><Card><ContentForm lk={lk} lockMda={v.actor.role === "mda_officer" ? v.actor.mdaId : null} /></Card></div>;
}
