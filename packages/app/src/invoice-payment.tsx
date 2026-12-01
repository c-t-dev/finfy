"use client";

import * as React from "react";
import { Button } from "@packages/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@packages/ui/components/dialog";
import { Input } from "@packages/ui/components/input";
import { Label } from "@packages/ui/components/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@packages/ui/components/select";
import { Spinner } from "@packages/ui/components/spinner";
import type { Account } from "@packages/shared/accounts";
import type { Card, Invoice } from "@packages/shared/cards";
import type { Entry, StatementInvoice } from "@packages/shared/transactions";
import type { InvoicePurchases } from "@packages/shared/cards";
import { ChevronRightIcon, CheckIcon, CreditCardIcon, PencilIcon } from "lucide-react";
import type { Wallet } from "@packages/shared/wallets";
import { newId } from "@packages/shared/ids";
import { can } from "@packages/shared/roles";
import { useApi, useResource } from "./api";
import { useFormatter, useTranslations } from "./i18n";
import { ResourceFeedback } from "./loading";
import { todayIso, useMoney } from "./money";
import { useWalletRequest, WalletErrorMessage } from "./wallet-ui";

export function InvoiceCashRow({ wallet, invoice, onPay, onEdit }: {
  wallet: Wallet; invoice: StatementInvoice; onPay?: () => void;
  onEdit?: (entry: Entry, refreshPurchases: () => void) => void;
}) {
  const [expanded, setExpanded] = React.useState(false);
  const t = useTranslations("app.entries");
  const money = useMoney(wallet.currencyCode);
  const format = useFormatter();
  const month = `${invoice.referenceYear}-${String(invoice.referenceMonth).padStart(2,"0")}`;
  const rows = useResource<InvoicePurchases>(expanded ? `/api/wallets/${wallet.id}/cards/${invoice.creditCardId}/invoices/${month}?part=purchases` : null);
  return <li>
    <div className="flex items-center">
      <button type="button" className="flex min-w-0 flex-1 items-center gap-3 px-4 py-2.5 text-left hover:bg-foreground/5 focus-visible:outline-ring"
        aria-expanded={expanded} aria-controls={`invoice-${invoice.id}`} onClick={()=>setExpanded(value=>!value)}>
        <CreditCardIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{t("views.invoice",{card:invoice.cardName})}</span>
          <span className="block text-[11px] text-muted-foreground">{t("views.invoicePending")}</span></span>
        <span className="text-[13px] font-medium tabular-nums">−{money.format(invoice.totalMinor)}</span>
        <ChevronRightIcon className={`size-3.5 shrink-0 ${expanded ? "rotate-90" : ""}`} aria-hidden />
      </button>
      {onPay && <Button variant="ghost" size="icon-sm" className="mr-2" aria-label={t("payInvoice")} title={t("payInvoice")} onClick={onPay}><CheckIcon /></Button>}
    </div>
    {expanded && <div id={`invoice-${invoice.id}`} className="space-y-2 border-t border-border/60 px-4 py-3">
      <p className="text-[11px] text-muted-foreground">{t("views.invoicePurchasesHint")}</p>
      <ResourceFeedback state={rows.state} reload={rows.reload} />
      {rows.state.status === "ready" && <ul className="space-y-1">{rows.state.value.purchases.map(entry=>{
        const content = <>
        <span className="min-w-0 truncate">{entry.description}{entry.installmentNumber ? ` · ${t("installment",{number:entry.installmentNumber,total:entry.installmentTotal ?? 0})}` : ""}
          <span className="block text-[11px] text-muted-foreground">{format.dateTime(new Date(`${entry.transactionDate}T12:00:00`),{day:"numeric",month:"short",year:"numeric"})}</span></span>
        <span className="shrink-0 tabular-nums">{money.format(entry.amountMinor)}</span>
        </>;
        return <li key={entry.id}>{onEdit && can(wallet.role,"editEntries") ?
          <button type="button" className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-[12px] outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={t("views.editPurchase",{description:entry.description})} onClick={()=>onEdit(entry,rows.reload)}>
            {content}<PencilIcon className="size-3 shrink-0 text-muted-foreground" aria-hidden />
          </button> : <div className="flex justify-between gap-2 px-2 py-2 text-[12px]">{content}</div>}</li>;
      })}</ul>}
    </div>}
  </li>;
}

/** Resolve the saved invoice ID; today's closing rules must not pick a different cycle. */
export function EntryInvoicePaymentDialog({ wallet, card, entry, accounts, onClose, onPaid }: {
  wallet: Wallet; card: Card; entry: Pick<Entry,"invoiceId">; accounts: Account[]; onClose: () => void; onPaid: () => void;
}) {
  const t = useTranslations("app.cards");
  const common = useTranslations("common");
  const format = useFormatter();
  const allowed = can(wallet.role, "editEntries");
  const resource = useResource<{ invoices: Invoice[] }>(allowed ? `/api/wallets/${wallet.id}/cards/${card.id}/invoices` : null);
  if (!allowed) return null;
  const invoice = resource.state.status === "ready" ? resource.state.value.invoices.find(item => item.id === entry.invoiceId && item.creditCardId === card.id) : null;
  if (invoice && invoice.state !== "PAID" && invoice.totalMinor > 0) return <PayInvoiceDialog
    open wallet={wallet} card={card} invoice={invoice} accounts={accounts}
    month={`${invoice.referenceYear}-${String(invoice.referenceMonth).padStart(2, "0")}`}
    monthLabel={format.dateTime(new Date(`${invoice.dueDate}T12:00:00`), { month: "long", year: "numeric" })}
    onClose={onClose} onPaid={onPaid} />;
  return <Dialog open onOpenChange={open => !open && onClose()}><DialogContent closeLabel={common("close")} className="max-w-sm">
    <DialogHeader><DialogTitle>{t("statementPayment.title")}</DialogTitle><DialogDescription>{card.name}</DialogDescription></DialogHeader>
    <ResourceFeedback state={resource.state} reload={resource.reload} />
    {resource.state.status === "ready" && <p role="status" className="text-[13px] text-muted-foreground">{t("statementPayment.unavailable")}</p>}
    <DialogFooter><Button variant="secondary" onClick={onClose}>{common("close")}</Button></DialogFooter>
  </DialogContent></Dialog>;
}

export function PayInvoiceDialog({
  open,
  wallet,
  card,
  month,
  monthLabel,
  invoice,
  accounts,
  onClose,
  onPaid,
}: {
  open: boolean;
  wallet: Wallet;
  card: Card;
  month: string;
  monthLabel: string;
  invoice: Invoice;
  accounts: Account[];
  onClose: () => void;
  onPaid: () => void;
}) {
  const t = useTranslations("app.cards");
  const common = useTranslations("common");
  const request = useApi();
  const money = useMoney(wallet.currencyCode);
  const [accountId, setAccountId] = React.useState(
    accounts.some((account) => account.id === card.paymentAccountId) ? card.paymentAccountId : (accounts[0]?.id ?? ""),
  );
  const [date, setDate] = React.useState(todayIso());
  const { pending, failure, setFailure, run } = useWalletRequest();

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setFailure(null);
          onClose();
        }
      }}
    >
      <DialogContent closeLabel={common("close")} className="max-w-sm">
        <form
          className="flex flex-col gap-4"
          onSubmit={async (event) => {
            event.preventDefault();
            const ok = await run(() =>
              request("POST", `/api/wallets/${wallet.id}/cards/${card.id}/invoices/${month}/pay`, {
                mutationId: newId(),
                paymentId: newId(),
                accountId,
                paymentDate: date,
                amountMinor: invoice.totalMinor,
              }),
            );
            if (ok) onPaid();
          }}
        >
          <DialogHeader>
            <DialogTitle className="first-letter:uppercase">{t("payDialog.title", { month: monthLabel })}</DialogTitle>
            <DialogDescription>
              {card.name} · {t("payDialog.amount")}: <span className="font-medium tabular-nums text-foreground">{money.format(invoice.totalMinor)}</span>
            </DialogDescription>
          </DialogHeader>
          <WalletErrorMessage failure={failure} />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pay-account">{t("payDialog.account")}</Label>
            <Select value={accountId} onValueChange={setAccountId}>
              <SelectTrigger id="pay-account">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {accounts.map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    {account.name} · {money.format(account.balanceMinor)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pay-date">{t("payDialog.date")}</Label>
            <Input id="pay-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>
              {t("form.cancel")}
            </Button>
            <Button type="submit" disabled={pending || !accountId}>
              {pending ? <Spinner label={common("loading")} /> : t("payDialog.confirm", { amount: money.format(invoice.totalMinor) })}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
