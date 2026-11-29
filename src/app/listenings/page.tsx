import type { Metadata } from "next";
import { getChants } from "@/lib/chants";
import { ChantPlayer } from "./player";

export const metadata: Metadata = {
  title: "Listenings · Gamer",
  description: "Gospels and chants I keep on repeat.",
};

// Re-list the bucket at most once an hour.
export const revalidate = 3600;

export default async function Listenings() {
  const chants = await getChants();

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <h1 className="mb-2 text-3xl font-normal">Listenings</h1>
      <p className="mb-8 text-neutral-600">
        Gospels and chants I keep on repeat. Press play and let it run.
      </p>
      <ChantPlayer chants={chants} />
    </main>
  );
}
