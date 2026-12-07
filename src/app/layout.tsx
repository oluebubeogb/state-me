import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/inter";
import "./globals.css";
import { getSettings } from "@/lib/settings";
import { appName, pageTitle, safeColor, themeCss } from "@/lib/profile";
import PwaRegister from "@/components/PwaRegister";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSettings();
  return {
    title: { default: pageTitle(s.profile), template: `%s | ${appName(s.profile)}` },
    description: s.profile.tagline || "Budgets, projects, results and citizen feedback in one place.",
    manifest: "/manifest.webmanifest",
    icons: { icon: "/brand/icon/192", apple: "/brand/icon/180" },
    applicationName: appName(s.profile),
  };
}

export async function generateViewport(): Promise<Viewport> {
  const s = await getSettings();
  return { themeColor: safeColor(s.profile.primaryColor, "#334155"), width: "device-width", initialScale: 1 };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const s = await getSettings();
  const path = (await headers()).get("x-sme-path") ?? "";
  if (!s.setupComplete && !path.startsWith("/setup")) redirect("/setup");
  return (
    <html lang="en">
      <head>
        <style id="theme">{themeCss(s.profile)}</style>
      </head>
      <body>
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
