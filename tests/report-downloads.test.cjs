"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const source=fs.readFileSync(path.join(__dirname,"../scripts/report-downloads.js"),"utf8");

class FakeBlob {
  constructor(parts){this.parts=parts;}
  async text(){return this.parts.join("");}
}
class FakeElement {
  constructor(tag){this.tag=tag;this.children=[];this.scrollWidth=1200;this.scrollHeight=900;this.style={};this.textContent="";this.attrs={};}
  setAttribute(k,v){this.attrs[k]=v;}
  append(...nodes){this.children.push(...nodes);}
  remove(){}
  createTHead(){return {insertRow:()=>new FakeRow()};}
  createTBody(){return {insertRow:()=>new FakeRow()};}
  createTFoot(){return {insertRow:()=>new FakeRow()};}
  getContext(){return {drawImage(){}};}
  toDataURL(){return "data:image/png;base64,AAAA";}
}
class FakeRow {
  constructor(){this.cells=[];}
  insertCell(){const cell={textContent:""};this.cells.push(cell);return cell;}
  append(...cells){this.cells.push(...cells);}
}
const cell=value=>({textContent:value,hasAttribute:()=>false,classList:{contains:()=>false},
  cloneNode:()=>({textContent:value,querySelectorAll:()=>[]})});
const row=values=>({cells:values.map(cell),querySelectorAll:()=>[]});
const table=rows=>({id:"report",tHead:{rows:[row(["Date","Description","Amount"])]},tBodies:[{rows:rows.map(row)}]});
function setup(){
 const captured={names:[],zip:[],pdfPages:0,blob:null,flushes:0};
 class Pdf {
  constructor(){this.pages=1;this.internal={pageSize:{getWidth:()=>297,getHeight:()=>210}};}
  addPage(){this.pages++;}
  addImage(){}
  save(name){captured.names.push(name);captured.pdfPages=this.pages;}
 }
 class Zip {
  file(name){captured.zip.push(name);}
  async generateAsync(){return new FakeBlob(["zip"]);}
 }
 const document={readyState:"loading",documentElement:{clientWidth:800},addEventListener(){},
  body:{append(){}},
  createElement(tag){return tag==="a"?{set download(name){this.name=name},click(){captured.names.push(this.name)},remove(){}}:new FakeElement(tag);}};
 const cloud={flush:async()=>{captured.flushes++;return true;}};
 const preview={exportRows:table=>table.tBodies[0].rows,footerRows:()=>[]};
 const window={VaultCloud:cloud,VaultPreview:preview,
  html2canvas:async()=>({width:1200,height:900,toBlob:cb=>cb(new FakeBlob(["image"]))}),
  jspdf:{jsPDF:Pdf},JSZip:Zip,addEventListener(){}};
 vm.runInNewContext(source,{window,document,VaultCloud:cloud,VaultPreview:preview,
  Blob:FakeBlob,URL:{createObjectURL(blob){captured.blob=blob;return "blob:report";},revokeObjectURL(){}},setTimeout(){}});
 return {api:window.VaultDownloads,captured};
}
test("shared download API exposes table and metric exporters",()=>{
 const {api}=setup();
 assert.equal(typeof api.mountTable,"function");
 assert.equal(typeof api.downloadMetric,"function");
});
test("CSV exports filtered rows with negative amounts and formula-safe escaping",async()=>{
 const {api,captured}=setup();
 await api.runTable(table([["2026-12-22","=HYPERLINK(1)","-1931.00"]]),"Slice Card","csv",10);
 assert.equal(captured.names[0],"Slice-Card.csv");
 const csv=await captured.blob.text();
 assert.match(csv,/'=HYPERLINK/);
 assert.match(csv,/-1931\.00/);
 assert.equal(captured.flushes,1);
});
test("PDF includes every filtered pagination page without dropping the first",async()=>{
 const {api,captured}=setup();
 await api.runTable(table([["2026-12-20","A","100"],["2026-12-21","B","200"],["2026-12-22","C","300"]]),"Ledger","pdf",2);
 assert.equal(captured.names[0],"Ledger.pdf");
 assert.equal(captured.pdfPages,4);
});
test("image ZIP contains one PNG for each pagination page",async()=>{
 const {api,captured}=setup();
 await api.runTable(table([["2026-12-20","A","100"],["2026-12-21","B","200"],["2026-12-22","C","300"]]),"Ledger","zip",2);
 assert.equal(captured.names[0],"Ledger-pages.zip");
 assert.deepEqual(captured.zip,["Ledger-page-1.png","Ledger-page-2.png"]);
});
