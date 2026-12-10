"use client";

import Link from "next/link";
import { EyeIcon, LayersIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useEnvironments, useSettings } from "@/hooks/use-data";
import { maskValue } from "@/lib/secrets/secrets";

const NONE = "__none__";

export function EnvironmentSelector() {
  const envs = useEnvironments();
  const { settings, update } = useSettings();
  const active = envs?.find((e) => e.id === settings.activeEnvironmentId) ?? null;

  return (
    <div className="flex items-center gap-1">
      <Select
        value={active?.id ?? NONE}
        onValueChange={(v) => void update({ activeEnvironmentId: v === NONE ? null : v })}
      >
        <SelectTrigger
          className="h-8 w-40 justify-start text-xs sm:w-48 [&>svg:last-child]:ml-auto"
          aria-label="Active environment"
        >
          <LayersIcon className="text-muted-foreground size-3.5" />
          <SelectValue placeholder="No environment" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>No environment</SelectItem>
          {envs?.map((e) => (
            <SelectItem key={e.id} value={e.id}>
              {e.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Dialog>
        <DialogTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="View environment variables"
            disabled={!active}
          >
            <EyeIcon />
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{active?.name ?? "Environment"}</DialogTitle>
            <DialogDescription>
              Variables available as {"{{name}}"} in URLs, params, headers, auth and bodies.
            </DialogDescription>
          </DialogHeader>
          {active && active.variables.filter((v) => v.key).length > 0 ? (
            <table className="w-full text-left font-mono text-xs">
              <tbody>
                {active.variables
                  .filter((v) => v.key)
                  .map((v) => (
                    <tr key={v.id} className={v.enabled ? "border-b" : "border-b opacity-50"}>
                      <th scope="row" className="py-1.5 pr-3 font-semibold">{`{{${v.key}}}`}</th>
                      <td className="text-muted-foreground py-1.5 break-all">
                        {v.secret
                          ? v.value
                            ? maskValue(v.value)
                            : "(empty - secret)"
                          : v.value || "(empty)"}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          ) : (
            <p className="text-muted-foreground text-sm">No variables defined.</p>
          )}
          <Button asChild variant="outline" size="sm" className="justify-self-start">
            <Link href="/environments">Manage environments</Link>
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
