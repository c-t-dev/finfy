import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";
import { act, createElement as h } from "react";
import { NextIntlClientProvider } from "next-intl";
import messages from "@packages/shared/i18n/messages/en";
import type { ApiRequest } from "../../../packages/app/src/api";
import type { Wallet } from "@packages/shared/wallets";

test("wallet clone UI restricts ownership and reuses failed request IDs", async t => {
  const window = new Window({ url: "http://localhost/" });
  Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement,
    HTMLFormElement: window.HTMLFormElement, HTMLInputElement: window.HTMLInputElement, HTMLButtonElement: window.HTMLButtonElement,
    Event: window.Event, CustomEvent: window.CustomEvent, DocumentFragment: window.DocumentFragment, ResizeObserver: window.ResizeObserver,
    Element: window.Element, Node: window.Node, NodeFilter: window.NodeFilter, NodeList: window.NodeList, SVGElement: window.SVGElement,
    requestAnimationFrame: window.requestAnimationFrame.bind(window), cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    MutationObserver: window.MutationObserver, getComputedStyle: window.getComputedStyle.bind(window), IS_REACT_ACT_ENVIRONMENT: true });
  Object.defineProperty(window.Element.prototype, "animate", { value: undefined, configurable: true });
  const { createRoot } = await import("react-dom/client");

  const { WalletProvider,useWallets }=await import('../../../packages/app/src/wallets');
  const { CloneWalletButton }=await import('../../../packages/app/src/clone-wallet');
  const wallet={id:'00000000-0000-4000-8000-000000000001',name:'Source',currencyCode:'EUR',currencyLocked:true,role:'OWNER',version:1} as Wallet;
  const calls:any[]=[];let selected:string|null=null;
  const unused=async()=>({ok:false as const,error:'unavailable' as const});
  const client={create:unused,update:unused,archive:unused,clone:async(sourceId:string,input:any)=>{calls.push({sourceId,input});return calls.length===1?{ok:false as const,error:'unavailable' as const}:{ok:true as const,value:{...wallet,id:input.id,name:input.name}};}};
  function Probe(){const {current}=useWallets();return h('output',null,current?.name);}
  for(const role of ['ADMIN','OWNER'] as const){
    const container=document.createElement('div');document.body.append(container);const root=createRoot(container);
    await act(async()=>root.render(h(NextIntlClientProvider,{locale:'en',timeZone:'UTC',messages,children:h(WalletProvider,{client,initialWallets:[{...wallet,role}],initialCurrentId:wallet.id,onCurrentChange:id=>{selected=id;},children:h('div',null,h(CloneWalletButton,{wallet:{...wallet,role}}),h(Probe))})})));
    try{
      const button=container.querySelector('button');if(role==='ADMIN'){assert.equal(button,null);continue;}assert.ok(button);
      await act(async()=>button.click());assert.ok(document.querySelector('[role="dialog"]'));
      const form=document.querySelector('form')!;await act(async()=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
      assert.equal(calls.length,1);assert.ok(document.querySelector('[role="dialog"]'));
      await act(async()=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
      assert.equal(calls.length,2);assert.deepEqual(calls[0],calls[1]);assert.equal(selected,calls[1].input.id);assert.equal(container.querySelector('output')?.textContent,calls[1].input.name);
    }finally{await act(async()=>root.unmount());container.remove();}
  }
  await window.happyDOM.close();
});
