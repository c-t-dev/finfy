import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";
import { act, createElement as h } from "react";
import { NextIntlClientProvider } from "next-intl";
import messages from "@packages/shared/i18n/messages/en";
import type { ApiRequest } from "../../../packages/app/src/api";
import type { Wallet } from "@packages/shared/wallets";

test("card statement form submits credits and explicit installment charges", async () => {
  const window = new Window({url:"http://localhost/"});
  Object.assign(globalThis,{window,document:window.document,HTMLElement:window.HTMLElement,
    HTMLInputElement:window.HTMLInputElement,HTMLFormElement:window.HTMLFormElement,HTMLButtonElement:window.HTMLButtonElement,
    Event:window.Event,KeyboardEvent:window.KeyboardEvent,MouseEvent:window.MouseEvent,CustomEvent:window.CustomEvent,DocumentFragment:window.DocumentFragment,ResizeObserver:window.ResizeObserver,
    Element:window.Element,Node:window.Node,NodeFilter:window.NodeFilter,NodeList:window.NodeList,SVGElement:window.SVGElement,
    MutationObserver:window.MutationObserver,getComputedStyle:window.getComputedStyle.bind(window),IS_REACT_ACT_ENVIRONMENT:true,
    requestAnimationFrame:window.requestAnimationFrame.bind(window),cancelAnimationFrame:window.cancelAnimationFrame.bind(window)});
  Object.defineProperty(window.Element.prototype,"animate",{value:undefined,configurable:true});
  const {createRoot}=await import("react-dom/client");
  const {ApiProvider}=await import("../../../packages/app/src/api");
  const {PurchaseDialog}=await import("../../../packages/app/src/cards-ui");
  const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
  const category={id:id(3),name:"Synthetic category",translationKey:null,parentId:null,kind:"EXPENSE",icon:"ellipsis",color:"gray"};
  const tree={byId:new Map([[category.id,category]]),groups:()=>[{parent:category,children:[]}]};
  const calls:any[]=[];
  const request=(async(method,url,body)=>{calls.push({method,url,body});return {ok:true,value:[]};}) as ApiRequest;
  const host=document.createElement("div");document.body.append(host);const root=createRoot(host);
  let saved=0;
  async function mount(){await act(async()=>root.render(h(NextIntlClientProvider,{locale:"en",timeZone:"UTC",messages,children:
    h(ApiProvider,{request,children:h(PurchaseDialog,{wallet:{id:id(1),currencyCode:"EUR",role:"OWNER"} as Wallet,
      card:{id:id(2),name:"Synthetic card",closingDay:15,dueDay:7},tree:tree as any,tags:{tags:[],add:()=>{}},editing:{mode:"create"},onClose:()=>{},onSaved:()=>{saved++;}})})})));}
  async function fill(selector:string,value:string){await act(async()=>{const input=document.querySelector(selector) as HTMLInputElement;assert.ok(input,selector);Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,"value")!.set!.call(input,value);input.dispatchEvent(new Event("input",{bubbles:true}));});}
  async function select(selector:string,text:string){await act(async()=>{document.querySelector(selector)!.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowDown",bubbles:true}));});
    const option=Array.from(document.querySelectorAll('[role="option"]')).find(node=>node.textContent?.trim()===text);assert.ok(option,`Missing option ${text}`);await act(async()=>{option.dispatchEvent(new MouseEvent("click",{bubbles:true}));});}
  async function submit(){await act(async()=>document.querySelector("form")!.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})));}
  try{
    await mount();await select("#purchase-kind",messages.app.cards.purchase.refundKind);
    await fill("#purchase-amount","2.00");await fill("#purchase-description","Synthetic credit");await select("#purchase-category","Synthetic category");
    assert.equal(document.querySelector("#purchase-installments"),null);
    await submit();assert.equal(saved,1);assert.equal(calls.at(-1).body.movementKind,"REFUND");assert.equal(calls.at(-1).body.amountMinor,200);assert.equal(calls.at(-1).body.installments,1);
    await select("#purchase-kind",messages.app.cards.purchase.purchaseKind);await fill("#purchase-amount","");await select("#purchase-installments","6×");
    await fill("#purchase-amount","120.00");await fill("#purchase-start-installment","3");
    await act(async()=>{(document.querySelector('input[type="checkbox"]') as HTMLInputElement).click();});
    await fill("#schedule-3-principalMinor","17.00");await fill("#schedule-3-interestMinor","1.20");await fill("#schedule-3-taxMinor","0.05");
    await submit();assert.equal(saved,2);const payload=calls.at(-1).body;
    assert.equal(payload.paidInstallments,2);assert.equal(payload.amountMinor,12000);
    assert.deepEqual(payload.installmentSchedule,[{number:3,principalMinor:1700,interestMinor:120,taxMinor:5,feeMinor:0}]);
    await fill("#purchase-last-known","2");await submit();assert.equal(saved,2,"invalid schedule must not submit");
  }finally{await act(async()=>root.unmount());host.remove();await window.happyDOM.abort();}
});
