import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import ts from "typescript";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import { users, wallets, walletMembers, accounts, categories, recurrences, transactions, creditCards } from "@packages/shared/db/schema";
import { addMonths, monthRange } from "@packages/shared/transactions";
import { occurrenceDatesInRange, refreshRecurrencesInput } from "@packages/shared/recurrences";
import { forecastEntries } from "../lib/server/forecast";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;

test("range dates jump across years, preserve month days and respect an inclusive end", () => {
  assert.deepEqual(occurrenceDatesInRange("2010-01-31","MONTHLY","2027-04-01","2027-04-30",null),["2027-04-30"]);
  assert.equal(occurrenceDatesInRange("2010-01-01","DAILY","2027-04-01","2027-04-30",null).length,30);
  assert.deepEqual(occurrenceDatesInRange("2026-12-01","MONTHLY","2027-04-01","2027-04-30","2027-03-31"),[]);
  assert.deepEqual(occurrenceDatesInRange("2026-12-01","MONTHLY","2027-04-01","2027-04-30","2027-04-01"),["2027-04-01"]);
  assert.equal(refreshRecurrencesInput.safeParse({mutationId:id(1),month:"2027-13"}).success,false);
});

test("visited future months are generated once, remain editable and do not duplicate Home forecasts", async () => {
  const pg = new PGlite();
  const require = createRequire(new URL("../package.json",import.meta.url));
  try {
    const directory=path.resolve(import.meta.dirname,"../../../packages/shared/drizzle");
    for(const file of fs.readdirSync(directory).filter(file=>file.endsWith(".sql")).sort()) await pg.exec(fs.readFileSync(path.join(directory,file),"utf8"));
    const db=drizzle(pg);
    // Commands use postgres-js's array-shaped execute result; adapt PGlite only.
    const commandDb=new Proxy(db,{get(target,key){
      if(key==="transaction") return (fn:any)=>target.transaction(tx=>fn(new Proxy(tx,{get(inner,property){
        if(property==="execute") return async(query:any)=>(await inner.execute(query)).rows;
        const value=Reflect.get(inner,property); return typeof value==="function"?value.bind(inner):value;
      }})));
      const value=Reflect.get(target,key); return typeof value==="function"?value.bind(target):value;
    }});
    const modules=new Map<string,{exports:any}>();
    function load(file:string):any {
      file=path.resolve(import.meta.dirname,"..",file);
      if(modules.has(file)) return modules.get(file)!.exports;
      const module={exports:{}}; modules.set(file,module);
      const code=ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
      const localRequire=(name:string):any=>name==="server-only" ? {} : name==="@/lib/server/db" ? {getDb:()=>commandDb}
        : name.startsWith("@/") ? load(name.slice(2)+".ts") : name.startsWith(".") ? load(path.resolve(path.dirname(file),name+".ts")) : require(name);
      vm.runInThisContext("(function(require,module,exports){"+code+"\n})",{filename:file})(localRequire,module,module.exports);
      return module.exports;
    }
    const actor={userId:id(1),deviceId:null}; const walletId=id(2),accountId=id(3),categoryId=id(4),seriesId=id(5);
    await db.insert(users).values({id:actor.userId,name:"Synthetic user",email:"recurrence@example.invalid"});
    await db.insert(wallets).values([{id:walletId,name:"Synthetic wallet",currencyCode:"EUR"},{id:id(20),name:"Other wallet",currencyCode:"EUR"}]);
    await db.insert(walletMembers).values({walletId,userId:actor.userId,role:"OWNER"});
    await db.insert(accounts).values({id:accountId,walletId,name:"Synthetic account",type:"CASH"});
    await db.insert(categories).values({id:categoryId,walletId,name:"Synthetic category",kind:"BOTH"});
    const month=addMonths(new Date().toISOString().slice(0,7),4),range=monthRange(month);
    const common={walletId,accountId,categoryId,type:"INCOME" as const,description:"Synthetic salary",amountMinor:10000,frequency:"MONTHLY" as const,startDate:"2010-01-01"};
    await db.insert(recurrences).values([
      {...common,id:seriesId},
      {...common,id:id(6),endDate:monthRange(addMonths(month,-1)).to},
      {...common,id:id(7),archivedAt:new Date()},
    ]);
    const commands=load("lib/server/recurrences.ts");
    const refresh=async(n:number,target=month)=>commands.refreshRecurrences(actor,walletId,id(n),target);
    assert.deepEqual(await refresh(30),{ok:true,value:{created:1}});
    assert.deepEqual(await refresh(31),{ok:true,value:{created:0}});
    const [occurrence]=await db.select().from(transactions).where(eq(transactions.recurrenceId,seriesId));
    assert.equal(occurrence.transactionDate,range.from);
    assert.equal(occurrence.status,"PENDING");
    const forecasts=forecastEntries([{...common,id:seriesId,endDate:null,creditCardId:null}],[],new Set([accountId]),monthRange(addMonths(month,-1)).to,range.to,
      new Set([`${seriesId}:${occurrence.occurrenceDate}`]));
    assert.equal(forecasts.length,0);
    const home=load("lib/server/home.ts");
    const insights=await home.homeInsights(actor.userId,walletId,{month,months:1,ahead:0});
    assert.equal(insights.ok,true);
    assert.equal(insights.value.months[0].forecastIncomeMinor,0);
    assert.equal(insights.value.months[0].pendingIncomeMinor,10000);
    const changed=await commands.updateRecurrence(actor,walletId,seriesId,{mutationId:id(32),baseVersion:1,amountMinor:12000});
    assert.equal(changed.ok,true);
    const [updated]=await db.select().from(transactions).where(eq(transactions.id,occurrence.id));
    assert.equal(updated.archivedAt,null); assert.equal(updated.amountMinor,12000);
    await db.update(transactions).set({archivedAt:new Date()}).where(eq(transactions.id,occurrence.id));
    assert.deepEqual(await refresh(33),{ok:true,value:{created:0}});
    const [deleted]=await db.select().from(transactions).where(eq(transactions.id,occurrence.id));
    assert.ok(deleted.archivedAt);
    await db.insert(creditCards).values({id:id(8),walletId,name:"Synthetic card",paymentAccountId:accountId,brand:"VISA",closingDay:15,dueDay:20});
    await db.insert(recurrences).values({...common,id:id(9),type:"EXPENSE",accountId:null,creditCardId:id(8),startDate:"2020-01-27"});
    const cardResult=await refresh(34); assert.equal(cardResult.ok,true);
    const cardRows=await db.select().from(transactions).where(eq(transactions.recurrenceId,id(9)));
    assert.ok(cardRows.some(row=>row.transactionDate===addMonths(month,-1)+"-27"));
    const denied=await commands.refreshRecurrences(actor,id(20),id(35),month);
    assert.equal(denied.ok,false);
    assert.deepEqual(await refresh(36,"2009-01"),{ok:true,value:{created:0}});

    // Occurrence editing has an explicit scope; unvisited earlier months retain their values.
    const scopedId=id(80);
    await db.insert(recurrences).values({...common,id:scopedId,startDate:new Date().toISOString().slice(0,7)+"-01"});
    for(let offset=0;offset<4;offset++) await commands.refreshRecurrences(actor,walletId,id(81+offset),addMonths(month,offset));
    const scopedRows=await db.select().from(transactions).where(eq(transactions.recurrenceId,scopedId));
    const chosen=scopedRows.find(row=>row.transactionDate===range.from)!;
    const next=scopedRows.find(row=>row.transactionDate===monthRange(addMonths(month,1)).from)!;
    const paid=scopedRows.find(row=>row.transactionDate===monthRange(addMonths(month,2)).from)!;
    const archived=scopedRows.find(row=>row.transactionDate===monthRange(addMonths(month,3)).from)!;
    await db.update(transactions).set({status:"PAID"}).where(eq(transactions.id,paid.id));
    await db.update(transactions).set({archivedAt:new Date()}).where(eq(transactions.id,archived.id));
    const entries=load("lib/server/entries.ts");
    const single=await entries.updateEntry(actor,walletId,chosen.id,{mutationId:id(85),baseVersion:chosen.version,amountMinor:11000,recurrenceScope:"THIS"});
    assert.equal(single.ok,true);
    assert.equal((await db.select().from(transactions).where(eq(transactions.id,next.id)))[0].amountMinor,10000);
    const scopeInput={mutationId:id(86),baseVersion:single.value.version,amountMinor:13000,description:"Updated salary",recurrenceScope:"THIS_AND_FUTURE"};
    const scoped=await entries.updateEntry(actor,walletId,chosen.id,scopeInput);
    assert.equal(scoped.ok,true);
    const after=await db.select().from(transactions).where(eq(transactions.recurrenceId,scopedId));
    assert.equal(after.find(row=>row.id===chosen.id)!.amountMinor,13000);
    assert.equal(after.find(row=>row.id===next.id)!.amountMinor,13000);
    assert.equal(after.find(row=>row.id===paid.id)!.amountMinor,10000);
    assert.equal(after.find(row=>row.id===archived.id)!.amountMinor,10000);
    assert.equal(after.find(row=>row.transactionDate===monthRange(addMonths(month,-1)).from)!.amountMinor,10000);
    const replay=await entries.updateEntry(actor,walletId,chosen.id,scopeInput);
    assert.equal(replay.ok,true);
    assert.equal((await db.select().from(transactions).where(eq(transactions.id,next.id)))[0].version,2);
    const stale=await entries.updateEntry(actor,walletId,chosen.id,{...scopeInput,mutationId:id(87),amountMinor:99000});
    assert.equal(stale.ok,false);
    assert.equal((await db.select().from(recurrences).where(eq(recurrences.id,scopedId)))[0].amountMinor,13000);
    const futureMonth=addMonths(month,5);
    await commands.refreshRecurrences(actor,walletId,id(88),futureMonth);
    assert.equal((await db.select().from(transactions).where(eq(transactions.recurrenceId,scopedId))).find(row=>row.transactionDate===monthRange(futureMonth).from)!.amountMinor,13000);
    const forbidden=await entries.updateEntry(actor,id(20),chosen.id,{...scopeInput,mutationId:id(89)});
    assert.equal(forbidden.ok,false);
    await pg.exec(`create function reject_scope_update() returns trigger language plpgsql as $$ begin raise exception 'synthetic write failure'; end $$;
      create trigger reject_scope_update before update on transactions for each row when (old.id = '${next.id}') execute function reject_scope_update();`);
    await assert.rejects(entries.updateEntry(actor,walletId,chosen.id,{mutationId:id(90),baseVersion:scoped.value.version,amountMinor:14000,recurrenceScope:"THIS_AND_FUTURE"}));
    assert.equal((await db.select().from(recurrences).where(eq(recurrences.id,scopedId)))[0].amountMinor,13000);
    assert.equal((await db.select().from(transactions).where(eq(transactions.id,chosen.id)))[0].amountMinor,13000);
    await pg.exec("drop trigger reject_scope_update on transactions; drop function reject_scope_update();");
  } finally {await pg.close();}
});
