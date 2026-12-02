import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";
import { act, createElement as h } from "react";
import { NextIntlClientProvider } from "next-intl";
import messages from "@packages/shared/i18n/messages/en";
import type { ApiRequest } from "../../../packages/app/src/api";
import type { Entry } from "@packages/shared/transactions";
import type { Wallet } from "@packages/shared/wallets";

test("card occurrences open their live recurrence rather than edit only the purchase", async (t) => {
  const window = new Window({url: "http://localhost/"});
  Object.assign(globalThis, {window, document: window.document, HTMLElement: window.HTMLElement,
    HTMLFormElement: window.HTMLFormElement, HTMLInputElement: window.HTMLInputElement,
    HTMLButtonElement: window.HTMLButtonElement, HTMLSelectElement: window.HTMLSelectElement,
    Event: window.Event, CustomEvent: window.CustomEvent, DocumentFragment: window.DocumentFragment,
    ResizeObserver: window.ResizeObserver, Element: window.Element, Node: window.Node,
    NodeFilter: window.NodeFilter, NodeList: window.NodeList, SVGElement: window.SVGElement,
    requestAnimationFrame: window.requestAnimationFrame.bind(window), cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    MutationObserver: window.MutationObserver, getComputedStyle: window.getComputedStyle.bind(window), IS_REACT_ACT_ENVIRONMENT: true});
  const {createRoot} = await import("react-dom/client");
  const {ApiProvider} = await import("../../../packages/app/src/api");
  const {PurchaseDialog} = await import("../../../packages/app/src/cards-ui");
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
  const entry = {id:id(4), type:"CREDIT_CARD_PURCHASE", status:"PENDING", description:"Synthetic card occurrence",
    amountMinor:120000, transactionDate:"2027-08-11", accountId:null, creditCardId:id(2), invoiceId:id(5),
    categoryId:id(6), recurrenceId:id(3), tagIds:[], notes:null, version:2,
    linkedTransactionId:null, counterpartAccountId:null, installmentNumber:null, installmentTotal:null} satisfies Entry;
  const series = {id:id(3), description:"Synthetic live card series", type:"CREDIT_CARD_PURCHASE", amountMinor:125000,
    accountId:null, creditCardId:id(2), categoryId:id(6), frequency:"MONTHLY", startDate:"2026-11-11", endDate:null, version:7};
  const button = (text: string) => {
    const node = Array.from(document.querySelectorAll("button")).find(node=>node.textContent?.trim()===text);
    assert.ok(node, `Missing button: ${text}`); return node;
  };
  async function mount(options:{linked?:boolean;role?:Wallet["role"]}={}) {
    const calls: {method:string;url:string;body:any}[] = [];
    let saved=0;
    const request = (async(method,url,body) => {
      calls.push({method,url,body});
      return {ok:true,value: url.endsWith("/recurrences") ? {recurrences:[{...series,id:id(9)},series]} : {purchases:[entry]}};
    }) as ApiRequest;
    const host=document.createElement("div"); document.body.append(host); const root=createRoot(host);
    const selected={...entry,recurrenceId:options.linked===false?null:entry.recurrenceId};
    const api=(async(method,url,body)=> url.includes("/purchases/") ? (calls.push({method,url,body}),{ok:true,value:{purchases:[selected]}}) : request(method,url,body)) as ApiRequest;
    await act(async()=>root.render(h(NextIntlClientProvider,{locale:"en",timeZone:"UTC",messages,children:
      h(ApiProvider,{request:api,children:h(PurchaseDialog,{wallet:{id:id(1),currencyCode:"EUR",role:options.role??"OWNER"} as Wallet,
        card:{id:id(2),name:"Synthetic card"},tree:null,tags:{tags:[],add:()=>{}},editing:{mode:"edit",entry:selected},
        onClose:()=>{},onSaved:()=>{saved++;}})})})));
    return {calls,saved:()=>saved,close:async()=>{await act(async()=>root.unmount());host.remove();}};
  }
  await t.test("opens the matching series and returns without writing",async()=>{
    const screen=await mount();try {
      await act(async()=>button(messages.app.recurrences.editSeries).click());
      assert.equal((document.querySelector("#recurrence-description") as HTMLInputElement).value,series.description);
      assert.equal((document.querySelector("#recurrence-amount") as HTMLInputElement).value,"1250.00");
      await act(async()=>button(messages.app.recurrences.form.cancel).click());
      assert.ok(document.querySelector("#purchase-description"));
      assert.ok(screen.calls.every(c=>c.method==="GET"));
    } finally {await screen.close();}
  });
  await t.test("saving targets the recurrence with its current version",async()=>{
    const screen=await mount();try {
      await act(async()=>button(messages.app.recurrences.editSeries).click());
      await act(async()=>{const input=document.querySelector("#recurrence-description") as HTMLInputElement;
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,"value")!.set!.call(input,"Updated synthetic series");
        input.dispatchEvent(new Event("input",{bubbles:true}));});
      await act(async()=>document.querySelector("form")!.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})));
      const writes=screen.calls.filter(c=>c.method!=="GET");assert.equal(writes.length,1);
      assert.equal(writes[0].method,"PATCH");assert.ok(writes[0].url.endsWith("/recurrences/"+series.id));
      assert.equal(writes[0].body.baseVersion,7);assert.equal(screen.saved(),1);
    }finally{await screen.close();}
  });
  await t.test("ending requires confirmation and archives only the selected series",async()=>{
    const screen=await mount();try {
      await act(async()=>button(messages.app.recurrences.end.action).click());
      assert.ok(screen.calls.every(c=>c.method==="GET"));
      await act(async()=>button(messages.app.recurrences.end.confirm).click());
      const writes=screen.calls.filter(c=>c.method!=="GET");assert.equal(writes.length,1);
      assert.ok(writes[0].url.endsWith("/recurrences/"+series.id+"/archive"));assert.equal(writes[0].body.baseVersion,7);
    }finally{await screen.close();}
  });
  for(const options of [{linked:false},{role:"VIEWER" as const}]) await t.test("hides series controls for "+JSON.stringify(options),async()=>{
    const screen=await mount(options);try {assert.ok(!document.body.textContent?.includes(messages.app.recurrences.editSeries));}
    finally{await screen.close();}
  });
  await window.happyDOM.abort();
});
