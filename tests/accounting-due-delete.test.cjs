const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const source=fs.readFileSync(require.resolve("../scripts/accounting-workspace.js"),"utf8");
const code=source.slice(source.indexOf("function canDeleteDue("),source.indexOf("function draw(){"));
function harness(){
 const module={disabled:false},loads=[],deleted=[],notices=[],reads=[];
 let approved=true;
 const ctx=vm.createContext({busy:false,book:{journals:[],closedPeriods:[]},auditLoaded:true,$:()=>module,fmt:n=>String(n/100),VaultCloud:{can:()=>true,deleteJournal:async id=>deleted.push(id)},VaultDialog:{confirm:async()=>approved,notice:async value=>notices.push(value)},cancelReportRequest(){},reportLoading:v=>loads.push(v),read:()=>reads.push("read"),refreshSelectors:()=>reads.push("selectors"),render:()=>reads.push("render")});
 vm.runInContext(code,ctx);
 return {ctx,module,loads,deleted,notices,reads,deny:()=>{approved=false;}};
}
const row=kind=>({action:"Close / receive",record:{id:"due-1",kind,party:"Customer",amount:10000,date:"2026-12-16"}});
test("eligible open receivables and payables get delete action even before server report fetch",()=>{
 const {ctx}=harness();
 assert.equal(ctx.canDeleteDue(row("receivable")),true);
 assert.equal(ctx.canDeleteDue(row("payable")),true);
 assert.equal(ctx.canDeleteDue({...row("receivable"),canDelete:false}),false);
 assert.equal(ctx.canDeleteDue({...row("payable"),action:null}),false);
 assert.equal(ctx.canDeleteDue(row("journal")),false);
 ctx.VaultCloud.can=p=>p==="accounting";
 assert.equal(ctx.canDeleteDue(row("payable")),false);
});
test("settled, reversed, linked, closed-period and externally synchronized dues remain protected",()=>{
 const {ctx}=harness();const r=row("receivable");
 for(const dependent of [{kind:"settlement",link:"due-1"},{kind:"finance-closing",link:"due-1"},{kind:"reversal",reversalOf:"due-1"},{kind:"other",link:"due-1"}]){
  ctx.book.journals=[dependent];assert.equal(ctx.canDeleteDue(r),false);
 }
 ctx.book.journals=[];ctx.book.closedPeriods=[{closedAt:"2026-12-31",from:"2026-12-01",to:"2026-12-31"}];
 assert.equal(ctx.canDeleteDue(r),false);
 ctx.book.closedPeriods=[];r.record.vahanOrigin=true;assert.equal(ctx.canDeleteDue(r),false);
});
test("confirmation uses authoritative deletion and reconciles; cancelled or failed deletion never changes local ledger",async()=>{
 const h=harness(),r=row("payable");
 h.deny();await h.ctx.deleteDue(r);assert.equal(h.deleted.length,0);assert.equal(h.ctx.busy,false);assert.deepEqual(h.loads,[]);
 const s=harness();await s.ctx.deleteDue(r);assert.deepEqual(s.deleted,["due-1"]);assert.deepEqual(s.reads,["read","selectors","render"]);assert.deepEqual(s.loads,[true,false]);assert.equal(s.ctx.auditLoaded,false);assert.equal(s.module.disabled,false);
 const f=harness();f.ctx.VaultCloud.deleteJournal=async()=>{throw Error("server refused");};await f.ctx.deleteDue(r);assert.deepEqual(f.reads,[]);assert.equal(f.notices[0].title,"Deletion failed");assert.equal(f.ctx.busy,false);
});
test("the shared row renderer attaches Delete without replacing Close / receive",()=>{
 assert.match(source,/if\(canDeleteDue\(r\)\).*textContent="Delete".*deleteDue\(r\)/);
 assert.match(source,/r.action==="Close \/ receive"\?openClosing\(r.record\)/);
});
