import type { Metadata } from "next";
import { EnvironmentsManager } from "@/components/environments/environments-manager";
import { PageShell } from "@/components/layout/page-shell";

export const metadata: Metadata = { title: "Environments" };

export default function EnvironmentsPage() {
  return (
    <PageShell
      title="Environments"
      description="Define variables like {{baseUrl}} and {{token}} for Local, Development, Staging and Production."
    >
      <EnvironmentsManager />
    </PageShell>
  );
}
