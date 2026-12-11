import * as schema from '@packages/shared/db/schema';
import { deterministicId } from '@packages/shared/ids';
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { PGlite } from '@electric-sql/pglite';
import {eq} from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { users, wallets, walletMembers, syncMutations, accounts, creditCards, creditCardInvoices, userCredentials, categories, transactions } from '@packages/shared/db/schema';
const require = createRequire(new URL('../package.json', import.meta.url));
test("wallet clone preserves snapshot, remaps references and isolates private copies", async () => {
const pg = new PGlite();
const dir = path.resolve(import.meta.dirname, '../../../packages/shared/drizzle');
for(const f of fs.readdirSync(dir).filter(f=>f.endsWith('.sql')).sort()) await pg.exec(fs.readFileSync(path.join(dir,f),'utf8'));
const db = drizzle(pg);
// Production uses postgres-js arrays; adapt PGlite raw results without mocking commands.
const transaction = db.transaction.bind(db);
db.transaction = ((callback: any, config: any) => transaction(async (tx: any) => {
 const execute = tx.execute.bind(tx);
 tx.execute = async (...args: any[]) => (await execute(...args)).rows;
 return callback(tx);
}, config)) as typeof db.transaction;
const cache = new Map();
function load(file: string): any {
 file=path.resolve(import.meta.dirname, '..', file);if(cache.has(file))return cache.get(file).exports;
 const mod={exports:{}};cache.set(file,mod);
 const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const localRequire=(name: string):any=>{
  if(name==='server-only')return {};
  if(name==='@/lib/server/db'||name==='./db')return {getDb:()=>db};


  if(name.startsWith('@/'))return load(name.slice(2)+'.ts');
  if(name.startsWith('.'))return load(path.resolve(path.dirname(file),name+'.ts'));
  return require(name);
 };
 vm.runInThisContext('(function(require,module,exports){'+code+'\n})',{filename:file})(localRequire,mod,mod.exports);
 return mod.exports;
}
const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;


try {
 await db.insert(users).values([{id:id(1),name:'Owner',email:'clone@example.invalid'},{id:id(2),name:'Other',email:'other@example.invalid'}]);
 await db.insert(wallets).values({id:id(3),name:'Source',currencyCode:'EUR',currencyLockedAt:new Date()});
 await db.insert(walletMembers).values([{id:id(5),walletId:id(3),userId:id(1),role:'OWNER'},{id:id(6),walletId:id(3),userId:id(2),role:'ADMIN'}]);
 await db.insert(accounts).values({id:id(10),walletId:id(3),name:'Account',type:'CASH',initialBalanceMinor:12345});
 await db.insert(categories).values({id:id(12),walletId:id(3),name:'Private category',kind:'EXPENSE'});
 await db.insert(creditCards).values({id:id(11),walletId:id(3),paymentAccountId:id(10),name:'Card',brand:'VISA',closingDay:15,dueDay:5});
 const cards=load('lib/server/cards.ts'); const actor={userId:id(1),deviceId:null};
 const purchase=await cards.createPurchase(actor,id(3),id(11),{id:id(20),mutationId:id(21),categoryId:id(12),description:'Installments',amountMinor:9000,transactionDate:'2026-11-10',installments:3});
 assert.equal(purchase.ok,true,JSON.stringify(purchase));
 const invoice=await cards.getInvoice(id(1),id(3),id(11),'2026-11');
 assert.equal((await cards.payInvoice(actor,id(3),id(11),invoice.value.invoice.id,{mutationId:id(22),paymentId:id(23),accountId:id(10),paymentDate:'2026-12-05',amountMinor:3000})).ok,true);
 await db.insert(transactions).values(Array.from({length:60},(_,i)=>({id:id(100+i),walletId:id(3),accountId:id(10),categoryId:id(12),type:'EXPENSE' as const,status:'PENDING' as const,description:'Entry '+i,amountMinor:100,transactionDate:'2026-12-11',...(i===0?{archivedAt:new Date()}: {})})));

 const systemCategory=(await db.select().from(categories)).find(r=>r.isSystem)!;
 await db.insert(schema.hiddenCategories).values({id:id(301),walletId:id(3),categoryId:systemCategory.id});
 await db.insert(schema.householdMembers).values({id:id(302),walletId:id(3),name:'Household label',relationship:'OTHER'});
 await db.insert(schema.tags).values({id:id(303),walletId:id(3),name:'Tag'});
 await db.insert(schema.transactionTags).values({id:id(304),walletId:id(3),transactionId:id(101),tagId:id(303)});
 await db.insert(schema.categorizationRules).values({id:id(305),walletId:id(3),name:'Rule',conditions:[{field:'account',accountId:id(10)},{field:'description',op:'contains',value:id(12)}],actions:[{set:'category',categoryId:id(12)},{set:'tag',tagId:id(303)}]});
 const budgetId=deterministicId('budget',id(3));
 await db.insert(schema.budgets).values({id:budgetId,walletId:id(3),name:'Budget'});
 await db.insert(schema.budgetItems).values({id:id(306),walletId:id(3),budgetId,categoryId:id(12),year:2026,month:12,amountMinor:40000});
 await db.insert(schema.goals).values({id:id(307),walletId:id(3),name:'Goal',targetMinor:50000});
 await db.insert(schema.goalDeposits).values({id:id(308),walletId:id(3),goalId:id(307),transactionId:id(101),amountMinor:100,depositDate:'2026-12-11'});
 await db.insert(schema.assets).values([{id:id(309),walletId:id(3),name:'Asset',kind:'ASSET',type:'OTHER',currentValueMinor:50000},{id:id(310),walletId:id(3),name:'Liability',kind:'LIABILITY',type:'OTHER',currentValueMinor:20000}]);
 await db.insert(schema.assetLiabilities).values({id:id(311),walletId:id(3),assetId:id(309),liabilityId:id(310)});
 await db.insert(schema.recurrences).values({id:id(312),walletId:id(3),type:'EXPENSE',description:'Monthly',amountMinor:500,accountId:id(10),frequency:'MONTHLY',startDate:'2026-12-01',dayOfMonth:1});
 await db.insert(transactions).values({id:deterministicId('occurrence',id(312),'2026-12-01'),walletId:id(3),accountId:id(10),recurrenceId:id(312),occurrenceDate:'2026-12-01',type:'EXPENSE',status:'PENDING',description:'Occurrence',amountMinor:500,transactionDate:'2026-12-01'});

 await db.insert(schema.transactionLinks).values({id:id(313),walletId:id(3),type:'REFUND',sourceTransactionId:id(101),targetTransactionId:id(102)});
 await db.insert(schema.homeLayouts).values({id:id(314),userId:id(1),walletId:id(3),widgets:[{key:'summary',size:'full'}]});
 const original=await db.select().from(transactions).where(eq(transactions.walletId,id(3)));
 const clone=load('lib/server/wallet-clone.ts').cloneWallet;
 const input={id:id(400),mutationId:id(401),name:'Copy'};
 const result=await clone(actor,id(3),input); assert.equal(result.ok,true,JSON.stringify(result));
 assert.equal(result.value.currencyLocked,true);
 const members=await db.select().from(walletMembers).where(eq(walletMembers.walletId,input.id));
 assert.equal(members.length,1);assert.equal(members[0].userId,actor.userId);assert.equal(members[0].role,'OWNER');
 const copied=await db.select().from(transactions).where(eq(transactions.walletId,input.id));
 assert.equal(copied.length,original.length);assert.equal(copied.filter((r:any)=>r.archivedAt).length,1);
 assert.equal(copied.reduce((n:number,r:any)=>n+r.amountMinor,0),original.reduce((n:number,r:any)=>n+r.amountMinor,0));
 const copiedAccounts=await db.select().from(accounts).where(eq(accounts.walletId,input.id));

 for(const table of [schema.transactionLinks,schema.hiddenCategories,schema.householdMembers,schema.tags,schema.transactionTags,schema.categorizationRules,schema.budgets,schema.budgetItems,schema.goals,schema.goalDeposits,schema.assets,schema.assetLiabilities,schema.recurrences]){
  const originals=await db.select().from(table).where(eq(table.walletId,id(3)));const copies=await db.select().from(table).where(eq(table.walletId,input.id));assert.equal(copies.length,originals.length);assert.ok(copies.every(r=>!originals.some(o=>o.id===r.id)));
 }
 const rule=(await db.select().from(schema.categorizationRules).where(eq(schema.categorizationRules.walletId,input.id)))[0];
 assert.equal((rule.conditions[0] as any).accountId,copiedAccounts[0].id);assert.equal((rule.conditions[1] as any).value,id(12));assert.notEqual((rule.actions[0] as any).categoryId,id(12));
 const recurrence=(await db.select().from(schema.recurrences).where(eq(schema.recurrences.walletId,input.id)))[0];
 assert.ok(copied.some(r=>r.id===deterministicId('occurrence',recurrence.id,'2026-12-01')));
 assert.equal((await db.select().from(schema.budgets).where(eq(schema.budgets.walletId,input.id)))[0].id,deterministicId('budget',input.id));
 assert.equal(copiedAccounts[0].initialBalanceMinor,12345);assert.notEqual(copiedAccounts[0].id,id(10));
 const copiedCard=(await db.select().from(creditCards).where(eq(creditCards.walletId,input.id)))[0];
 assert.equal(copiedCard.paymentAccountId,copiedAccounts[0].id);
 const copiedInvoices=await db.select().from(creditCardInvoices).where(eq(creditCardInvoices.walletId,input.id));
 for(const row of copied) {assert.ok(!original.some((r:any)=>r.id===row.id));if(row.accountId)assert.equal(row.accountId,copiedAccounts[0].id);if(row.creditCardId)assert.equal(row.creditCardId,copiedCard.id);if(row.invoiceId)assert.ok(copiedInvoices.some((r:any)=>r.id===row.invoiceId));if(row.categoryId)assert.notEqual(row.categoryId,id(12));}
 const paid=copiedInvoices.find((r:any)=>r.status==='PAID')!;assert.ok(paid);assert.ok(copied.some((r:any)=>r.id===paid.paymentTransactionId));
 assert.equal((await cards.getInvoice(actor.userId,input.id,copiedCard.id,'2026-11')).value.invoice.totalMinor,3000);

 const layout=(await db.select().from(schema.homeLayouts).where(eq(schema.homeLayouts.walletId,input.id)))[0];assert.equal(layout.id,deterministicId('home_layout',actor.userId,input.id));assert.equal(layout.userId,actor.userId);
 assert.equal((await clone(actor,id(3),input)).ok,true);assert.equal((await db.select().from(transactions).where(eq(transactions.walletId,input.id))).length,copied.length);
 const activity=load('lib/server/activity.ts');assert.equal((await activity.checkChain(actor.userId,input.id)).value.valid,true);
 let cursor:string|null=null;const seen=new Set<string>();do {const [time,beforeId]:string[]=cursor?.split('|')??[];const page:any=await activity.listActivity(actor.userId,input.id,time?new Date(time):null,beforeId);assert.equal(page.ok,true);for(const row of page.value.entries){assert.ok(!seen.has(row.id));seen.add(row.id);}cursor=page.value.nextBefore;}while(cursor);

 assert.ok(seen.size>60);
 const refreshed=await load('lib/server/recurrences.ts').refreshRecurrences(actor,input.id,id(450),'2026-12');assert.equal(refreshed.ok,true,JSON.stringify(refreshed));
 assert.equal((await db.select().from(transactions).where(eq(transactions.recurrenceId,recurrence.id))).filter(r=>r.occurrenceDate==='2026-12-01').length,1);
 assert.equal((await activity.checkChain(actor.userId,input.id)).value.valid,true);

 await db.update(transactions).set({amountMinor:999}).where(eq(transactions.id,copied.find((r:any)=>r.description==='Entry 1')!.id));
 assert.deepEqual(await db.select().from(transactions).where(eq(transactions.walletId,id(3))),original);
 assert.equal((await clone({userId:id(2),deviceId:null},id(3),{id:id(410),mutationId:id(411),name:'Denied'})).ok,false);
 assert.equal((await clone(actor,id(3),{...input,mutationId:id(412)})).ok,false);
 assert.equal((await clone(actor,id(3),{...input,id:id(413)})).ok,false);


 await db.insert(wallets).values({id:id(430),name:'Empty',currencyCode:'BRL'});await db.insert(walletMembers).values({id:id(431),walletId:id(430),userId:id(1),role:'OWNER'});
 assert.equal((await clone(actor,id(430),{id:id(432),mutationId:id(433),name:'Empty copy'})).value.currencyCode,'BRL');
 await pg.exec("create function reject_clone() returns trigger language plpgsql as $body$ begin if new.wallet_id = '00000000-0000-4000-8000-000000000440' then raise exception 'Synthetic failure'; end if; return new; end $body$; create trigger reject_clone before insert on transactions for each row execute function reject_clone();");
 await assert.rejects(clone(actor,id(3),{id:id(440),mutationId:id(441),name:'Rollback'}));
 assert.equal((await db.select().from(wallets).where(eq(wallets.id,id(440)))).length,0);assert.equal((await db.select().from(accounts).where(eq(accounts.walletId,id(440)))).length,0);
 await pg.exec('drop trigger reject_clone on transactions; drop function reject_clone();');
 await db.insert(schema.transactionAttachments).values({id:id(420),walletId:id(3),transactionId:id(101),storageKey:'synthetic/file',fileName:'test.txt',mimeType:'text/plain',sizeBytes:1,sha256:'synthetic'});
 const refused=await clone(actor,id(3),{id:id(421),mutationId:id(422),name:'Attachments'});assert.equal(refused.error,'cloneAttachmentsUnsupported');assert.equal((await db.select().from(wallets).where(eq(wallets.id,id(421)))).length,0);
 await db.update(walletMembers).set({role:'ADMIN'}).where(eq(walletMembers.id,id(5)));
 assert.equal((await clone(actor,id(3),input)).ok,false);
} finally { await pg.close(); }
});


