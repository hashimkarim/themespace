import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ThemeSpace } from "@/components/themespace";
import { shipped } from "@/lib/shipped-codes";
import { getAccountUser } from "@/lib/auth";
import { readCode } from "@/lib/codes";
import { ApiError, database } from "@/lib/store";
import {
  publishedColumns,
  stillPublic,
  themeByCode,
  toPublished,
  type PublishedRow,
} from "@/lib/theme-codes";
export const dynamic = "force-dynamic";
async function findEntry(id: string) {
  const preset = shipped.find((t) => `preset-${t.id}` === id);
  if (preset)
    return {
      id,
      theme: preset,
      version: 1,
      preset: true,
    };
  const db = await database();
  const row = await db
    .prepare(
      `SELECT ${publishedColumns} FROM published_themes p WHERE p.id = ? AND ${stillPublic}`,
    )
    .bind(id)
    .first<PublishedRow>();
  if (row) return (await toPublished([row]))[0];
  if (!readCode(id)) return null;
  try {
    const coded = await themeByCode(id, (await getAccountUser())?.id);
    return coded && { ...coded, id: coded.code, version: 1 };
  } catch (error) {
    // Too many wrong codes.
    if (error instanceof ApiError) return null;
    throw error;
  }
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
