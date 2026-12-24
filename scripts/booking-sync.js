"use strict";
(() => {
  const formatAmount=value=>"₹"+new Intl.NumberFormat("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2}).format((Number(value)||0)/100);
  const element=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
  const makeButton=(label,click)=>{const e=element("button","secondary",label);e.type="button";e.onclick=click;return e;};
  function printable(row){
    const popup=window.open("","_blank");
    if(!popup){window.alert("Please allow pop-ups to print the booking receipt.");return;}
    const d=popup.document;
    d.title="Advance Booking "+(row.receiptNumber||row.transactionId);
    const style=element("style");
    style.textContent="@page{size:A4;margin:15mm}body{font:14px/1.5 Arial,sans-serif;color:#222;margin:32px auto;max-width:740px}h1{border-bottom:2px solid #b99136;padding-bottom:12px}h2{margin-top:32px}dl{display:grid;grid-template-columns:1fr 1fr;gap:12px 24px}dt{color:#777;font-size:11px;text-transform:uppercase}dd{margin:0;font-weight:600}.total{font-size:20px;margin-top:20px;padding:15px;border:1px solid #aaa}.note{font-size:12px;margin-top:28px;color:#666}.signatures{display:flex;justify-content:space-between;margin-top:65px}";
    const title=element("h1",null,"VAHAN Cloud Workspace · Advance Booking Receipt");
    const disclaimer=element("p","note","Original booking receipt (read-only copy). For allocation, correction or refunds use VAHAN Cloud Workspace.");
    const grid=element("dl");
    for(const [label,val] of [["Receipt",row.receiptNumber||"—"],["Transaction",row.transactionId||"—"],["Quotation",row.quotationNumber||"—"],["Date",row.date||"—"],["Customer",row.customerName||"—"],["Branch",row.branchName||"—"],["Reference",row.reference||"—"],["Status",row.category||"Advance Booking"]]){
      const holder=element("div");holder.append(element("dt",null,label),element("dd",null,val));grid.append(holder);
    }
    const total=element("div","total","Amount received / refunded: "+formatAmount(row.amount));
    const balances=element("p",null,"Allocated: "+formatAmount(row.allocatedAmount)+" · Refunded: "+formatAmount(row.refundedAmount)+" · Available: "+formatAmount(row.availableAmount));
    const sign=element("div","signatures");sign.append(element("span",null,"Cashier signature"),element("span",null,"Customer signature"));
    d.head.append(style);d.body.replaceChildren(title,grid,total,balances,disclaimer,sign);
    popup.focus();popup.print();
  }
  function setup(){
    if(!window.VaultCloud?.bookingReceipts||!window.VaultCloud.ready)return;
    const main=document.querySelector("main.vault-main");if(!main||document.getElementById("vahanReadonlyBookings"))return;
    const section=element("section","card vault-bookings");section.id="vahanReadonlyBookings";section.hidden=true;
    const head=element("div","vault-bookings-heading");
    const title=element("div");title.append(element("small",null,"VAHAN CLOUD · READ ONLY"),element("h2",null,"Advance booking receipts"));
    const search=element("input");search.type="search";search.placeholder="Receipt, quotation, transaction or customer";
    search.setAttribute("aria-label","Search advance booking receipts");
    head.append(title,search);
    const message=element("p","vault-bookings-status","Loading booking receipts…"),wrap=element("div","vault-bookings-scroll"),table=element("table","vault-bookings-table"),thead=element("thead"),hrow=element("tr");
    for(const name of ["Date","Receipt","Quotation","Customer","Amount","Available","Actions"])hrow.append(element("th",null,name));
    thead.append(hrow);const tbody=element("tbody");table.append(thead,tbody);wrap.append(table);
    const footer=element("div","vault-bookings-footer"),prev=makeButton("Previous",()=>{if(page>0){page--;void load();}}),next=makeButton("Next",()=>{page++;void load();}),paging=element("span");
    footer.append(prev,paging,next);section.append(head,message,wrap,footer);main.append(section);
    let page=0,seq=0,typing;
    async function load(){
      const current=++seq;message.textContent="Loading booking receipts…";
      try{
        const data=await window.VaultCloud.bookingReceipts({page,q:search.value});
        if(current!==seq)return;
        section.hidden=false;tbody.replaceChildren();
        for(const item of data.rows||[]){
          const row=element("tr");
          for(const value of [item.date,item.receiptNumber,item.quotationNumber,item.customerName,formatAmount(item.amount),formatAmount(item.availableAmount)])row.append(element("td",null,value||"—"));
          const actions=element("td"),print=makeButton("Print",()=>printable(item));actions.append(print);row.append(actions);tbody.append(row);
        }
        if(!tbody.children.length){const tr=element("tr"),td=element("td",null,"No booking receipts match the selected filters.");td.colSpan=7;tr.append(td);tbody.append(tr);}
        message.textContent=data.total+" Cloud Workspace booking receipts · protected from editing or deletion in VaultSphere.";
        paging.textContent="Page "+(page+1)+" of "+Math.max(1,Math.ceil(data.total/data.limit));
        prev.disabled=page<=0;next.disabled=(page+1)*data.limit>=data.total;
      }catch(error){
        if(current!==seq)return;
        if(/connect.*vahan|not linked/i.test(error.message||"")){section.hidden=true;return;}
        section.hidden=false;message.textContent="Booking receipts unavailable: "+(error.message||"refresh and retry");
      }
    }
    search.oninput=()=>{clearTimeout(typing);typing=setTimeout(()=>{page=0;void load();},200);};
    void load();
  }
  document.addEventListener("vault-ready",setup);
})();