import { notFound } from "next/navigation";

export const metadata = { title: "Design preview", robots: { index: false } };

/** Design preview: available in development only (or with ENABLE_DESIGN_PREVIEW=1). */
export default function PreviewLayout({ children }: { children: React.ReactNode }) {
  if (process.env.NODE_ENV === "production" && process.env.ENABLE_DESIGN_PREVIEW !== "1") notFound();
  return <div className="min-h-screen">{children}</div>;
}
