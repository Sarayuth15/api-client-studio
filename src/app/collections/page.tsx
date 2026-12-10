import type { Metadata } from "next";
import { CollectionsPageClient } from "@/components/collections/collections-page-client";
import { PageShell } from "@/components/layout/page-shell";

export const metadata: Metadata = { title: "Collections" };

export default function CollectionsPage() {
  return (
    <PageShell
      title="Collections"
      description="Create, organize, import and export saved API requests. Collections are stored in this browser (IndexedDB)."
    >
      <CollectionsPageClient />
    </PageShell>
  );
}
