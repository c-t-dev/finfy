import assert from "node:assert/strict";
import test from "node:test";
import {invoiceForDate, invoiceForInstallment} from "../src/invoice-math.ts";

test("deferred installments use due months independently of closing days and short months",()=>{
  assert.equal(invoiceForInstallment("2026-12-20",31,12,2).dueDate,"2027-02-12");
  assert.equal(invoiceForInstallment("2026-12-20",5,12,2).dueDate,"2027-02-12");
  assert.equal(invoiceForInstallment("2027-12-31",31,31,2).dueDate,"2028-02-29");
  assert.equal(invoiceForInstallment("2026-12-31",31,31,2).dueDate,"2027-02-28");
  assert.deepEqual(invoiceForInstallment("2026-12-20",15,5,null),invoiceForDate("2026-12-20",15,5));
});
