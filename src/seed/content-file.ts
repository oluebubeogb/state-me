/**
 * Optional seed content that ships next to a state config ("seed": "<file>" in the config). It lets a state's
 * seed use real place names, budget totals, projects, stories, reports and imagery without any of it living in
 * application code. Every field is optional; the generic generator fills whatever is missing.
 */
import { readFile } from "fs/promises";
import path from "path";

export interface ImageSet { before: string | null; during: string | null; after: string; caption: [string, string, string] }
export interface SeedProject { code: string; title: string; mda: string; area: string; status: "planned" | "ongoing" | "completed" | "suspended" | "abandoned"; progress: number; sum: number; images: string | null; startDaysAgo: number; durationDays: number; description: string; contractor?: string; stalled?: boolean; lifecycle?: "draft" | "in_review" | "published"; visits?: number }
export interface SeedStory { project: string; kind: string; title: string; dek: string; body: string; quotes?: { text: string; by: string; role?: string }[]; hero: string; gallery?: [string, string][]; byline?: string; featured?: boolean }
export interface SeedNews { title: string; body: string; daysAgo: number; featured?: boolean; cover?: string; mda?: string; source?: string; office?: boolean }
export interface SeedReport { periodType: "annual" | "quarterly" | "monthly"; year: number; quarter: number | null; month: number | null; publishedAt: string; title: string; summary: string; highlights: { label: string; value: string; note?: string }[]; body: string; cover?: string; mda?: string }
export interface SeedIndicator { name: string; unit: string; dir: string; base: number; t25: number; t26: number; a25: number; a26: number | null; dis?: string[]; source?: string }
export interface SeedContent {
  images?: string;
  contractors?: string[];
  budget?: Record<string, { total: number; capital: number; recurrent: number; mdas: Record<string, { personnel: number; overhead: number; capital: number }> }>;
  projects?: SeedProject[];
  imageSets?: Record<string, ImageSet>;
  stories?: SeedStory[];
  news?: SeedNews[];
  reports?: SeedReport[];
  office?: Record<string, unknown> & { headPhoto?: string; headPhotoAsIs?: boolean };
  leaders?: { name: string; title: string; grouping: string; bio?: string; photo?: string; photoAsIs?: boolean }[];
  citizenReports?: { title: string; description: string; project?: string; area?: string; category: string; status: string; language?: string; urgency?: string }[];
  indicators?: Record<string, SeedIndicator[]>;
  heroes?: Partial<Record<"home" | "about" | "stories" | "open_data", { image: string; caption: string }>>;
  pages?: { slug: string; title: string; body: string }[];
  mdaProfiles?: { mda: string; body: string }[];
  /** One extra sentence for the dashboard summary (e.g. budget context). */
  dashboardNote?: string;
  evaluations?: { title: string; kind: string; stage: string; mda: string | null; findings?: string }[];
}

export interface LoadedContent { content: SeedContent; dir: string; imageDir: string }

export async function readSeedContent(configDir: string, rel?: string): Promise<LoadedContent | null> {
  if (!rel) return null;
  const file = path.resolve(configDir, rel);
  const content = JSON.parse(await readFile(file, "utf8")) as SeedContent;
  const dir = path.dirname(file);
  return { content, dir, imageDir: path.resolve(dir, content.images ?? "images") };
}
