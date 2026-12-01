"use client";

import * as React from "react";
import { Button } from "@packages/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@packages/ui/components/dialog";
import { Input } from "@packages/ui/components/input";
import { Label } from "@packages/ui/components/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@packages/ui/components/select";
import { Spinner } from "@packages/ui/components/spinner";
import { ResourceFeedback } from "./loading";
import { newId } from "@packages/shared/ids";
import type { RecurrenceFrequency } from "@packages/shared/finance";
import type { Recurrence } from "@packages/shared/recurrences";
import { DESCRIPTION_MAX } from "@packages/shared/transactions";
import type { Wallet } from "@packages/shared/wallets";
import { useApi, useResource } from "./api";
import { ConfirmDialog } from "./cards-ui";
import { CategoryPicker, type CategoryTree } from "./categories";
import { useTranslations } from "./i18n";
import { useMoney } from "./money";
import { RepeatSelect } from "./recurrences-ui";
import { useWalletRequest, WalletErrorMessage } from "./wallet-ui";

export function RecurrenceDialog({
  wallet,
  tree,
  recurrence,
  onClose,
  onEnd,
  onSaved,
}: {
  wallet: Wallet;
  tree: CategoryTree | null;
  recurrence: Recurrence | null;
  onClose: () => void;
  onEnd: (recurrence: Recurrence) => void;
  onSaved: () => void;
}) {
  const common = useTranslations("common");
  return (
    <Dialog open={recurrence !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={common("close")} className="max-w-md">
        {recurrence && <RecurrenceForm key={recurrence.id} wallet={wallet} tree={tree} recurrence={recurrence} onCancel={onClose} onEnd={onEnd} onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  );
}

/** Load the live series rather than treating an occurrence as the schedule. */
export function EntryRecurrenceDialog({ wallet, tree, recurrenceId, initialAction, onClose, onSaved }: {
  wallet: Wallet;
  tree: CategoryTree | null;
  recurrenceId: string;
  initialAction: "edit" | "end";
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("app.recurrences");
  const common = useTranslations("common");
  const request = useApi();
  const list = useResource<{ recurrences: Recurrence[] }>(`/api/wallets/${wallet.id}/recurrences`);
  const [action, setAction] = React.useState(initialAction);
  const recurrence = list.state.status === "ready" ? list.state.value.recurrences.find(item => item.id === recurrenceId) : undefined;
  if (recurrence && action === "end") return <ConfirmDialog
    open title={t("end.title", { name: recurrence.description })} body={t("end.body")}
    confirm={t("end.confirm")} cancel={t("form.cancel")} onClose={onClose}
    action={() => request("POST", `/api/wallets/${wallet.id}/recurrences/${recurrence.id}/archive`, { mutationId: newId(), baseVersion: recurrence.version })}
    onDone={onSaved}
  />;
  return <Dialog open onOpenChange={open => !open && onClose()}>
    <DialogContent closeLabel={common("close")} className="max-w-md">
      {recurrence ? <RecurrenceForm wallet={wallet} tree={tree} recurrence={recurrence} onCancel={onClose}
        onEnd={() => setAction("end")} onSaved={onSaved} /> : <>
        <DialogHeader><DialogTitle>{t("form.editTitle")}</DialogTitle><DialogDescription>{t("form.editHint")}</DialogDescription></DialogHeader>
        <ResourceFeedback state={list.state} reload={list.reload} />
        {list.state.status === "ready" && <p className="text-[13px] text-muted-foreground">{t("ended")}</p>}
        <DialogFooter><Button type="button" variant="secondary" onClick={onClose}>{common("close")}</Button></DialogFooter>
      </>}
    </DialogContent>
  </Dialog>;
}

function RecurrenceForm({
  wallet,
  tree,
  recurrence,
  onCancel,
  onEnd,
  onSaved,
}: {
  wallet: Wallet;
  tree: CategoryTree | null;
  recurrence: Recurrence;
  onCancel: () => void;
  onEnd: (recurrence: Recurrence) => void;
  onSaved: () => void;
}) {
  const t = useTranslations("app.recurrences");
  const entries = useTranslations("app.entries");
  const common = useTranslations("common");
  const request = useApi();
  const money = useMoney(wallet.currencyCode);
  const [description, setDescription] = React.useState(recurrence.description);
  const [amount, setAmount] = React.useState(money.toInput(recurrence.amountMinor));
  const [categoryId, setCategoryId] = React.useState<string | null>(recurrence.categoryId);
  const [frequency, setFrequency] = React.useState<RecurrenceFrequency>(recurrence.frequency);
  const [endDate, setEndDate] = React.useState(recurrence.endDate ?? "");
  const [endMode, setEndMode] = React.useState<"never" | "date">(recurrence.endDate ? "date" : "never");
  const scheduleEnd = endMode === "never" ? null : endDate;
  const invalidEnd = endMode === "date" && (!endDate || endDate < recurrence.startDate);
  const [invalid, setInvalid] = React.useState(false);
  const { pending, failure, run } = useWalletRequest();

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (invalidEnd) return;
        const amountMinor = money.parse(amount);
        if (amountMinor === null || amountMinor <= 0) return setInvalid(true);
        setInvalid(false);
        const patch = Object.fromEntries(
          Object.entries({
            description: description.trim() !== recurrence.description ? description.trim() : undefined,
            amountMinor: amountMinor !== recurrence.amountMinor ? amountMinor : undefined,
            categoryId: categoryId && categoryId !== recurrence.categoryId ? categoryId : undefined,
            frequency: frequency !== recurrence.frequency ? frequency : undefined,
            endDate: scheduleEnd !== recurrence.endDate ? scheduleEnd : undefined,
          }).filter(([, value]) => value !== undefined),
        );
        if (!Object.keys(patch).length) return onCancel();
        const ok = await run(() =>
          request("PATCH", `/api/wallets/${wallet.id}/recurrences/${recurrence.id}`, { mutationId: newId(), baseVersion: recurrence.version, ...patch }),
        );
        if (ok) onSaved();
      }}
    >
      <DialogHeader>
        <DialogTitle>{t("form.editTitle")}</DialogTitle>
        <DialogDescription>{t("form.editHint")}</DialogDescription>
      </DialogHeader>
      <WalletErrorMessage failure={failure} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="recurrence-description">{t("form.description")}</Label>
        <Input id="recurrence-description" value={description} onChange={(event) => setDescription(event.target.value)} required maxLength={DESCRIPTION_MAX} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="recurrence-amount">
            {t("form.amount")} ({wallet.currencyCode})
          </Label>
          <Input id="recurrence-amount" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} aria-invalid={invalid || undefined} className="tabular-nums" />
        </div>
        <RepeatSelect id="recurrence-frequency" value={frequency} onValueChange={(value) => setFrequency(value as RecurrenceFrequency)} label={t("form.frequency")} withNever={false} />
      </div>
      {invalid && <p className="-mt-2 text-[11px] text-destructive">{entries("form.amountInvalid", { example: money.toInput(1990) })}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="recurrence-category">{t("form.category")}</Label>
          <CategoryPicker id="recurrence-category" tree={tree} kind={recurrence.type} value={categoryId} onValueChange={setCategoryId} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="recurrence-end-mode">{t("schedule.endMode")}</Label>
          <Select value={endMode} onValueChange={(value) => setEndMode(value as typeof endMode)}>
            <SelectTrigger id="recurrence-end-mode"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="never">{t("schedule.noEnd")}</SelectItem>
              <SelectItem value="date">{t("schedule.byDate")}</SelectItem>
            </SelectContent>
          </Select>
          {endMode === "date" && <>
            <Label htmlFor="recurrence-end">{t("schedule.lastDueDate")}</Label>
            <Input id="recurrence-end" type="date" value={endDate} min={recurrence.startDate} onChange={(event) => setEndDate(event.target.value)} required aria-invalid={invalidEnd || undefined} />
          </>}
        </div>
      </div>
      <DialogFooter className="sm:justify-between">
        <Button type="button" variant="ghost" className="text-destructive" onClick={() => onEnd(recurrence)}>
          {t("end.action")}
        </Button>
        <div className="flex gap-2 max-sm:flex-col-reverse">
          <Button type="button" variant="secondary" onClick={onCancel}>
            {t("form.cancel")}
          </Button>
          <Button type="submit" disabled={pending || !description.trim() || invalidEnd}>
            {pending ? <Spinner label={common("loading")} /> : t("form.save")}
          </Button>
        </div>
      </DialogFooter>
    </form>
  );
}
