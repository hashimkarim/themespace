import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ThemeSpace } from "@/components/themespace";
import { presets } from "@/lib/theme";
import { database } from "@/lib/store";
import {
  codeOf,
  publishedColumns,
  themeByCode,
  toPublished,
  type PublishedRow,
} from "@/lib/theme-codes";
export const dynamic = "force-dynamic";
async function findEntry(id: string) {
  const preset = presets.find((t) => `preset-${t.id}` === id);
  if (preset)
    return {
      id,
      theme: preset,
      version: 1,
      preset: true,
      code: await codeOf(preset, ""),
    };
  const db = await database();
  const row = await db
    .prepare(`SELECT ${publishedColumns} FROM published_themes WHERE id = ?`)
    .bind(id)
    .first<PublishedRow>();
  if (row) return (await toPublished([row]))[0];
  const coded = await themeByCode(id);
  return coded && { ...coded, id: coded.code, version: 1, shared: true };
}
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const entry = await findEntry((await params).id);
  if (!entry) return { title: "Theme not found — ThemeSpace" };
  const title = `${entry.theme.name} — ThemeSpace`,
    description = entry.theme.description;
  return {
    title,
    description,
    openGraph: { title, description, images: [] },
    twitter: { title, description, card: "summary", images: [] },
  };
}
export default async function ThemePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const entry = await findEntry((await params).id);
  if (!entry) notFound();
  return <ThemeSpace initialView="theme" initialEntry={entry} />;
}
