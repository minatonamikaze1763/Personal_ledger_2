const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const source = fs.readFileSync(require.resolve("../scripts/script.js"), "utf8");
const functionText = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
test("home forwards server filters and keeps opening/closing summaries without saving during rendering", () => {
  const els=new Map([["startDate",{value:"2026-12-01"}],["filter-accounts",{value:""}]]);
  const data=[{date:"2026-11-01",type:"income",amount:100,desc:"Previous",account:"Salary"},{date:"2026-11-02",type:"expense",amount:30,desc:"Prior",account:"Food"},{date:"2026-12-03",type:"income",amount:50,desc:"New",account:"Salary"}];
  let captured,request;
  const context={ledgerProjection:()=>data,currentLedgerKey:"Cash",currencySymbol:"₹",
    document:{getElementById(id){if(!els.has(id))els.set(id,{value:""});return els.get(id);}},
    VaultPreview:{mountServer:()=>({update(c,o){captured={c,o};}})},
    VaultCloud:{fetchLedgerPage(payload){request=payload;return Promise.resolve({});}},
    VaultMasters:{branchLabel:v=>v},updateWealthLight(){},showLowBalancePlan(){},renderBudgetPlan(){},renderSelectedLedgerInsights(){}};
  vm.createContext(context);
  vm.runInContext(functionText("function renderTable(displayData = ledgerProjection()","function getRecurringIndices"),context);
  context.renderTable([],false,data,true);
  assert.equal(els.get("openingBalance").textContent,"70.00");assert.equal(els.get("finalBalance").textContent,"70.00");
  assert.equal(captured.o.preservePage,true);assert.equal(captured.c.query.filters.startDate,"2026-12-01");
  captured.c.request({ledger:"Cash",offset:10,limit:10});assert.equal(request.offset,10);
  captured.c.onSummary({openingPaise:7000,incomePaise:5000,expensePaise:0,closingPaise:12000});
  assert.equal(els.get("finalBalance").textContent,"120.00");
  context.renderTable([data[2]],false,data);assert.equal(els.get("finalBalance").textContent,"120.00");
});
test("focused edit sends rupees and refreshes memory before re-render",()=>{
  assert.match(source,/editTransaction\(transactionId, \{ \.\.\.payload, amount \}\)/);
  assert.match(source,/await VaultCloud\.createTransaction\(payload\);[\s\S]*?ledger = JSON\.parse\(VaultCloud\.storage\.getItem\(currentLedgerKey\)/);
});

