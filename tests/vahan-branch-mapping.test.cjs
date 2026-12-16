"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const src=fs.readFileSync(path.join(__dirname,"../scripts/account-masters.js"),"utf8");
function masters(){
 const storage={vaultSettings:"{}"};
 const window={};const document={dispatchEvent(){}};
 const result={connected:true,
  customers:[{id:"CX0000010",name:"Customer",branchId:"VAHAN:222222222222222222222222",branchName:"Attapur",finance:"TVS Credit Services"},{id:"CX0000011",name:"HO Customer",branchId:"HO",branchName:"HO"}],
  finance:["TVS Credit Services","New Company"],
  branches:[{id:"111111111111111111111111",name:"HO"},{id:"222222222222222222222222",name:"Attapur"}]};
 const VaultCloud={storage:{getItem:k=>storage[k]||null},vahanWorkspace:async()=>result,flush:async()=>true,can:()=>true};
 const ctx={window,document,CustomEvent:class{},VaultCloud,console};
 vm.runInNewContext(src,ctx);
 return ctx.window.VaultMasters;
}
test("VAHAN customer branch maps to the correct stable cost centre",async()=>{
 const m=masters();await m.refreshVahan();
 const customers=m.linkedCustomers();
 assert.equal(m.customerCentre(customers[0]),"VAHAN:222222222222222222222222");
 assert.equal(m.customerCentre(customers[1]),"HO");
 assert.equal(m.customerCentre(null),"HO");
});
test("VAHAN branch IDs display readable branch names in ledger details",async()=>{
 const m=masters();await m.refreshVahan();
 assert.equal(m.branchLabel("VAHAN:222222222222222222222222"),"Attapur");
 assert.equal(m.branchLabel("VAHAN:111111111111111111111111"),"HO");
 assert.equal(m.branchLabel("HO"),"HO");
});
test("custom VAHAN finance names sync as read-only Finance master nodes",async()=>{
 const m=masters();await m.refreshVahan();
 assert.ok(m.imported().find(x=>x.name==="Finance").accounts.includes("New Company"));
 assert.ok(m.linkedBranchCentres().some(x=>x.value==="VAHAN:222222222222222222222222"));
});
