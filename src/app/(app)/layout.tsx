import AppShell from "@/components/AppShell";
import { requireViewer } from "@/lib/auth";

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireViewer();
  return <AppShell>{children}</AppShell>;
}
