"use strict";
document.addEventListener("vault-ready",()=>{
  const picker=document.getElementById("accountModuleSelect"),section=document.getElementById("unclosedCustomersSection");
  if(!picker||!section||!window.VaultMasters?.automotiveEnabled)return;
  const automotive=VaultMasters.automotiveEnabled();
  picker.closest(".customer-module-picker").hidden=!automotive;
  if(!automotive)return;
  picker.add(new Option("Unclosed customer accounts report","unclosed-customers"));
  const oldFilters=document.querySelector(".report-filter .report-filter-dropdowns"),
    oldTitle=document.querySelector(".report-filter h3"),
    oldButton=document.getElementById("generateTransactionReport"),
    oldReport=document.getElementById("transactionTable")?.closest(".report-table-section"),
    table=document.getElementById("unclosedCustomerTable"),body=table.tBodies[0],
    preview=VaultPreview.mount(table);
  const $=id=>document.getElementById(id);
  let records=[],loaded=false;
  const format=v=>new Intl.NumberFormat("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2}).format((Number(v)||0)/100);
  const date=v=>String(v||"");
  const add=(row,val)=>{
    const cell=document.createElement("td");
    cell.textContent=val===undefined||val===null||val===""?"—":String(val);row.append(cell);return cell;
  };
  function render(){
    const from=$("outstandingActivityFrom").value,to=$("outstandingActivityTo").value;
    const status=$("outstandingCustomerSummary");
    if(from&&to&&from>to){status.textContent="Choose a valid last-activity date range.";return;}
    const visible=records.filter(r=>(!from||date(r.lastTransactionAt)>=from)&&(!to||date(r.lastTransactionAt)<=to));
    body.replaceChildren();
    for(const [i,item] of visible.entries()){
      const tr=document.createElement("tr");add(tr,i+1).setAttribute("data-preview-number","");
      add(tr,item.code);add(tr,item.name);add(tr,item.phone);
      add(tr,format(item.received));add(tr,format(item.returned));
      const balance=add(tr,format(item.outstanding));balance.classList.toggle("amount-negative",item.outstanding<0);
      add(tr,item.transactionCount);add(tr,(item.ledgers||[]).join(", "));add(tr,item.lastTransactionAt);body.append(tr);
    }
    const sum=visible.reduce((n,item)=>n+item.outstanding,0);
    const counts=visible.reduce((n,item)=>n+item.transactionCount,0);
    status.textContent=visible.length+" unclosed customer accounts · "+counts+" matching Home transactions · Net unreturned balance ₹"+format(sum)+". Balances include the customer's full transaction history; dates filter only last activity.";
    preview.capture();
  }
  async function load(){
    $("outstandingCustomerSummary").textContent="Calculating customer balances across Home ledgers…";
    try{
      const result=await VaultCloud.automotiveOutstanding();
      records=result.rows||[];loaded=true;render();
    }catch(error){$("outstandingCustomerSummary").textContent="Unable to load unclosed accounts: "+(error.message||"Please retry.");}
  }
  const toolbar=section.querySelector(".customer-date-toolbar");
  const refresh=document.createElement("button");refresh.type="button";refresh.className="report-btn";refresh.textContent="Refresh balances";
  toolbar.append(refresh);refresh.onclick=()=>void load();
  for(const id of ["outstandingActivityFrom","outstandingActivityTo"])$(id).addEventListener("change",render);
  $("clearOutstandingDates").onclick=()=>{$("outstandingActivityFrom").value="";$("outstandingActivityTo").value="";render();};
  function switchModule(){
    const outstanding=picker.value==="unclosed-customers";
    for(const target of [oldFilters,oldTitle,oldButton,oldReport])if(target)target.hidden=outstanding;
    section.hidden=!outstanding;
    if(outstanding&&!loaded)void load();
  }
  picker.onchange=switchModule;
  if(new URLSearchParams(location.search).get("module")==="unclosed-customers")picker.value="unclosed-customers";
  switchModule();
});
