"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const read=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");

for(const page of ["index.html","Routes/transfer.html"]){
  test(page+" accepts positive amounts down to one paise",()=>{
    const input=read(page).match(/<input\b[^>]*\bid="amount"[^>]*>/)[0];
    assert.match(input,/type="number"/);
    assert.match(input,/step="0\.01"/);
    assert.match(input,/min="0\.01"/);
    assert.match(input,/\brequired\b/);
  });
}
test("entries and transfers convert rupees to integer paise",()=>{
  for(const file of ["scripts/script.js","scripts/transfer.js"]){
    const expression=read(file).match(/const amountPaise = (Math\.round\(amount \* 100\));/)[1];
    for(const [amount,paise] of [[.01,1],[.15,15],[.76,76],[23.15,2315],[658.95,65895],[100,10000]]){
      assert.equal(vm.runInNewContext(expression,{amount}),paise);
    }
  }
});
test("exact fractional source balance remains available for transfer",()=>{
  const rows=[{type:"income",amount:.4},{type:"expense",amount:.25}];
  const element={addEventListener(){}};
  const context={document:{getElementById:()=>element,querySelector:()=>element,addEventListener(){}},VaultCloud:{storage:{getItem:()=>JSON.stringify(rows)}}};
  vm.createContext(context);
  vm.runInContext(read("scripts/transfer.js"),context);
  assert.equal(vm.runInContext('getLedgerBalance("Savings")',context),.15);
  rows.push({type:"expense",amount:.15});
  assert.equal(vm.runInContext('getLedgerBalance("Savings")',context),0);
});
