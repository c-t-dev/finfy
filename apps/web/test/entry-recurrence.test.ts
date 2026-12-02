import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";
import { act, createElement as h } from "react";
import { NextIntlClientProvider } from "next-intl";
import messages from "@packages/shared/i18n/messages/en";
import type { ApiRequest } from "../../../packages/app/src/api";
import type { Entry } from "@packages/shared/transactions";
import type { Account } from "@packages/shared/accounts";
import type { Wallet } from "@packages/shared/wallets";

test("occurrences expose live series editing and confirmed cancellation", async (t) => {
  const window = new Window({url: "http://localhost/"});
  Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement,
    HTMLFormElement: window.HTMLFormElement, HTMLInputElement: window.HTMLInputElement,
    HTMLButtonElement: window.HTMLButtonElement, HTMLSelectElement: window.HTMLSelectElement,
    Event: window.Event, CustomEvent: window.CustomEvent, DocumentFragment: window.DocumentFragment, ResizeObserver: window.ResizeObserver,
    Element: window.Element, Node: window.Node, NodeFilter: window.NodeFilter, NodeList: window.NodeList, SVGElement: window.SVGElement,
    requestAnimationFrame: window.requestAnimationFrame.bind(window), cancelAnimationFrame: window.cancelAnimationFrame.bind(window), MutationObserver: window.MutationObserver,
    getComputedStyle: window.getComputedStyle.bind(window), IS_REACT_ACT_ENVIRONMENT: true });
  const {createRoot} = await import("react-dom/client");
  const {ApiProvider} = await import("../../../packages/app/src/api");
  const {EntryDialog} = await import("../../../packages/app/src/entry-form");
  const wallet = {id:"00000000-0000-4000-8000-000000000001",currencyCode:"EUR",role:"OWNER"} as Wallet;
  const account = {id:"00000000-0000-4000-8000-000000000002",name:"Synthetic account",isDefault:true} as Account;
  const seriesId = "00000000-0000-4000-8000-000000000003";
  const entry = {id:"00000000-0000-4000-8000-000000000004",type:"INCOME",status:"PAID",description:"Synthetic occurrence",
    amountMinor:10000,transactionDate:"2026-12-01",accountId:account.id,categoryId:"00000000-0000-4000-8000-000000000005",
    recurrenceId:seriesId,tagIds:[],notes:null,version:2,creditCardId:null,invoiceId:null,
    linkedTransactionId:null,counterpartAccountId:null,installmentNumber:null,installmentTotal:null} satisfies Entry;
  const recurrence = {id:seriesId,description:"Synthetic live series",type:"INCOME",amountMinor:20000,accountId:account.id,
    categoryId:entry.categoryId,frequency:"MONTHLY",startDate:"2026-12-01",endDate:null,version:7};
  type Call = {method:string;url:string;body:unknown};
  const button = (text:string) => {
    const node=Array.from(document.querySelectorAll("button")).find(node=>node.textContent?.trim()===text);
    assert.ok(node, `Missing button: ${text}`); return node;
  };
  async function mount(options:{linked?:boolean;role?:Wallet["role"];missing?:boolean}={}) {
    const calls:Call[]=[];
    let saved=0,closed=0;
    const request = (async (method,url,body) => {
      calls.push({method,url,body});
      return {ok:true,value:method==="GET" ? {recurrences:options.missing ? [] : [{...recurrence,id:"unrelated"},recurrence]} : {}};
    }) as ApiRequest;
    const container=document.createElement("div"); document.body.append(container);
    const root=createRoot(container);
    await act(async()=>root.render(h(NextIntlClientProvider,{locale:"en",timeZone:"UTC",messages,children:
      h(ApiProvider,{request,children:h(EntryDialog,{wallet:{...wallet,role:options.role ?? "OWNER"},accounts:[account],tree:null,
        tags:{tags:[],add:()=>{}},editing:{mode:"edit",entry:{...entry,recurrenceId:options.linked===false?null:seriesId}},
        onSaved:()=>{saved++;},onClose:()=>{closed++;}})})})));
    return {calls,saved:()=>saved,closed:()=>closed,close:async()=>{await act(async()=>root.unmount());container.remove();}};
  }
  for (const scope of ["THIS", "THIS_AND_FUTURE"] as const) await t.test("delete asks for scope before writing: "+scope,async()=>{
    const screen=await mount();
    try {
      await act(async()=>button(messages.app.entries.form.delete).click());
      assert.ok(document.body.textContent?.includes(messages.app.entries.delete.scopeBody));
      assert.ok(screen.calls.every(call=>call.method==="GET"));
      await act(async()=>button(scope==="THIS"?messages.app.entries.delete.onlyThis:messages.app.entries.delete.thisAndFuture).click());
      const writes=screen.calls.filter(call=>call.method==="POST");assert.equal(writes.length,1);
      assert.ok(writes[0].url.endsWith("/transactions/"+entry.id+"/archive"));
      assert.equal((writes[0].body as {recurrenceScope:string}).recurrenceScope,scope);
      assert.equal(screen.saved(),1);
    } finally {await screen.close();}
  });
  await t.test("canceling deletion keeps the occurrence and series",async()=>{
    const screen=await mount();try {
      await act(async()=>button(messages.app.entries.form.delete).click());
      await act(async()=>button(messages.app.entries.delete.cancel).click());
      assert.ok(document.querySelector("#entry-description"));assert.ok(screen.calls.every(call=>call.method==="GET"));
    }finally{await screen.close();}
  });
  await t.test("editing opens the selected live series and returns without a write",async()=>{
    const screen=await mount();
    try {
      await act(async()=>button(messages.app.recurrences.editSeries).click());
      assert.equal((document.querySelector("#recurrence-description") as HTMLInputElement).value,recurrence.description);
      assert.equal((document.querySelector("#recurrence-amount") as HTMLInputElement).value,"200.00");
      assert.ok(document.body.textContent?.includes(messages.app.recurrences.schedule.noEnd));
      await act(async()=>button(messages.app.recurrences.form.cancel).click());
      assert.ok(document.querySelector("#entry-description"));
      assert.ok(screen.calls.every(call=>call.method==="GET"));
    } finally {await screen.close();}
  });
  await t.test("ending requires confirmation and uses series version rather than occurrence version",async()=>{
    const screen=await mount();
    try {
      await act(async()=>button(messages.app.recurrences.end.action).click());
      assert.ok(document.body.textContent?.includes(messages.app.recurrences.end.body));
      assert.ok(screen.calls.every(call=>call.method==="GET"));
      await act(async()=>button(messages.app.recurrences.end.confirm).click());
      const writes=screen.calls.filter(call=>call.method!=="GET");
      assert.equal(writes.length,1);
      assert.equal(writes[0].url,`/api/wallets/${wallet.id}/recurrences/${seriesId}/archive`);
      assert.equal((writes[0].body as {baseVersion:number}).baseVersion,7);
      assert.equal(screen.saved(),1);
    } finally {await screen.close();}
  });
  await t.test("canceling the ending confirmation performs no mutation",async()=>{
    const screen=await mount();
    try {
      await act(async()=>button(messages.app.recurrences.end.action).click());
      await act(async()=>button(messages.app.recurrences.form.cancel).click());
      assert.ok(document.querySelector("#entry-description"));
      assert.ok(screen.calls.every(call=>call.method==="GET"));
    } finally {await screen.close();}
  });
  await t.test("a missing or ended series does not mutate an occurrence",async()=>{
    const screen=await mount({missing:true});
    try {
      await act(async()=>button(messages.app.recurrences.end.action).click());
      assert.ok(document.body.textContent?.includes(messages.app.recurrences.ended));
      assert.ok(screen.calls.every(call=>call.method==="GET"));
    } finally {await screen.close();}
  });
  for(const options of [{linked:false},{role:"VIEWER" as const}]) await t.test(`no series controls for ${JSON.stringify(options)}`,async()=>{
    const screen=await mount(options);
    try {assert.ok(!document.body.textContent?.includes(messages.app.recurrences.editSeries));}
    finally {await screen.close();}
  });
  await t.test("saving an occurrence asks for scope before writing and can return to the form",async()=>{
    const screen=await mount();
    try {
      await act(async()=>document.querySelector("form")!.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})));
      assert.ok(document.body.textContent?.includes(messages.app.entries.editScope.title));
      assert.ok(button(messages.app.entries.editScope.this));
      assert.ok(button(messages.app.entries.editScope.future));
      assert.equal(screen.calls.filter(call=>call.method!=="GET").length,0);
      await act(async()=>button(messages.app.entries.editScope.back).click());
      assert.equal((document.querySelector("#entry-description") as HTMLInputElement).value,entry.description);
      assert.equal(screen.calls.filter(call=>call.method!=="GET").length,0);
    } finally {await screen.close();}
  });
  for (const scope of ["THIS","THIS_AND_FUTURE"] as const) await t.test(`the scope choice is included in the entry mutation: ${scope}`,async()=>{
    const screen=await mount();
    try {
      await act(async()=>(document.querySelector("#entry-paid") as HTMLButtonElement).click());
      await act(async()=>document.querySelector("form")!.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})));
      assert.equal(screen.calls.filter(call=>call.method!=="GET").length,0);
      await act(async()=>button(messages.app.entries.editScope[scope==="THIS"?"this":"future"]).click());
      const writes=screen.calls.filter(call=>call.method==="PATCH");
      assert.equal(writes.length,1);
      assert.equal((writes[0].body as {recurrenceScope:string}).recurrenceScope,scope);
      assert.equal((writes[0].body as {status:string}).status,"PENDING");
    } finally {await screen.close();}
  });
  await window.happyDOM.abort();
});
