const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const source = fs.readFileSync(require.resolve("../scripts/script.js"), "utf8");
const functionText = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
test("opening row uses all preceding entries even when the period is empty and does not save during rendering", () => {
  const rows = [];
  const els = new Map();
  const table = { set innerHTML(v){rows.length=0;}, closest(){return this;}, appendChild(row){rows.push(row);} };
  els.set("tableBody",table);
  els.set("startDate",{value:"2026-12-01"});
  els.set("filter-accounts",{value:""});
  const data = [{date:"2026-11-01",type:"income",amount:100,desc:"Previous",account:"Salary"},{date:"2026-11-02",type:"expense",amount:30,desc:"Prior",account:"Food"},{date:"2026-12-03",type:"income",amount:50,desc:"New",account:"Salary"}];
  let captured;
  const context = {ledgerProjection:()=>data,currentLedgerKey:"Cash",currencySymbol:"₹",document:{getElementById(id){if(!els.has(id))els.set(id,{});return els.get(id);},createElement(){return {dataset:{}};}},VaultPreview:{mount:()=>({capture(o){captured=o;}}),actionCell(){},transactionActions:()=>[{run(){}}],printAction(){}},VaultCloud:{escape:String,can:()=>false,attachTransactionId(){}},VaultMasters:{branchLabel:()=>""},getClosingBalance:xs=>xs.reduce((n,x)=>n+(x.type==="income"?x.amount:-x.amount),0),getRecurringIndices:()=>new Set(),updateWealthLight(){},showLowBalancePlan(){},renderBudgetPlan(){},refreshReports(){throw Error("render must not trigger cloud writes");}};
  vm.createContext(context);
  vm.runInContext(functionText("function renderTable(displayData = ledgerProjection()", "function getRecurringIndices"),context);
  context.renderTable([],false,data,true);
  assert.equal(rows.length,1);assert.equal(rows[0].dataset.previewPinned,"true");assert.match(rows[0].innerHTML,/Opening Balance/);assert.equal(els.get("openingBalance").textContent,"70.00");assert.equal(els.get("finalBalance").textContent,"70.00");assert.equal(captured.preservePage,true);
  context.renderTable([data[2]],false,data);
  assert.equal(rows.length,2);assert.equal(els.get("finalBalance").textContent,"120.00");
});
test("focused edit sends rupees and refreshes memory before re-render",()=>{
  assert.match(source,/editTransaction\(transactionId, \{ \.\.\.payload, amount \}\)/);
  assert.match(source,/await VaultCloud\.createTransaction\(payload\);[\s\S]*?ledger = JSON\.parse\(VaultCloud\.storage\.getItem\(currentLedgerKey\)/);
});
