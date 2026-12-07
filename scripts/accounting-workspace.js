(function(){
"use strict";
const E=VaultAccounting,$=id=>document.getElementById(id),esc=VaultCloud.escape, fmt=n=>(n/100).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
let book,legacy,data,masters,rows=[],headers=[],page=0,kind,selected=null,busy=false;
const today=()=>new Date(Date.now()+19800000).toISOString().slice(0,10);
const settings=()=>JSON.parse(VaultCloud.storage.getItem("vaultSettings")||"{}");
const read=()=>{book=settings().accountingBook?.value||E.empty();masters=VaultMasters.read();data=Object.fromEntries(JSON.parse(VaultCloud.storage.getItem("ledgers")||"[]").map(n=>[n,JSON.parse(VaultCloud.storage.getItem(n)||"[]")]));legacy=E.legacyPostings(data,masters);};
const all=()=>[...legacy.journals,...book.journals];
const option=(value,label=value)=>'<option value="'+esc(value)+'">'+esc(label)+'</option>';
const accounts=()=>{const map=new Map();for(const g of masters)if(E.groups.includes(g.name))for(const n of g.accounts)map.set(JSON.stringify(E.acct(g.name,n)),g.name+" · "+n);for(const [n,g] of Object.entries(E.fixed))map.set(JSON.stringify(E.acct(g,n)),g+" · "+n);for(const n of Object.keys(data))map.set(JSON.stringify(E.acct("Assets","Ledger: "+n)),"Ledger · "+n);return [...map].map(([v,l])=>option(v,l)).join("");};
const banks=()=>Object.keys(data).map(n=>option(n)).join("");
const ledger=n=>E.acct("Assets","Ledger: "+n), fixed=n=>E.acct(E.fixed[n],n);
const id=()=>crypto.randomUUID();
const outstanding=j=>j.amount-book.journals.filter(x=>x.kind==="settlement"&&x.link===j.id).reduce((s,x)=>s+x.amount,0);
const depreciation=j=>book.journals.filter(x=>x.kind==="depreciation"&&x.link===j.id).reduce((s,x)=>s+x.amount,0);
function filters(){const y=$("fy").value;return {from:$("from").value||(y?y+"-04-01":""),to:$("to").value||(y?(Number(y)+1)+"-03-31":""),centre:$("centre").value};}
function render(){
 const {from,to,centre}=filters(), inRange=j=>(!from||j.date>=from)&&(!to||j.date<=to)&&(!centre||j.centre===centre);
 const module=$("module").value; const label=$("module").selectedOptions[0].textContent;$("heading").textContent=label;
 $("add").hidden=!VaultCloud.isOwner||["trial","balance","profit"].includes(module);
 $("add").textContent=module==="journal"?"New journal voucher":module==="reconciliation"?"New reconciliation":module==="centre"?"New cost centre":module==="year"?"Add financial year":"New entry";
 const set=(h,r)=>{headers=h;rows=r;};const journals=all();let summary="";
 if(module==="journal"){set(["Date","Voucher / Transaction","Description","Master","Account","Debit (₹)","Credit (₹)","Cost centre","Reference","Entered by"],journals.filter(inRange).flatMap(j=>j.lines.map(l=>({cells:[j.date,j.id,j.description,l.group,l.name,fmt(l.debit),fmt(l.credit),j.centre||"—",j.reference||"—",j.author||"Historical"],proof:j.proof}))));}
 else if(["trial","balance","profit"].includes(module)){
 const t=E.totals(journals,module==="profit"?from:"",to,centre);let r=t;
 if(module==="profit")r=t.filter(x=>["Income","Expenses"].includes(x.group));
 if(module==="balance"){r=t.filter(x=>["Assets","Liabilities","Equity"].includes(x.group));const earnings=t.filter(x=>["Income","Expenses"].includes(x.group)).reduce((s,x)=>s+x.credit-x.debit,0);r.push({group:"Equity",name:"Cumulative earnings",debit:Math.max(-earnings,0),credit:Math.max(earnings,0)});}
 if(module==="trial"){set(["Master","Account","Debit balance (₹)","Credit balance (₹)"],r.map(x=>({cells:[x.group,x.name,fmt(Math.max(x.debit-x.credit,0)),fmt(Math.max(x.credit-x.debit,0))]})));const d=r.reduce((s,x)=>s+Math.max(x.debit-x.credit,0),0),c=r.reduce((s,x)=>s+Math.max(x.credit-x.debit,0),0);summary="Debit ₹"+fmt(d)+" · Credit ₹"+fmt(c)+" · Difference ₹"+fmt(d-c);}
 else{set(["Master","Account","Balance (₹)"],r.map(x=>({cells:[x.group,x.name,fmt(["Assets","Expenses"].includes(x.group)?x.debit-x.credit:x.credit-x.debit)]})));const net=r.reduce((s,x)=>s+x.credit-x.debit,0);summary=module==="profit"?"Net profit / loss ₹"+fmt(net):"Accounting equation difference ₹"+fmt(net);}
 }else if(module==="receivable"||module==="payable"){set(["Date","Party","Due date","Original (₹)","Settled (₹)","Outstanding (₹)","Status","Reference"],book.journals.filter(j=>j.kind===module&&inRange(j)).map(j=>{const o=outstanding(j);return {cells:[j.date,j.party,j.due,fmt(j.amount),fmt(j.amount-o),fmt(o),!o?"Settled":j.due<today()?"Overdue":"Open",j.reference],action:o?"Settle":null,record:j,proof:j.proof};}));}
 else if(module==="asset"){set(["Date","Asset","Cost (₹)","Residual (₹)","Life (months)","Depreciation (₹)","Book value (₹)"],book.journals.filter(j=>j.kind==="asset"&&inRange(j)).map(j=>({cells:[j.date,j.party,fmt(j.amount),fmt(j.salvage),j.life,fmt(depreciation(j)),fmt(j.amount-depreciation(j))],action:j.amount-j.salvage-depreciation(j)>0?"Depreciate":null,record:j,proof:j.proof})));}
 else if(module==="reconciliation"){set(["Date","Bank ledger","Statement (₹)","Book balance (₹)","Difference (₹)","Reference","Status"],book.reconciliations.filter(inRange).map(r=>({cells:[r.date,r.ledger,fmt(r.statement),fmt(r.book),fmt(r.statement-r.book),r.reference,r.statement===r.book?"Matched":"Unreconciled"]})));}
 else if(module==="centre"){set(["Cost centre","Income (₹)","Expenses (₹)","Net (₹)"],book.centres.filter(c=>!centre||c===centre).map(c=>{const t=E.totals(journals,from,to,c),i=t.filter(x=>x.group==="Income").reduce((s,x)=>s+x.credit-x.debit,0),e=t.filter(x=>x.group==="Expenses").reduce((s,x)=>s+x.debit-x.credit,0);return {cells:[c,fmt(i),fmt(e),fmt(i-e)]};}));}
 else if(module==="year"){set(["Financial year","Start date","End date"],book.years.map(y=>({cells:[y+"-"+(y+1),y+"-04-01",(y+1)+"-03-31"]})));}
 else if(module==="gst"){set(["Date","Type","Party","Invoice reference","Taxable (₹)","GST (₹)","Total (₹)"],book.journals.filter(j=>j.kind.startsWith("gst-")&&inRange(j)).map(j=>{const tax=j.lines.filter(l=>l.name==="GST Input Credit"||l.name==="GST Output Payable").reduce((s,l)=>s+l.debit+l.credit,0);const gross=j.lines.reduce((s,l)=>s+l.debit,0);return {cells:[j.date,j.kind==="gst-sale"?"Sale":"Purchase",j.party,j.reference,fmt(gross-tax),fmt(tax),fmt(gross)],proof:j.proof};}));summary="Bookkeeping register only; not a GST return or eligibility assessment.";}
 else if(module==="investor"){set(["Date","Investor","Description","Contribution (₹)","Withdrawal (₹)","Reference"],book.journals.filter(j=>j.kind==="investor"&&inRange(j)).map(j=>({cells:[j.date,j.party,j.description,fmt(j.lines.filter(l=>l.name==="Investor Capital").reduce((s,l)=>s+l.credit,0)),fmt(j.lines.filter(l=>l.name==="Investor Capital").reduce((s,l)=>s+l.debit,0)),j.reference],proof:j.proof})));}
 const q=$("query").value.trim().toLowerCase();rows=rows.filter(r=>r.cells.some(c=>String(c).toLowerCase().includes(q)));page=0;$("summary").textContent=summary||rows.length+" result(s)";draw();
 $("legacyNote").textContent="Historical entries are projected from existing classifications; "+legacy.unclassified+" unclassified entries use a historical equity clearing account. Review opening balances and transfer clearing before relying on financial statements. New vouchers are shown in this workspace, not the old cash-tracker dashboard.";
}
function draw(){const count=Math.max(1,Math.ceil(rows.length/10));page=Math.min(page,count-1);$("results").tHead.innerHTML="<tr><th>Sl.No</th>"+headers.map(h=>"<th>"+esc(h)+"</th>").join("")+"<th>Actions</th></tr>";const body=$("results").tBodies[0];body.innerHTML="";rows.slice(page*10,page*10+10).forEach((r,i)=>{const tr=document.createElement("tr");tr.innerHTML="<td>"+(page*10+i+1)+"</td>"+r.cells.map(c=>"<td>"+esc(c)+"</td>").join("")+"<td></td>";const cell=tr.lastElementChild;if(r.action&&VaultCloud.isOwner){const b=document.createElement("button");b.className="report-btn";b.textContent=r.action;b.onclick=()=>open(r.action==="Settle"?"settlement":"depreciation",r.record);cell.append(b);}if(r.proof){const b=document.createElement("button");b.className="report-btn";b.textContent="Download proof";b.onclick=()=>{const a=document.createElement("a");a.href=r.proof.data;a.download=r.proof.name;a.click();};cell.append(b);}body.append(tr);});if(!rows.length)body.innerHTML='<tr><td colspan="'+(headers.length+2)+'">No records found.</td></tr>';$("page").textContent="Page "+(page+1)+" of "+count;$("prev").disabled=page===0;$("next").disabled=page+1>=count;}
const field=(name,label,html)=>'<label>'+esc(label)+html.replace("NAME","id=\""+name+"\" name=\""+name+"\"")+'</label>';
const input=(name,label,type="text",extra="")=>field(name,label,'<input NAME type="'+type+'" '+extra+'>');
const select=(name,label,opts)=>field(name,label,'<select NAME required>'+opts+'</select>');
const amount=(name="amount",label="Amount (₹)")=>input(name,label,"number",'min="0.01" step="0.01" required');
function addLine(){const div=document.createElement("div");div.className="accounting-line";div.innerHTML='<label>Account<select required>'+accounts()+'</select></label><label>Debit (₹)<input type="number" min="0" step="0.01" value="0"></label><label>Credit (₹)<input type="number" min="0" step="0.01" value="0"></label><button type="button" class="report-btn">Remove</button>';div.lastElementChild.onclick=()=>div.remove();$("lines").insertBefore(div,$("addLine"));}
function open(k,record=null){kind=k;selected=record;const simple=["centre","year","reconciliation"].includes(k);$("dialogTitle").textContent="New "+k.replaceAll("-"," ");$("formError").textContent="";$("lines").innerHTML="";
 let h=k==="centre"?input("name","Cost centre","text","required maxlength=80"):k==="year"?input("year","Year starting April","number","required min=1900 max=2200"):input("date","Date","date","required value="+today());
 if(k==="reconciliation")h+=select("ledger","Bank ledger",banks())+input("statement","Statement closing balance (₹)","number","required step=0.01")+input("reference","Statement reference","text","required maxlength=120");
 if(!simple){h+=input("description","Description","text","required maxlength=300")+input("reference","Reference / UTR","text","maxlength=120")+select("entryCentre","Cost centre",option("","None")+book.centres.map(c=>option(c)).join(""))+input("proof","Payment proof (image/PDF, max 120 KB)","file",'accept="image/png,image/jpeg,image/webp,application/pdf"');
 if(k!=="journal"){if(!record)h+=input("party",k==="asset"?"Asset name":"Party / investor","text","required maxlength=120");h+=amount();}
 if(["receivable","payable"].includes(k))h+=input("due","Due date","date","required")+select("counter","Income / expense account",accounts());
 if(["settlement","investor","asset","gst"].includes(k))h+=select("ledger","Bank / cash ledger",banks());
 if(k==="investor")h+=select("direction","Movement",option("in","Contribution")+option("out","Withdrawal"));
 if(k==="gst")h+=select("direction","Entry type",option("sale","Sale")+option("purchase","Purchase"))+input("tax","GST amount (₹)","number","required min=0 step=0.01")+select("counter","Income / expense account",accounts());
 if(k==="asset")h+=input("life","Useful life (months)","number","required min=1 max=1200")+input("salvage","Residual value (₹)","number","required min=0 step=0.01");
 }
 $("fields").innerHTML=h;
 if(k==="journal"){$("lines").innerHTML='<button type="button" id="addLine" class="report-btn">Add posting line</button>';$("addLine").onclick=addLine;addLine();addLine();}
 if(k==="depreciation")$("amount").value=fmt(Math.min(selected.amount-selected.salvage-depreciation(selected),Math.round((selected.amount-selected.salvage)/selected.life))).replaceAll(",","");
 $("entryDialog").showModal();
}
const val=n=>$(n)?.value||"", num=n=>E.money(val(n)), chosen=n=>JSON.parse(val(n));
async function proof(){const f=$("proof")?.files[0];if(!f)return undefined;if(f.size>120000||!["image/png","image/jpeg","image/webp","application/pdf"].includes(f.type))throw Error("Select an image or PDF under 120 KB.");return {name:f.name.slice(0,150),data:await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(f);})};}
async function save(event){event.preventDefault();if(busy||!VaultCloud.isOwner)return;busy=true;const submit=event.target.querySelector('[type=submit]');submit.disabled=true;try{
 const next=structuredClone(book);
 if(kind==="centre")next.centres.push(val("name").trim());
 else if(kind==="year")next.years.push(Number(val("year")));
 else if(kind==="reconciliation"){const t=E.totals(all(),"",val("date")).find(x=>x.group==="Assets"&&x.name==="Ledger: "+val("ledger"));next.reconciliations.push({id:id(),ledger:val("ledger"),date:val("date"),statement:num("statement"),book:t?t.debit-t.credit:0,reference:val("reference")});}
 else{
 let j={id:id(),kind,date:val("date"),description:val("description"),reference:val("reference"),party:selected?.party||val("party"),centre:val("entryCentre"),author:VaultCloud.username+"-admin",createdAt:new Date().toISOString(),lines:[]};const a=num("amount"),b=()=>ledger(val("ledger"));j.proof=await proof();
 if(kind==="journal"){for(const row of $("lines").querySelectorAll(".accounting-line")){const [d,c]=row.querySelectorAll("input");j.lines.push({...JSON.parse(row.querySelector("select").value),debit:E.money(d.value),credit:E.money(c.value)});}}
 if(kind==="receivable"||kind==="payable"){const counter=chosen("counter");if(counter.group!==(kind==="receivable"?"Income":"Expenses"))throw Error("Select an appropriate income or expense account.");j.amount=a;j.due=val("due");j.lines=kind==="receivable"?E.pair(fixed("Accounts Receivable"),counter,a):E.pair(counter,fixed("Accounts Payable"),a);}
 if(kind==="settlement"){j.amount=a;j.link=selected.id;j.lines=selected.kind==="receivable"?E.pair(b(),fixed("Accounts Receivable"),a):E.pair(fixed("Accounts Payable"),b(),a);}
 if(kind==="investor"){j.lines=val("direction")==="in"?E.pair(b(),fixed("Investor Capital"),a):E.pair(fixed("Investor Capital"),b(),a);}
 if(kind==="asset"){j.amount=a;j.life=Number(val("life"));j.salvage=num("salvage");j.lines=E.pair(fixed("Fixed Assets"),b(),a);}
 if(kind==="depreciation"){j.amount=a;j.link=selected.id;j.lines=E.pair(fixed("Depreciation"),fixed("Accumulated Depreciation"),a);}
 if(kind==="gst"){const sale=val("direction")==="sale",tax=num("tax"),counter=chosen("counter");if(counter.group!==(sale?"Income":"Expenses")||!j.reference.trim())throw Error("Select the correct income/expense account and enter the invoice reference.");j.kind=sale?"gst-sale":"gst-purchase";j.lines=sale?[E.line(b(),a+tax,"D"),E.line(counter,a,"C")]:[E.line(counter,a,"D"),E.line(b(),a+tax,"C")];if(tax)j.lines.push(E.line(fixed(sale?"GST Output Payable":"GST Input Credit"),tax,sale?"C":"D"));}
 next.journals.push(j);
 }
 if(!E.validateBook(next))throw Error("Invalid or unbalanced entry, duplicate master, or settlement exceeds outstanding amount.");
 const s=settings();s.accountingBook={value:next};if(JSON.stringify(s).length>850000)throw Error("Workspace proof storage limit reached.");
 VaultCloud.storage.setItem("vaultSettings",JSON.stringify(s));if(!await VaultCloud.flush()){book=next;$("entryDialog").close();refreshSelectors();render();await VaultDialog.notice({title:"Cloud save pending",message:"Resolve the cloud save error before entering more records."});return;}
 book=next;$("entryDialog").close();refreshSelectors();render();await VaultDialog.notice({title:"Entry saved",message:"Accounting record successfully saved.",variant:"success"});
 }catch(e){$("formError").textContent=e.message;}finally{busy=false;submit.disabled=false;}}
function refreshSelectors(){for(const [id,values] of [["fy",book.years.map(y=>[y,y+"-"+(y+1)])],["centre",book.centres.map(c=>[c,c])]]){const el=$(id),old=el.value;el.innerHTML=option("",id==="fy"?"All years":"All centres")+values.map(([v,l])=>option(v,l)).join("");el.value=old;}}
function exportCSV(){const safe=v=>'"'+String(v??"").replace(/^[=+\-@\t\r]/,"'$&").replaceAll('"','""')+'"';const csv=[["Sl.No",...headers],...rows.map((r,i)=>[i+1,...r.cells])].map(r=>r.map(safe).join(",")).join("\r\n");const url=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="VaultSphere-"+$("module").value+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function init(){read();refreshSelectors();render();$("generate").onclick=render;$("module").onchange=render;$("query").oninput=render;$("prev").onclick=()=>{page--;draw();};$("next").onclick=()=>{page++;draw();};$("add").onclick=()=>open($("module").value);$("cancel").onclick=()=>$("entryDialog").close();$("entryForm").onsubmit=save;$("export").onclick=async()=>{if(await VaultCloud.flush())exportCSV();};}
if(VaultCloud.ready)init();else document.addEventListener("vault-ready",init,{once:true});
})();
