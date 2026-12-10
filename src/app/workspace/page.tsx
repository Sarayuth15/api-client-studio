import type { Metadata } from "next";
import { Workspace } from "@/components/workspace/workspace";

export const metadata: Metadata = { title: "Workspace" };

export default function WorkspacePage() {
  return (
    <main className="flex flex-1 flex-col">
      <h1 className="sr-only">API workspace</h1>
      <Workspace />
    </main>
  );
}
