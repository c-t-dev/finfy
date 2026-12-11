import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";
import { act, createElement as h } from "react";
import { NextIntlClientProvider } from "next-intl";
import messages from "@packages/shared/i18n/messages/en";
import type { ApiRequest } from "../../../packages/app/src/api";
import type { Wallet } from "@packages/shared/wallets";

test("statement pays the saved invoice through the shared confirmation", async t => {
  const window = new Window({ url: "http://localhost/" });
  Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement,
    HTMLFormElement: window.HTMLFormElement, HTMLInputElement: window.HTMLInputElement, HTMLButtonElement: window.HTMLButtonElement,
    Event: window.Event, CustomEvent: window.CustomEvent, DocumentFragment: window.DocumentFragment, ResizeObserver: window.ResizeObserver,
    Element: window.Element, Node: window.Node, NodeFilter: window.NodeFilter, NodeList: window.NodeList, SVGElement: window.SVGElement,
    requestAnimationFrame: window.requestAnimationFrame.bind(window), cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    MutationObserver: window.MutationObserver, getComputedStyle: window.getComputedStyle.bind(window), IS_REACT_ACT_ENVIRONMENT: true });
  Object.defineProperty(window.Element.prototype, "animate", { value: undefined, configurable: true });
  const { createRoot } = await import("react-dom/client");
  const { ApiProvider } = await import("../../../packages/app/src/api");
  const { WalletProvider } = await import("../../../packages/app/src/wallets");
  const { AppNavigationProvider } = await import("../../../packages/app/src/navigation");
  const { StatementScreen } = await import("../../../packages/app/src/screens/statement");
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
  const today = new Date().toISOString().slice(0,10);
  const wallet = { id: id(1), name: "Synthetic wallet", currencyCode: "EUR", currencyLocked: true, role: "OWNER", version: 1 } as Wallet;
  const card = { id: id(2), name: "Synthetic card", paymentAccountId: id(3), closingDay: 15, dueDay: 20 };
  // Saved cycle deliberately differs from today's rules; the entry is only part of its total.
  const invoice = { id: id(4), creditCardId: card.id, referenceYear: 2026, referenceMonth: 10, dueDate: "2026-11-20", state: "OVERDUE", totalMinor: 13000 };
  const entry = { id: id(5), type: "CREDIT_CARD_PURCHASE", status: "PENDING", creditCardId: card.id, invoiceId: invoice.id,
    description: "Synthetic purchase", amountMinor: 1000, transactionDate: today, statementDate: today,
    accountId: null, categoryId: id(7), recurrenceId: null, notes: null, tagIds: [], version: 1 };
  const button = (label: string) => {
    const node = Array.from(document.querySelectorAll("button")).find(node => node.getAttribute("aria-label") === label || node.textContent?.trim() === label);
    assert.ok(node, `Missing button: ${label}`); return node;
  };
  async function mount(options: { role?: Wallet["role"]; stalePaid?: boolean; missing?: boolean; failLoad?: boolean; rejectPay?: boolean } = {}) {
    const calls: { method: string; url: string; body: any }[] = [];
    let paid = false, failLoad = options.failLoad, rejectPay = options.rejectPay;
    let purchaseDescription = entry.description;
    const request = (async (method, url, body) => {
      calls.push({ method, url, body });
      if (url.includes("/purchases/")) {
        if (method === "PATCH") purchaseDescription=(body as {description?:string}).description ?? purchaseDescription;
        return {ok:true,value:{purchases:[{...entry,description:purchaseDescription}]}};
      }
      if (url.endsWith("/pay")) {
        if (rejectPay) return { ok: false, error: "versionConflict" };
        paid = true; return { ok: true, value: {} };
      }
      if (url.includes("part=purchases")) return {ok:true,value:{purchases:[{...entry,description:purchaseDescription},{...entry,id:id(6),description:"Second purchase",amountMinor:12000}]}};
      if (url.endsWith("/invoices")) {
        if (failLoad) return { ok: false, error: "unavailable" };
        return { ok: true, value: { invoices: options.missing ? [] : [{ ...invoice, id: id(9), referenceMonth: 11 }, { ...invoice, state: options.stalePaid ? "PAID" : invoice.state }] } };
      }
      if (url.includes("/transactions/entries")) return { ok: true, value: url.includes("view=CASH_FLOW")
        ? { entries: paid ? [{...entry,type:"CREDIT_CARD_PAYMENT",status:"PAID",accountId:id(3),creditCardId:null,amountMinor:13000}] : [], invoices: paid ? [] : [{...invoice,cardName:card.name,paymentAccountId:id(3)}] }
        : { entries: [{ ...entry, status: paid ? "PAID" : "PENDING" }] } };
      if (url.includes("/transactions/summary")) return { ok: true, value: { summary: { incomeMinor: 0, expenseMinor: 1000, pendingIncomeMinor: 0, pendingExpenseMinor: 0, accumulatedBalanceMinor: 0, accumulatedPendingMinor: 0 } } };
      if (url.includes("/accounts")) return { ok: true, value: { accounts: url.includes("archived") ? [] : [{ id: id(3), name: "Synthetic account", balanceMinor: 20000, isDefault: true }] } };
      if (url.includes("/cards")) return { ok: true, value: { cards: url.includes("archived") ? [] : [card] } };
      if (url.includes("/categories")) return { ok: true, value: { categories: [] } };
      if (url.includes("/tags")) return { ok: true, value: { tags: [] } };
      return { ok: true, value: { created: 0 } };
    }) as ApiRequest;
    const container = document.createElement("div"); document.body.append(container); const root = createRoot(container);
    const unused = async () => ({ ok: false as const, error: "unavailable" as const });
    await act(async () => root.render(h(NextIntlClientProvider, { locale: "en", timeZone: "UTC", messages, children:
      h(ApiProvider, { request, children: h(WalletProvider, { client: { create: unused, update: unused, archive: unused, clone: unused },
        initialWallets: [{ ...wallet, role: options.role ?? "OWNER" }], initialCurrentId: wallet.id, onCurrentChange: () => {}, children:
        h(AppNavigationProvider, { pathname: "/app/statement", Link: ({children,href}:any) => h("a",{href},children), children: h(StatementScreen) }) }) }) })));
    assert.ok(!document.querySelector(`[aria-label="${messages.app.entries.payInvoice}"]`));
    await act(async()=>button(messages.app.entries.views.cash).click());
    return { calls, recover: () => { failLoad = false; rejectPay = false; }, close: async () => { await act(async () => root.unmount()); container.remove(); } };
  }
  await t.test("opening and cancelling make no payment; confirming pays the full saved cycle and refreshes the list", async () => {
    const screen = await mount();
    try {
      await act(async () => button(messages.app.entries.payInvoice).click());
      assert.equal(screen.calls.filter(call => call.url.endsWith("/pay")).length,0);
      assert.ok(document.querySelector("#pay-date"));
      assert.ok(document.body.textContent?.includes(card.name));
      await act(async () => button(messages.app.cards.form.cancel).click());
      assert.equal(screen.calls.filter(call => call.url.endsWith("/pay")).length,0);
      await act(async () => button(messages.app.entries.payInvoice).click());
      await act(async () => document.querySelector("[role=dialog] form")!.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})));
      const payments = screen.calls.filter(call => call.url.endsWith("/pay"));
      assert.equal(payments.length,1);
      assert.equal(payments[0].url,`/api/wallets/${wallet.id}/cards/${card.id}/invoices/2026-10/pay`);
      assert.equal(payments[0].body.amountMinor,13000);
      assert.equal(payments[0].body.accountId,id(3));
      assert.equal(payments[0].body.paymentDate,today);
      assert.ok(!document.querySelector(`[aria-label="${messages.app.entries.payInvoice}"]`));
      assert.ok(screen.calls.filter(call => call.url.includes("/transactions/summary")).length > 1);
    } finally { await screen.close(); }
  });
  for (const options of [{ stalePaid: true }, { missing: true }]) await t.test(`stale or unavailable invoice cannot be paid: ${JSON.stringify(options)}`, async () => {
    const screen = await mount(options);
    try {
      await act(async () => button(messages.app.entries.payInvoice).click());
      assert.ok(document.body.textContent?.includes(messages.app.cards.statementPayment.unavailable));
      assert.ok(!document.querySelector("#pay-date"));
      assert.equal(screen.calls.filter(call => call.url.endsWith("/pay")).length,0);
    } finally { await screen.close(); }
  });
  await t.test("invoice loading failure offers retry without writing", async () => {
    const screen = await mount({ failLoad: true });
    try {
      await act(async () => button(messages.app.entries.payInvoice).click());
      assert.ok(document.querySelector("[role=alert]")); screen.recover();
      await act(async () => button(messages.common.retry).click());
      assert.ok(document.querySelector("#pay-date"));
      assert.equal(screen.calls.filter(call => call.url.endsWith("/pay")).length,0);
    } finally { await screen.close(); }
  });
  await t.test("read-only members have no payment action", async () => {
    const screen = await mount({ role: "VIEWER" });
    try { assert.ok(!document.querySelector(`[aria-label="${messages.app.entries.payInvoice}"]`)); }
    finally { await screen.close(); }
  });
  await t.test("payment failure stays visible and does not refresh the statement as paid", async () => {
    const screen = await mount({ rejectPay: true });
    try {
      await act(async () => button(messages.app.entries.payInvoice).click());
      const before = screen.calls.filter(call => call.url.includes("/transactions/entries")).length;
      await act(async () => document.querySelector("[role=dialog] form")!.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})));
      assert.ok(document.querySelector("[role=alert]"));
      assert.ok(document.querySelector("#pay-date"));
      assert.equal(screen.calls.filter(call => call.url.includes("/transactions/entries")).length,before);
      assert.ok(document.querySelector(`[aria-label="${messages.app.entries.payInvoice}"]`));
    } finally { await screen.close(); }
  });
  await t.test("one cash invoice expands into purchases without a second payment action or write", async () => {
    const screen = await mount();
    try {
      assert.equal(document.querySelectorAll(`[aria-label="${messages.app.entries.payInvoice}"]`).length,1);
      await act(async()=>(document.querySelector('[aria-controls^="invoice-"]') as HTMLButtonElement).click());
      assert.ok(document.body.textContent?.includes(entry.description));
      assert.ok(document.body.textContent?.includes("Second purchase"));
      assert.equal(document.querySelectorAll(`[aria-label="${messages.app.entries.payInvoice}"]`).length,1);
      assert.equal(screen.calls.filter(call=>call.url.endsWith("/pay")).length,0);
    } finally {await screen.close();}
  });
  await t.test("expanded purchases open the shared purchase editor and cancel without writing", async()=>{
    const screen=await mount();
    try {
      await act(async()=>(document.querySelector('[aria-controls^="invoice-"]') as HTMLButtonElement).click());
      await act(async()=>button(messages.app.entries.views.editPurchase.replace('{description}',entry.description)).click());
      assert.equal((document.querySelector('#purchase-description') as HTMLInputElement).value,entry.description);
      assert.ok(screen.calls.some(call=>call.url.endsWith(`/cards/${card.id}/purchases/${entry.id}`)));
      assert.ok(screen.calls.every(call=>call.method==='GET' || call.url.includes('/recurrences/refresh')));
      await act(async()=>button(messages.app.entries.form.cancel).click());
      assert.ok(!document.querySelector('#purchase-description'));
      assert.ok(document.body.textContent?.includes(entry.description));
    } finally {await screen.close();}
  });
  await t.test("saving an expanded purchase refreshes its invoice composition and statement totals", async()=>{
    const screen=await mount();
    try {
      await act(async()=>(document.querySelector('[aria-controls^="invoice-"]') as HTMLButtonElement).click());
      await act(async()=>button(messages.app.entries.views.editPurchase.replace('{description}',entry.description)).click());
      const field=document.querySelector('#purchase-description') as HTMLInputElement;
      await act(async()=>{
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value')!.set!.call(field,'Renamed purchase');
        field.dispatchEvent(new Event('input',{bubbles:true}));
      });
      await act(async()=>document.querySelector('[role=dialog] form')!.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
      const edit=screen.calls.find(call=>call.method==='PATCH' && call.url.endsWith(`/purchases/${entry.id}`));
      assert.ok(edit);
      assert.equal(edit.body.description,'Renamed purchase');
      assert.deepEqual(edit.body.baseVersions,[{id:entry.id,version:entry.version}]);
      assert.ok(screen.calls.filter(call=>call.url.includes('/transactions/summary')).length>1);
      const expand=document.querySelector('[aria-controls^="invoice-"]') as HTMLButtonElement;
      if(expand.getAttribute('aria-expanded')!=='true') await act(async()=>expand.click());
      assert.ok(document.body.textContent?.includes('Renamed purchase'));
    } finally {await screen.close();}
  });
  await t.test("read-only members can expand purchases but cannot edit them", async()=>{
    const screen=await mount({role:'VIEWER'});
    try {
      await act(async()=>(document.querySelector('[aria-controls^="invoice-"]') as HTMLButtonElement).click());
      assert.ok(document.body.textContent?.includes(entry.description));
      assert.ok(!document.querySelector('[aria-label^="Edit purchase:"]'));
    } finally {await screen.close();}
  });
  await window.happyDOM.abort();
});
