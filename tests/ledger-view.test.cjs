"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const V=require("../scripts/ledger-view.js");
const E=require("../scripts/accounting-engine.js");
const state=book=>JSON.stringify({accountingBook:{value:book}});
const source={id:"due1",kind:"receivable",party:"Customer",customerAccount:"CX0000010",financeAccount:"TVS Credit Services",centre:"HO"};
const close={id:"c1",kind:"finance-closing",date:"2026-12-16",author:"cashier-sub-user",description:"DD received",centre:"HO",utr:"UTR998",...E.closingEntry(source,[{ledger:"HDFC Bank",amount:7500000},{ledger:"Cash",amount:2700000}],10000000,true)};
const book={journals:[close]};
const bank=V.merge("HDFC Bank",[],state(book));
const cash=V.merge("Cash",[],state(book));
test("split finance closing projects individual bank/cash amounts with stable IDs",()=>{
  assert.deepEqual([bank[0].amount,cash[0].amount],[75000,27000]);
  assert.notEqual(bank[0].id,cash[0].id);
  assert.equal(bank[0].financeAccount,"TVS Credit Services");
  assert.equal(bank[0].customerAccount,"CX0000010");
  assert.equal(bank[0].branch,"HO");
  assert.equal(bank[0].entryByUser,"cashier-sub-user");
  assert.equal(bank[0].accountingSource,true);
  assert.equal(V.merge("HDFC Bank",[],state(book)).length,1);
});
test("finance receivable creation alone does not create a phantom bank receipt",()=>{
 const pending={id:"r1",kind:"receivable",date:"2026-12-15",lines:E.pair(E.acct("Assets","Accounts Receivable"),E.acct("Income","Vehicle Sales"),10000000)};
 assert.equal(V.merge("HDFC Bank",[],state({journals:[pending]})).length,0);
});
test("exact UTR cross-source match suppresses only one matching accounting posting",()=>{
 const manual={id:"manual",date:"2026-12-16",type:"income",amount:75000,utr:"UTR998",account:"Vehicle Sales"};
 const original=[manual];const before=JSON.stringify(original);
 assert.equal(V.merge("HDFC Bank",original,state(book)).length,1);
 assert.equal(V.merge("HDFC Bank",[{...manual,date:"2026-12-15"}],state(book)).length,1); // Same UTR posted a day earlier in cashbook
 assert.equal(JSON.stringify(original),before);
 const duplicates={...close,id:"d2",lines:[{group:"Assets",name:"Ledger: HDFC Bank",debit:7500000,credit:0},{group:"Assets",name:"Ledger: HDFC Bank",debit:7500000,credit:0}]};
 assert.equal(V.merge("HDFC Bank",original,state({journals:[duplicates]})).length,2);
});
test("independent same-amount transaction without UTR is not silently lost",()=>{
 const manual={id:"other",date:"2026-12-16",type:"income",amount:75000,account:"Sales"};
 assert.equal(V.merge("HDFC Bank",[manual],state(book)).length,2);
});
test("payable closing correctly shows outgoing bank credits",()=>{
 const due={id:"payable1",kind:"payable",party:"Vendor",customerAccount:"",financeAccount:""};
 const row={id:"payclose1",kind:"finance-closing",date:"2026-12-16",description:"Paid vendor",centre:"Attapur",...E.closingEntry(due,[{ledger:"HDFC Bank",amount:500000}],500000,true)};
 const projected=V.merge("HDFC Bank",[],state({journals:[row]}));
 assert.equal(projected.length,1);
 assert.equal(projected[0].type,"expense");
 assert.equal(projected[0].amount,5000);
 assert.equal(projected[0].branch,"Attapur");
});
test("journal reversal nets original debit and credit to zero",()=>{
 const j={id:"j1",kind:"journal",date:"2026-12-15",description:"Sale",lines:E.pair(E.acct("Assets","Ledger: HDFC Bank"),E.acct("Income","Vehicle Sales"),1000000)};
 const reversal={id:"j2",kind:"reversal",link:"j1",date:"2026-12-16",description:"Reversal",lines:j.lines.map(l=>({...l,debit:l.credit,credit:l.debit}))};
 const items=V.merge("HDFC Bank",[],state({journals:[j,reversal]}));
 assert.equal(items.length,2);
 assert.equal(items.reduce((sum,x)=>sum+(x.type==="income"?x.amount:-x.amount),0),0);
 assert.equal(items[1].type,"expense");
});
test("only existing ledger names are exposed and report views are never persisted",()=>{
 const rows={ "HDFC Bank":[{id:"manual",type:"income",amount:1,date:"2026-12-14",account:"Other"}],"Cash":[] };
 const values={ledgers:JSON.stringify(Object.keys(rows)),vaultSettings:state(book),...Object.fromEntries(Object.entries(rows).map(([k,v])=>[k,JSON.stringify(v)]))};
 const storage={getItem:key=>values[key]||null};
 assert.equal(V.forLedger("Missing",storage).length,0);
 assert.equal(V.forLedger("HDFC Bank",storage).length,2);
 assert.equal(V.forLedger("Cash",storage).length,1);
 assert.equal(V.all(storage).get("HDFC Bank").length,2);
 assert.equal(values["HDFC Bank"],JSON.stringify(rows["HDFC Bank"]));
});
