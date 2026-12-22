import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { QuestionManager } from "@/components/teacher/question-manager";
import { ensureDatabase } from "@/db/bootstrap";
import { listSets } from "@/lib/server/sets";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Unggah soal",
  description: "Unggah soal dari Word, Excel, atau teks, periksa kuncinya, lalu buat ruang bermain untuk kelasmu.",
};

export default async function TeacherPage() {
  await ensureDatabase();
  return (
    <>
      <SiteHeader current="/guru" />
      <main className="mx-auto max-w-5xl px-5 py-8">
        <QuestionManager initial={await listSets()} />
      </main>
    </>
  );
}
