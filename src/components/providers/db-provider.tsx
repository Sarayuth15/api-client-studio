"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { DatabaseIcon } from "lucide-react";
import { openDatabase, type DbStatus } from "@/lib/db/database";
import { seedIfNeeded } from "@/lib/db/seed";

type ProviderStatus = DbStatus | { state: "loading" };

const DbStatusContext = createContext<ProviderStatus>({ state: "loading" });

export function useDbStatus(): ProviderStatus {
  return useContext(DbStatusContext);
}

/** Opens IndexedDB once, seeds sample data on first launch and reports errors. */
export function DbProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<ProviderStatus>({ state: "loading" });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const result = await openDatabase();
      if (result.state === "ready") {
        try {
          await seedIfNeeded();
        } catch (error) {
          console.error("Failed to add sample data", error);
        }
      }
      if (!cancelled) setStatus(result);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <DbStatusContext.Provider value={status}>
      {status.state === "error" && (
        <div
          role="alert"
          className="border-destructive/30 bg-destructive/10 text-destructive flex items-center gap-2 border-b px-4 py-2 text-sm"
        >
          <DatabaseIcon className="size-4 shrink-0" />
          <span>
            <strong>Local storage unavailable.</strong> {status.message} You can still send
            requests, but nothing will be saved.
          </span>
        </div>
      )}
      {children}
    </DbStatusContext.Provider>
  );
}
