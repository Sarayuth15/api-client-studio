import type { Metadata } from "next";
import { HistoryList } from "@/components/history/history-list";
import { PageShell } from "@/components/layout/page-shell";

export const metadata: Metadata = { title: "History" };

export default function HistoryPage() {
  return (
    <PageShell
      title="Request history"
      description="Requests you sent from this browser. Credentials and response bodies are never stored; request bodies only if enabled in Settings."
    >
      <HistoryList />
    </PageShell>
  );
}
