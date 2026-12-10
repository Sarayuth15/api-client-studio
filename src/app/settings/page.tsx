import type { Metadata } from "next";
import { PageShell } from "@/components/layout/page-shell";
import { SettingsView } from "@/components/settings/settings-view";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <PageShell
      title="Settings"
      description="Preferences, privacy controls and local data management."
      className="max-w-4xl"
    >
      <SettingsView />
    </PageShell>
  );
}
