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
test("whole-purchase edits redistribute, reschedule and protect paid invoices", async () => {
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
  if(name==='@/lib/server/db')return {getDb:()=>db};


  if(name.startsWith('@/'))return load(name.slice(2)+'.ts');
  if(name.startsWith('.'))return load(path.resolve(path.dirname(file),name+'.ts'));
  return require(name);
 };
 vm.runInThisContext('(function(require,module,exports){'+code+'\n})',{filename:file})(localRequire,mod,mod.exports);
 return mod.exports;
}
const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;

try {
 await db.insert(users).values({id:id(1),name:'Synthetic actor',email:'edit@example.invalid'});
 await db.insert(wallets).values({id:id(3),name:'Synthetic wallet',currencyCode:'EUR'});
 await db.insert(walletMembers).values({id:id(5),walletId:id(3),userId:id(1),role:'OWNER'});
 await db.insert(accounts).values({id:id(10),walletId:id(3),name:'Synthetic account',type:'CASH'});
 await db.insert(creditCards).values({id:id(11),walletId:id(3),paymentAccountId:id(10),name:'Synthetic card',brand:'VISA',closingDay:15,dueDay:5});
 const category = (await db.select().from(categories)).find((row:any)=>row.kind==='EXPENSE')!;
 const cards=load('lib/server/cards.ts'); const actor={userId:id(1),deviceId:null};
 // Explicit statement schedules preserve principal/charges and never invent unknown installments.
 await db.insert(creditCards).values({id:id(200),walletId:id(3),paymentAccountId:id(10),name:'Statement card',brand:'VISA',closingDay:15,dueDay:7});
 const customInput={id:id(201),mutationId:id(202),categoryId:category.id,description:'Statement installment',amountMinor:12000,transactionDate:'2026-02-10',installments:12,paidInstallments:9,installmentSchedule:[{number:10,principalMinor:700,interestMinor:30,taxMinor:5,feeMinor:0},{number:11,principalMinor:750,interestMinor:20,taxMinor:4,feeMinor:1}]};
 const custom=await cards.createPurchase(actor,id(3),id(200),customInput);
 assert.equal(custom.ok,true,JSON.stringify(custom));
 assert.equal(custom.value.length,2);assert.equal(custom.value[0].installmentNumber,10);assert.equal(custom.value[0].installmentTotal,12);
 assert.equal(custom.value[1].amountMinor,775);assert.equal(custom.value[1].installmentNumber,11);
 assert.equal(custom.value[0].amountMinor,735);assert.equal(custom.value[0].originalPurchaseAmountMinor,12000);
 assert.deepEqual(custom.value[0].installmentBreakdown,{principalMinor:700,interestMinor:30,taxMinor:5,feeMinor:0});
 assert.equal((await cards.createPurchase(actor,id(3),id(200),customInput)).value.length,2);
 for(const schedule of [[],[{...customInput.installmentSchedule[0],number:11}],[{...customInput.installmentSchedule[0],principalMinor:12001}],[{...customInput.installmentSchedule[0],interestMinor:-1}]]) {
   assert.equal((await cards.createPurchase(actor,id(3),id(200),{...customInput,id:id(203),mutationId:id(204),installmentSchedule:schedule})).error,'invalidInput');
 }
 assert.equal((await cards.updatePurchase(actor,id(3),id(200),id(201),{mutationId:id(205),baseVersions:custom.value.map((row:any)=>({id:row.id,version:row.version})),amountMinor:13000})).error,'invoicePaid');
 const refundInput={id:id(206),mutationId:id(207),categoryId:category.id,description:'Card credit',amountMinor:200,transactionDate:'2026-11-11',installments:1,movementKind:'REFUND'};
 const refund=await cards.createPurchase(actor,id(3),id(200),refundInput);
 assert.equal(refund.ok,true,JSON.stringify(refund));assert.equal(refund.value[0].type,'REFUND');assert.equal(refund.value[0].accountId,null);
 assert.equal((await cards.createPurchase(actor,id(3),id(200),refundInput)).value.length,1);
 assert.equal((await cards.createPurchase(actor,id(3),id(200),{...refundInput,id:id(208),mutationId:id(209),installments:2})).error,'invalidInput');
 const invoice=await cards.getInvoice(id(1),id(3),id(200),'2026-11');assert.equal(invoice.value.invoice.totalMinor,535);
 const queries=load('lib/server/entry-queries.ts');
 const [budget]=await queries.selectStatementTotals(db,id(3),{from:'2026-11-01',to:'2026-11-30'});
 assert.equal(Number(budget.expenseMinor),535);assert.equal(Number(budget.incomeMinor),0);
 const [cash]=await queries.selectStatementTotals(db,id(3),{from:'2026-12-01',to:'2026-12-31',view:'CASH_FLOW'});
 assert.equal(Number(cash.accumulatedPendingMinor),-535);assert.equal(Number(cash.confirmedBalanceMinor),0);
 const flows=await queries.selectCashFlowInvoices(db,id(3),{from:'2026-12-01',to:'2026-12-31',view:'CASH_FLOW'});
 assert.equal(flows[0].totalMinor,535);
 const statement=await load('lib/server/entries.ts').listEntries(id(1),id(3),{from:'2026-11-01',to:'2026-11-30'});
 assert.equal(statement.value.entries.find((row:any)=>row.id===id(201)).installmentBreakdown.interestMinor,30);
 assert.equal((await cards.getPurchase(id(1),id(3),id(200),id(206))).value.purchases[0].type,'REFUND');
 assert.equal((await cards.getPurchase(id(1),id(999),id(200),id(206))).ok,false);
 const paidCustom=await cards.payInvoice(actor,id(3),id(200),invoice.value.invoice.id,{mutationId:id(210),paymentId:id(211),accountId:id(10),paymentDate:'2026-12-07',amountMinor:535});
 assert.equal(paidCustom.ok,true,JSON.stringify(paidCustom));
 assert.equal((await cards.createPurchase(actor,id(3),id(200),{...refundInput,id:id(212),mutationId:id(213)})).error,'invoicePaid');
 assert.equal((await cards.archivePurchase(actor,id(3),id(200),id(206),{mutationId:id(214)})).error,'invoicePaid');
 const beforeRollback=(await pg.query('select id from transactions order by id')).rows;
 const failedSchedule={...customInput,id:id(215),mutationId:id(216),paidInstallments:8,installmentSchedule:[{...customInput.installmentSchedule[0],number:9},{...customInput.installmentSchedule[1],number:10}]};
 assert.equal((await cards.createPurchase(actor,id(3),id(200),failedSchedule)).error,'invoicePaid');
 assert.deepEqual((await pg.query('select id from transactions order by id')).rows,beforeRollback);
 // A credit larger than an unpaid invoice is never projected as bank income.
 const excessCredit=await cards.createPurchase(actor,id(3),id(200),{...refundInput,id:id(217),mutationId:id(218),transactionDate:'2026-12-11',amountMinor:900});
 assert.equal(excessCredit.ok,true);
 const [creditCash]=await queries.selectStatementTotals(db,id(3),{from:'2027-01-01',to:'2027-01-31',view:'CASH_FLOW'});
 assert.equal(Number(creditCash.accumulatedPendingMinor),0);
 assert.deepEqual(await queries.selectCashFlowInvoices(db,id(3),{from:'2027-01-01',to:'2027-01-31',view:'CASH_FLOW'}),[]);
 // Separate billing policy: Fatia pays two months after purchase; ordinary cards retain their cycle.
 await db.insert(creditCards).values({id:id(60),walletId:id(3),paymentAccountId:id(10),name:'Deferred installments',brand:'VISA',closingDay:31,dueDay:12,installmentFirstDueMonths:2});
 const deferred=await cards.createPurchase(actor,id(3),id(60),{id:id(61),mutationId:id(62),categoryId:category.id,description:'Deferred purchase',amountMinor:9000,transactionDate:'2026-11-20',installments:3});
 assert.equal(deferred.ok,true,JSON.stringify(deferred));
 let deferredRead=await cards.getPurchase(id(1),id(3),id(60),id(61));
 assert.deepEqual(deferredRead.value.purchases.map((row:any)=>row.transactionDate),['2026-11-20','2026-12-20','2027-01-20']);
 const dueDates=async()=>{const result=await pg.query('select i.due_date::text as due_date from transactions t join credit_card_invoices i on i.id=t.invoice_id where t.id=ANY($1::uuid[]) order by t.installment_number',[deferredRead.value.purchases.map((row:any)=>row.id)]);return result.rows.map((row:any)=>row.due_date);};
 assert.deepEqual(await dueDates(),['2027-01-12','2027-02-12','2027-03-12']);
 const singlePayment=await cards.createPurchase(actor,id(3),id(60),{id:id(67),mutationId:id(68),categoryId:category.id,description:'Single payment',amountMinor:1000,transactionDate:'2026-11-20',installments:1});
 assert.equal(singlePayment.ok,true);
 const singleDue=await pg.query<{due_date:string}>('select i.due_date::text as due_date from transactions t join credit_card_invoices i on i.id=t.invoice_id where t.id=$1',[id(67)]);
 assert.equal(singleDue.rows[0].due_date,'2026-12-12');
 const listBefore=await cards.listCards(id(1),id(3),false);
 const policyCard=listBefore.value.find((card:any)=>card.id===id(60));
 assert.equal(policyCard.installmentFirstDueMonths,2);
 const policyChanged=await cards.updateCard(actor,id(3),id(60),{mutationId:id(63),baseVersion:policyCard.version,installmentFirstDueMonths:null});
 assert.equal(policyChanged.ok,true,JSON.stringify(policyChanged));
 assert.equal(policyChanged.value.installmentFirstDueMonths,null);
 assert.equal((await cards.updatePurchase(actor,id(3),id(60),id(61),{mutationId:id(64),baseVersions:deferredRead.value.purchases.map((row:any)=>({id:row.id,version:row.version})),transactionDate:'2026-12-20'})).ok,true);
 deferredRead=await cards.getPurchase(id(1),id(3),id(60),id(61));
 assert.deepEqual(await dueDates(),['2027-02-12','2027-03-12','2027-04-12']);
 const ordinary=await cards.createPurchase(actor,id(3),id(60),{id:id(65),mutationId:id(66),categoryId:category.id,description:'Normal installments',amountMinor:9000,transactionDate:'2026-11-20',installments:3});
 assert.equal(ordinary.ok,true);
 const ordinaryRows=await pg.query('select i.due_date::text as due_date from transactions t join credit_card_invoices i on i.id=t.invoice_id where t.installment_group_id=$1 order by t.installment_number',[id(65)]);
 assert.deepEqual(ordinaryRows.rows.map((row:any)=>row.due_date),['2026-12-12','2027-01-12','2027-02-12']);
 // Import already-paid installments without creating their old invoice/account movements.
 const importedInput={id:id(70),mutationId:id(71),categoryId:category.id,description:'Imported installment plan',amountMinor:15840,transactionDate:'2026-07-30',installments:9,paidInstallments:3,installmentFirstDueMonths:2};
 const priorInvoiceCount=(await pg.query('select count(*)::int as n from credit_card_invoices where credit_card_id=$1 and due_date < $2',[id(60),'2026-12-01'])).rows;
 const imported=await cards.createPurchase(actor,id(3),id(60),importedInput);
 assert.equal(imported.ok,true,JSON.stringify(imported));
 assert.equal(imported.value.length,6);
 assert.deepEqual(imported.value.map((row:any)=>row.installmentNumber),[4,5,6,7,8,9]);
 assert.ok(imported.value.every((row:any)=>row.installmentTotal===9 && row.importedPaidInstallments===3 && row.originalPurchaseDate==='2026-07-30' && row.originalPurchaseAmountMinor===15840));
 assert.ok(imported.value.every((row:any)=>row.amountMinor===1760));
 assert.equal(imported.value[0].transactionDate,'2026-10-30');
 const importedDue=await pg.query<{due_date:string}>('select due_date::text as due_date from credit_card_invoices where id=$1',[imported.value[0].invoiceId]);
 assert.equal(importedDue.rows[0].due_date,'2026-12-12');
 assert.deepEqual((await pg.query('select count(*)::int as n from credit_card_invoices where credit_card_id=$1 and due_date < $2',[id(60),'2026-12-01'])).rows,priorInvoiceCount);
 assert.equal((await cards.createPurchase(actor,id(3),id(60),importedInput)).value.length,6);
 assert.equal((await cards.createPurchase(actor,id(3),id(60),{...importedInput,id:id(72),mutationId:id(73),paidInstallments:9})).error,'invalidInput');
 assert.equal((await cards.updatePurchase(actor,id(3),id(60),id(70),{mutationId:id(74),baseVersions:imported.value.map((row:any)=>({id:row.id,version:row.version})),amountMinor:18000})).error,'invoicePaid');
 assert.equal((await cards.updatePurchase(actor,id(3),id(60),id(70),{mutationId:id(75),description:'Updated imported plan'})).ok,true);
 const importedDebt=await load('lib/server/card-debt.ts').selectCommittedCardDebt(db,eq(transactions.installmentGroupId,id(70)),'2026-09-01');
 assert.equal(importedDebt.reduce((sum:number,row:any)=>sum+Number(row.totalMinor),0),10560);
 const startTwo=await cards.createPurchase(actor,id(3),id(60),{...importedInput,id:id(76),mutationId:id(77),installments:6,paidInstallments:1,amountMinor:12000});
 assert.equal(startTwo.ok,true);assert.deepEqual(startTwo.value.map((row:any)=>row.installmentNumber),[2,3,4,5,6]);
 assert.ok(startTwo.value.every((row:any)=>row.installmentTotal===6 && row.amountMinor===2000));

 const created=await cards.createPurchase(actor,id(3),id(11),{id:id(20),mutationId:id(21),categoryId:category.id,description:'Synthetic purchase',amountMinor:10000,transactionDate:'2026-01-10',installments:3,notes:null,tagIds:[]});
 assert.equal(created.ok,true,JSON.stringify(created));
 const read=()=>cards.getPurchase(id(1),id(3),id(11),id(20));
 let current=await read(); assert.equal(current.ok,true,JSON.stringify(current));
 const versions=()=>current.value.purchases.map((row:any)=>({id:row.id,version:row.version}));
 const stale=versions();
 const edit=await cards.updatePurchase(actor,id(3),id(11),current.value.purchases[1].id,{mutationId:id(22),baseVersions:versions(),amountMinor:12001,transactionDate:'2026-01-31'});
 assert.equal(edit.ok,true,JSON.stringify(edit));
 current=await read();
 assert.deepEqual(current.value.purchases.map((row:any)=>row.amountMinor),[4001,4000,4000]);
 assert.deepEqual(current.value.purchases.map((row:any)=>row.transactionDate),['2026-01-31','2026-02-28','2026-03-31']);
 assert.deepEqual(current.value.purchases.map((row:any)=>row.id),created.value.map((row:any)=>row.id));
 assert.equal((await cards.updatePurchase(actor,id(3),id(11),id(20),{mutationId:id(23),baseVersions:stale,amountMinor:13000})).error,'versionConflict');
 assert.equal((await cards.updatePurchase(actor,id(3),id(11),id(20),{mutationId:id(24),baseVersions:versions(),amountMinor:2})).error,'invalidInput');
 const invoiceIds=current.value.purchases.map((row:any)=>row.invoiceId);
 await pg.query('update credit_cards set closing_day=31 where id=$1',[id(11)]);
 assert.equal((await cards.updatePurchase(actor,id(3),id(11),id(20),{mutationId:id(25),baseVersions:versions(),amountMinor:15000})).ok,true);
 current=await read(); assert.deepEqual(current.value.purchases.map((row:any)=>row.invoiceId),invoiceIds);
 const replay=await cards.updatePurchase(actor,id(3),id(11),id(20),{mutationId:id(25),baseVersions:stale,amountMinor:15000});assert.equal(replay.ok,true);

 const duplicate=versions(); duplicate[1]=duplicate[0];
 assert.equal((await cards.updatePurchase(actor,id(3),id(11),id(20),{mutationId:id(28),baseVersions:duplicate,amountMinor:18000})).error,'versionConflict');
 assert.equal((await cards.updatePurchase(actor,id(3),id(11),id(20),{mutationId:id(29),baseVersions:versions(),transactionDate:'2026-04-30'})).ok,true);
 current=await read();
 assert.deepEqual(current.value.purchases.map((row:any)=>row.amountMinor),[5000,5000,5000]);
 assert.deepEqual(current.value.purchases.map((row:any)=>row.transactionDate),['2026-04-30','2026-05-30','2026-06-30']);
 const single=await cards.createPurchase(actor,id(3),id(11),{id:id(30),mutationId:id(31),categoryId:category.id,description:'Synthetic single',amountMinor:900,transactionDate:'2026-09-10',installments:1,notes:null,tagIds:[]});
 assert.equal(single.ok,true);
 await pg.query("update credit_card_invoices set status='PAID' where id=$1",[single.value[0].invoiceId]);
 assert.equal((await cards.updatePurchase(actor,id(3),id(11),id(20),{mutationId:id(32),baseVersions:versions(),transactionDate:'2026-09-10'})).error,'invoicePaid');
 await pg.query("update credit_card_invoices set status='OPEN' where id=$1",[single.value[0].invoiceId]);
 assert.equal((await cards.updatePurchase(actor,id(3),id(11),id(30),{mutationId:id(33),baseVersions:[{id:id(30),version:single.value[0].version}],amountMinor:1500,transactionDate:'2026-10-10'})).ok,true);
 assert.equal((await cards.getPurchase(id(1),id(3),id(11),id(30))).value.purchases[0].amountMinor,1500);
 await pg.query("update credit_card_invoices set status='PAID' where id=$1",[current.value.purchases[0].invoiceId]);
 const before=await pg.query('select id,amount_minor,transaction_date,version from transactions order by id');
 assert.equal((await cards.updatePurchase(actor,id(3),id(11),id(20),{mutationId:id(26),baseVersions:versions(),transactionDate:'2026-06-01'})).error,'invoicePaid');
 assert.deepEqual((await pg.query('select id,amount_minor,transaction_date,version from transactions order by id')).rows,before.rows);
 assert.equal((await cards.updatePurchase(actor,id(3),id(11),id(20),{mutationId:id(27),description:'Updated synthetic description'})).ok,true);
 assert.equal((await cards.getPurchase(id(1),id(99),id(11),id(20))).ok,false);
} finally {await pg.close();}

});
