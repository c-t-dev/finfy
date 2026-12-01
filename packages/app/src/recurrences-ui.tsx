"use client";

import * as React from "react";
import { Label } from "@packages/ui/components/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@packages/ui/components/select";
import { RECURRENCE_FREQUENCIES, type RecurrenceFrequency } from "@packages/shared/finance";
import { newId } from "@packages/shared/ids";
import { addMonths } from "@packages/shared/transactions";
import { addDays, RECURRENCE_HORIZON_DAYS } from "@packages/shared/recurrences";
import { useApi } from "./api";
import { useTranslations } from "./i18n";

export const NEVER = "NEVER";
export type RepeatChoice = RecurrenceFrequency | typeof NEVER;

/** "Doesn't repeat" plus every frequency. */
export function RepeatSelect({
  id,
  value,
  onValueChange,
  label,
  withNever = true,
}: {
  id: string;
  value: RepeatChoice;
  onValueChange: (value: RepeatChoice) => void;
  label?: string;
  withNever?: boolean;
}) {
  const t = useTranslations("app.recurrences");
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label ?? t("repeat")}</Label>
      <Select value={value} onValueChange={(next) => onValueChange(next as RepeatChoice)}>
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {withNever && <SelectItem value={NEVER}>{t("never")}</SelectItem>}
          {RECURRENCE_FREQUENCIES.map((frequency) => (
            <SelectItem key={frequency} value={frequency}>
              {t(`frequencies.${frequency}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/**
 * Tops up the wallet's recurring entries once when a screen opens, and calls
 * `onCreated` when that added any (so the screen reloads its list).
 */
export function useRecurrenceRefresh(walletId: string, onCreated: () => void, range?: { from: string; to: string }) {
  const request = useApi();
  const created = React.useRef(onCreated);
  created.current = onCreated;
  const firstMonth = range?.from.slice(0, 7);
  const lastMonth = range?.to.slice(0, 7);
  const key = `${walletId}:${firstMonth ?? ""}:${lastMonth ?? ""}`;
  const [state, setState] = React.useState<{key: string; status: "loading" | "ready" | "error"}>({key, status: "loading"});
  const [retry, setRetry] = React.useState(0);
  React.useEffect(() => {
    let active = true;
    setState({key, status: "loading"});
    void (async () => {
      try {
        const refresh = async (month?: string) => {
          const response = await request<{ created: number }>("POST", `/api/wallets/${walletId}/recurrences/refresh`, { mutationId: newId(), ...(month ? {month} : {}) });
          if (!response.ok) throw new Error("Recurrence refresh failed");
          if (active && response.value.created > 0) created.current();
        };
        if (firstMonth && lastMonth) {
          await refresh();
          // Fill intervening months too, so the accumulated balance is complete
          // even when a custom period jumps straight to a distant month.
          const horizonMonth = addDays(new Date().toISOString().slice(0, 10), RECURRENCE_HORIZON_DAYS).slice(0, 7);
          for (let month = horizonMonth; active && month.length === 7 && month <= lastMonth; month = addMonths(month, 1)) await refresh(month);
        } else await refresh();
        if (active) setState({key, status: "ready"});
      } catch { if (active) setState({key, status: "error"}); }
    })();
    return () => {
      active = false;
    };
  }, [request, walletId, firstMonth, lastMonth, key, retry]);
  return {status: state.key === key ? state.status : "loading" as const, reload: () => setRetry(value => value + 1)};
}
