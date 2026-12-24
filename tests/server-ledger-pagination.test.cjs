"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
let JSDOM;try{({JSDOM}=require("jsdom"));}catch{}
const source=fs.readFileSync(require.resolve("../scripts/report-preview.js"),"utf8");
const wait=()=>new Promise(resolve=>setTimeout(resolve,20));
test("main ledger requests bounded pages, filters across pages, totals, and full export",{skip:!JSDOM},async()=>{
 const dom=new JSDOM('<div><table id="ledgerTransactionTable"><thead><tr>'+["Sl.No","Transaction ID","Date","Account","Branch","Description","Type","Debit","Credit","Closing Balance","UPI","UTR","Reference","Actions"].map(s=>"<th>"+s+"</th>").join("")+'</tr></thead><tbody></tbody></table></div>',{runScripts:"outside-only"});
 const w=dom.window,d=w.document;w.eval(source);
 const records=Array.from({length:112},(_,i)=>({number:i+1,cells:["",String(i+1)],entry:{id:String(i+1)}})),requests=[];
 const request=async q=>{
   requests.push(JSON.parse(JSON.stringify(q)));
   if(q.facet)return {revision:1,values:["Credit","Debit"],more:false};
   let data=records;
   if(q.sort.index===1&&q.sort.direction===-1)data=records.slice().reverse();
   if(q.columnFilters.some(c=>c.index===6&&c.mode==="exclude"&&c.values.includes("Debit")))data=records.slice(0,3);
   return {revision:1,offset:q.offset,limit:q.limit,total:data.length,records:data.slice(q.offset,q.offset+q.limit),totals:{debitPaise:0,creditPaise:11200,closingPaise:11200},summary:{}};
 };
 const table=d.querySelector("table"),preview=w.VaultPreview.mountServer(table);
 preview.update({query:{ledger:"Cash",filters:{}},request,makeRow:r=>{const row=d.createElement("tr");row.insertCell().textContent=r.number;return row;}});
 await wait();assert.equal(table.tBodies[0].rows.length,10);assert.equal(requests.at(-1).offset,0);assert.equal(requests.at(-1).limit,10);
 const next=[...d.querySelectorAll("button")].find(b=>b.textContent==="Next");next.click();await wait();
 assert.equal(requests.at(-1).offset,10);assert.equal(table.tBodies[0].rows[0].textContent,"11");
 assert.match(table.tFoot.textContent,/112 records/);
 const exported=await preview.exportRows();assert.equal(exported.length,112);assert.equal(requests.at(-1).offset,100);assert.equal(requests.at(-1).revision,1);
 const filter=table.tHead.rows[0].cells[6].querySelector(".preview-column-filter");filter.click();await wait();
 assert.ok(requests.some(q=>q.facet?.index===6));
 const debit=[...d.querySelectorAll(".preview-column-option")].find(n=>n.textContent==="Debit");debit.querySelector("input").click();await wait();
 assert.equal(table.tBodies[0].rows.length,3);assert.equal(requests.at(-1).columnFilters[0].mode,"exclude");
 d.querySelector(".preview-toolbar button").click();await wait();
 const select=d.querySelector(".preview-page-size select");select.value="25";select.dispatchEvent(new w.Event("change"));await wait();assert.equal(table.tBodies[0].rows.length,25);
 const indicator=table.tHead.rows[0].cells[1].querySelector(".sort-indicator");indicator.click();await wait();indicator.click();await wait();assert.equal(table.tBodies[0].rows[0].textContent,"112");
 dom.window.close();
});
