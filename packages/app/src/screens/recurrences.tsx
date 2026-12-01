"use client";

import * as React from "react";
import { ChevronLeftIcon, RepeatIcon } from "lucide-react";
import { Button } from "@packages/ui/components/button";
import { ResourceFeedback } from "../loading";
import { cn } from "@packages/ui/lib/utils";
import { newId } from "@packages/shared/ids";
import type { Recurrence } from "@packages/shared/recurrences";
import { can } from "@packages/shared/roles";
import type { Wallet } from "@packages/shared/wallets";
import { useApi, useResource } from "../api";
import { ConfirmDialog, useShortDate } from "../cards-ui";
import { CategoryBadge, useCategories, useCategoryLabel } from "../categories";
import { useTranslations } from "../i18n";
import { useMoney } from "../money";
import { APP_ROUTES, useAppNavigation } from "../navigation";
import { useWallets } from "../wallets";
import { useWalletAccounts } from "./statement";

import { RecurrenceDialog } from "../recurrence-editor";

const STATEMENT_PATH = APP_ROUTES.find((route) => route.key === "statement")!.path;

export function RecurrencesScreen() {
  const t = useTranslations("app.recurrences");
  const { current } = useWallets();
  const { Link } = useAppNavigation();
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <div className="flex flex-col gap-1">
        <Link href={STATEMENT_PATH} className="flex items-center gap-1 text-[13px] text-primary hover:underline">
          <ChevronLeftIcon className="size-4" aria-hidden />
          {t("back")}
        </Link>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-[12px] text-muted-foreground">{t("horizonNote")}</p>
      </div>
      {current && <WalletRecurrences key={current.id} wallet={current} />}
    </div>
  );
}

function WalletRecurrences({ wallet }: { wallet: Wallet }) {
  const t = useTranslations("app.recurrences");
  const request = useApi();
  const money = useMoney(wallet.currencyCode);
  const shortDate = useShortDate();
  const label = useCategoryLabel();
  const canEdit = can(wallet.role, "editEntries");
  const { names } = useWalletAccounts(wallet.id);
  const { tree } = useCategories(wallet.id);
  const list = useResource<{ recurrences: Recurrence[] }>(`/api/wallets/${wallet.id}/recurrences`);
  const [showEnded, setShowEnded] = React.useState(false);
  const ended = useResource<{ recurrences: Recurrence[] }>(showEnded ? `/api/wallets/${wallet.id}/recurrences?archived=1` : null);
  const [editing, setEditing] = React.useState<Recurrence | null>(null);
  const [ending, setEnding] = React.useState<Recurrence | null>(null);
  const items = list.state.status === "ready" ? list.state.value.recurrences : [];

  const row = (item: Recurrence, open?: () => void) => {
    const category = item.categoryId ? tree?.byId.get(item.categoryId) : undefined;
    const parent = category?.parentId ? tree?.byId.get(category.parentId) : undefined;
    const source = names.get(item.accountId ?? item.creditCardId ?? "") ?? "";
    const content = (
      <>
        <CategoryBadge category={category ?? null} parent={parent ?? null} />
        <div className="min-w-0 flex-1 text-left">
          <div className="truncate text-[13px] font-medium">{item.description}</div>
          <div className="truncate text-[12px] text-muted-foreground">
            {t(`frequencies.${item.frequency}`)} · {category ? label(category) : ""} · {source}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className={cn("text-[13px] font-medium tabular-nums", item.type === "INCOME" && "text-[#248a3d] dark:text-[#30d158]")}>
            {item.type === "INCOME" ? "+" : "−"}
            {money.format(item.amountMinor)}
          </div>
          <div className="text-[11px] text-muted-foreground">{item.nextDate ? t("next", { date: shortDate(item.nextDate) }) : t("ended")}</div>
        </div>
      </>
    );
    return (
      <li key={item.id}>
        {open ? (
          <button type="button" onClick={open} className="flex w-full items-center gap-3 px-4 py-2.5 outline-none hover:bg-foreground/[0.03] focus-visible:bg-foreground/5">
            {content}
          </button>
        ) : (
          <div className="flex items-center gap-3 px-4 py-2.5">{content}</div>
        )}
      </li>
    );
  };

  return (
    <section className="flex flex-col gap-3">
      <ResourceFeedback state={list.state} reload={list.reload} />
      {list.state.status === "ready" && items.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-card/50 px-6 py-10 text-center">
          <RepeatIcon className="size-7 text-primary" aria-hidden />
          <p className="text-[13px] font-medium">{t("empty")}</p>
          <p className="text-[12px] text-muted-foreground">{t("emptyHint")}</p>
        </div>
      )}
      {items.length > 0 && (
        <ul className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border bg-card">
          {items.map((item) => row(item, canEdit ? () => setEditing(item) : undefined))}
        </ul>
      )}
      <Button variant="link" size="sm" className="self-start px-0" onClick={() => setShowEnded((show) => !show)}>
        {showEnded ? t("archived.hide") : t("archived.show")}
      </Button>
      {showEnded && <ResourceFeedback state={ended.state} reload={ended.reload} />}
      {showEnded &&
        ended.state.status === "ready" &&
        (ended.state.value.recurrences.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">{t("archived.empty")}</p>
        ) : (
          <ul className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border bg-card/60 opacity-80">
            {ended.state.value.recurrences.map((item) => row(item))}
          </ul>
        ))}

      <RecurrenceDialog
        wallet={wallet}
        tree={tree}
        recurrence={editing}
        onClose={() => setEditing(null)}
        onEnd={(item) => {
          setEditing(null);
          setEnding(item);
        }}
        onSaved={() => {
          setEditing(null);
          list.reload();
        }}
      />
      <ConfirmDialog
        open={ending !== null}
        title={t("end.title", { name: ending?.description ?? "" })}
        body={t("end.body")}
        confirm={t("end.confirm")}
        cancel={t("form.cancel")}
        onClose={() => setEnding(null)}
        action={() => request("POST", `/api/wallets/${wallet.id}/recurrences/${ending!.id}/archive`, { mutationId: newId(), baseVersion: ending!.version })}
        onDone={() => {
          setEnding(null);
          list.reload();
          if (showEnded) ended.reload();
        }}
      />
    </section>
  );
}
