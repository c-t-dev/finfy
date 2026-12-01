import assert from "node:assert/strict";
import test from "node:test";
import { Window } from "happy-dom";
import { addMonths, monthRange } from "@packages/shared/transactions";
import { addDays, RECURRENCE_HORIZON_DAYS } from "@packages/shared/recurrences";
import type { ApiRequest } from "../../../packages/app/src/api";

test("statement refresh fills skipped future months and exposes retry instead of an empty success",async()=>{
  const window=new Window({url:"http://localhost/"});
  Object.assign(globalThis,{window,document:window.document,HTMLElement:window.HTMLElement,IS_REACT_ACT_ENVIRONMENT:true});
  const {act,createElement:h}=await import("react");
  const {createRoot}=await import("react-dom/client");
  const {ApiProvider}=await import("../../../packages/app/src/api");
  const {useRecurrenceRefresh}=await import("../../../packages/app/src/recurrences-ui");
  const today=new Date().toISOString().slice(0,10),lastMonth=addMonths(today.slice(0,7),4);
  const months:(string|undefined)[]=[];
  let fail=false,created=0,state:{status:string;reload:()=>void};
  const request=(async(_method,_path,body)=>{
    const month=(body as {month?:string}).month; months.push(month);
    return fail ? {ok:false,error:"unavailable"} : {ok:true,value:{created:month===lastMonth?1:0}};
  }) as ApiRequest;
  const onCreated=()=>{created++;};
  function Harness(){state=useRecurrenceRefresh("synthetic-wallet",onCreated,monthRange(lastMonth));return h("div",null,state.status);}
  const node=document.createElement("div"); document.body.append(node); const root=createRoot(node);
  try {
    await act(async()=>root.render(h(ApiProvider,{request,children:h(Harness)})));
    const expected:(string|undefined)[]=[undefined];
    for(let month=addDays(today,RECURRENCE_HORIZON_DAYS).slice(0,7);month<=lastMonth;month=addMonths(month,1))expected.push(month);
    assert.deepEqual(months,expected); assert.equal(created,1); assert.equal(node.textContent,"ready");
    fail=true;
    await act(async()=>state!.reload());
    assert.equal(node.textContent,"error");
    fail=false;
    await act(async()=>state!.reload());
    assert.equal(node.textContent,"ready");
  }finally{await act(async()=>root.unmount());node.remove();await window.happyDOM.abort();}
});
