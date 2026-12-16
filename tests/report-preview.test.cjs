"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const source=fs.readFileSync(path.join(__dirname,"../scripts/report-preview.js"),"utf8");
const window={addEventListener(){}};
const document={addEventListener(){}};
vm.runInNewContext(source,{window,document});
const totals=window.VaultPreview.financialTotals;
const record=(values,order)=>({values,order});
const money=items=>Array.from(items,x=>x.value);

test("whole-filter ledger totals are independent of page and sort order",()=>{
 const headers=["Date","Debit","Credit","Closing Balance"];
 const rows=[record(["2026-12-12","100.00","—","-100.00"],0),record(["2026-12-13","—","300.00","200.00"],1),record(["2026-12-14","—","200.00","400.00"],2)];
 assert.deepEqual(money(totals(headers,rows)),["₹500.00","₹100.00","₹400.00"]);
 assert.deepEqual(money(totals(headers,rows.slice().reverse())),["₹500.00","₹100.00","₹400.00"]);
 assert.equal(totals(headers,rows)[2].label,"Final closing balance");
});

test("displayed minus debits and plus credits produce positive subtotals",()=>{
 const result=totals(["Date","Debit","Credit","Closing Balance"],[
  record(["2026-12-12","-100.00","-","-100.00"],0),
  record(["2026-12-13","-","+200.00","100.00"],1)
 ]);
 assert.deepEqual(money(result),["₹200.00","₹100.00","₹100.00"]);
});
test("debit and credit movements are calculated from Type and Amount",()=>{
 const result=totals(["Date","Type","Amount (₹)"],[record(["2026-12-12","income","1000.00"],0),record(["2026-12-13","expense","450.00"],1)]);
 assert.deepEqual(money(result),["₹1,000.00","₹450.00","₹550.00"]);
 assert.equal(result[2].label,"Net movement");
});
test("trial balance debit and credit columns are treated as movements",()=>{
 const result=totals(["Master","Account","Debit balance (₹)","Credit balance (₹)"],[
   record(["Assets","Cash","1,000.00","0.00"],0),
   record(["Income","Sales","0.00","1,000.00"],1)
 ]);
 assert.deepEqual(money(result),["₹1,000.00","₹1,000.00","₹0.00"]);
});
test("balanced journal totals do not double-count multiple pages",()=>{
 const rows=[record(["2026-12-12","1,02,000.00","0.00"],0),record(["2026-12-12","0.00","1,02,000.00"],1)];
 assert.deepEqual(money(totals(["Date","Debit (₹)","Credit (₹)"],rows)),["₹1,02,000.00","₹1,02,000.00","₹0.00"]);
});
test("balance sheet account balances are summed instead of taking the final row",()=>{
 const result=totals(["Master","Account","Balance (₹)"],[
  record(["Assets","Cash","100.00"],0),record(["Assets","Bank","350.00"],1)
 ]);
 assert.deepEqual(money(result),["₹450.00"]);
 assert.equal(result[0].label,"Total Balance");
});
test("finance differences sum monetary columns without treating them as new bank credit",()=>{
 const rows=[record(["2026-12-12","1,00,000.00","1,02,000.00","0.00","2,000.00","2,000.00"],0)];
 const result=totals(["Date","DD amount (₹)","Received total (₹)","Short (₹)","Excess (₹)","Net difference (₹)"],rows);
 assert.deepEqual(money(result),["₹1,00,000.00","₹1,02,000.00","₹0.00","₹2,000.00","₹2,000.00"]);
 assert.ok(result.every(x=>!x.label.includes("credits")));
});
test("nonfinancial and empty tables have no misleading numeric totals",()=>{
 // Workaround for Node.js test runner deepStrictEqual bug with VM-context arrays
 const r1 = totals(["ID","Description"],[record(["1","Text"],0)]);
 const r2 = totals(["ID","Description"],[]);
 assert.strictEqual(JSON.stringify(r1), JSON.stringify([]));
 assert.strictEqual(JSON.stringify(r2), JSON.stringify([]));
});
test("totals align to financial table columns and preserve a single exportable footer row",()=>{
 const result=totals(["Date","Debit","Credit","Closing Balance","Actions"],[
  record(["2026-12-12","50.00","0.00","-50.00",""],0),
  record(["2026-12-13","0.00","120.00","70.00",""],1)
 ]);
 assert.deepEqual(Array.from(result,x=>x.columnIndex),[2,1,3]);
 assert.deepEqual(money(result),["₹120.00","₹50.00","₹70.00"]);
 assert.match(source,/headerCells\.forEach\(\(header,index\)=>/);
 assert.match(source,/footerRows\(table\)/);
});
test("global pagination exposes 10, 25, 50, 100 and all sizes",()=>{
 for(const option of ["10","25","50","100",'"all"'])assert.ok(source.includes(option));
 assert.ok(source.includes('pageSize === "all"'));
 assert.ok(source.includes("const visible = matched.slice(start, start + limit)"));
 assert.ok(source.includes("updateTotals();"));
});
