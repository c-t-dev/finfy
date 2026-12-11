"use client";

import * as React from "react";
import { CopyIcon } from "lucide-react";
import { Button } from "@packages/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@packages/ui/components/dialog";
import { Input } from "@packages/ui/components/input";
import { Label } from "@packages/ui/components/label";
import { Spinner } from "@packages/ui/components/spinner";
import { WALLET_NAME_MAX, type Wallet } from "@packages/shared/wallets";
import { can } from "@packages/shared/roles";
import { useTranslations } from "./i18n";
import { useWallets } from "./wallets";
import { useWalletRequest, WalletErrorMessage } from "./wallet-ui";

export function CloneWalletButton({ wallet }: { wallet: Wallet }) {
  const t = useTranslations("app.wallet.clone");
  const common = useTranslations("common");
  const { clone } = useWallets();
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const { pending, failure, setFailure, run } = useWalletRequest();
  if (!can(wallet.role, "cloneWallet")) return null;
  return <>
    <Button type="button" variant="secondary" onClick={() => {
      setName(t("defaultName", { name: wallet.name }).slice(0, WALLET_NAME_MAX));
      setFailure(null);
      setOpen(true);
    }}><CopyIcon aria-hidden />{t("open")}</Button>
    <Dialog open={open} onOpenChange={next => { if (!pending) setOpen(next); }}>
      <DialogContent closeLabel={common("close")} className="max-w-md">
        <form className="flex flex-col gap-4" onSubmit={async event => {
          event.preventDefault();
          if (pending || !name.trim()) return;
          if (await run(() => clone(name.trim()))) setOpen(false);
        }}>
          <DialogHeader><DialogTitle>{t("title")}</DialogTitle><DialogDescription>{t("body")}</DialogDescription></DialogHeader>
          <WalletErrorMessage failure={failure} />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="clone-wallet-name">{t("name")}</Label>
            <Input id="clone-wallet-name" value={name} onChange={event => setName(event.target.value)} maxLength={WALLET_NAME_MAX} required autoFocus disabled={pending} />
          </div>
          <p className="text-[12px] text-muted-foreground">{t("privacy")}</p>
          {pending && <p role="status" className="text-[12px] text-muted-foreground">{t("pending")}</p>}
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)} disabled={pending}>{t("cancel")}</Button>
            <Button type="submit" disabled={pending || !name.trim()}>{pending ? <Spinner label={common("loading")} /> : t("submit")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}

