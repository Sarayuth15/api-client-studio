"use client";

import { InfoIcon } from "lucide-react";
import { CollectionTree } from "@/components/collections/collection-tree";
import { ExportDialog, ImportDialog } from "@/components/collections/import-export-dialogs";
import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { SAMPLE_DISCLAIMER } from "@/data/samples";
import { useCollectionsTree } from "@/hooks/use-data";

export function CollectionsPageClient() {
  const tree = useCollectionsTree();
  return (
    <div className="grid gap-4">
      <Card className="p-4">
        <CollectionTree
          tree={tree}
          toolbar={
            <div className="flex gap-1">
              <ImportDialog />
              <ExportDialog />
            </div>
          }
        />
      </Card>
      <Alert variant="info">
        <InfoIcon />
        <div className="text-xs">
          {SAMPLE_DISCLAIMER} Click a request to open it in the workspace. Use the{" "}
          <strong>⋯</strong> menu on any item to rename, duplicate, move, reorder, export or delete
          it.
        </div>
      </Alert>
    </div>
  );
}
