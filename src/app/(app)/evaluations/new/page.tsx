import { pageCtx } from "@/lib/page";
import { mustCan } from "@/lib/auth";
import { Card, PageHeader } from "@/components/ui";
import EvaluationForm from "@/components/EvaluationForm";

export default async function Page() {
  await mustCan("evaluation.edit");
  const { lk } = await pageCtx();
  return <div><PageHeader title="New evaluation" /><Card><EvaluationForm lk={lk} /></Card></div>;
}
