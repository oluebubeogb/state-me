import { pageCtx } from "@/lib/page";
import { mustCan } from "@/lib/auth";
import { Card, PageHeader } from "@/components/ui";
import EvaluationForm from "@/components/EvaluationForm";
import { FlaskConical } from "lucide-react";

export default async function Page() {
  await mustCan("evaluation.edit");
  const { lk } = await pageCtx();
  return <div><PageHeader icon={FlaskConical} title="New evaluation" /><Card><EvaluationForm lk={lk} /></Card></div>;
}
