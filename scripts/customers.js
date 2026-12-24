"use strict";
async function initializeCustomers() {
  const $=id=>document.getElementById(id),form=$("automotiveCustomerForm");
  const status=$("customerAccessMessage"),editor=$("customerEditor"),register=$("customerRegister");
  if(!form||!register||!window.VaultMasters?.automotiveEnabled)return;
  if(!VaultMasters.automotiveEnabled()){
    status.textContent="Customers is available only when Settings → Organization → Business model is Automotive Industry.";
    return;
  }
  editor.hidden=false;register.hidden=false;
  const table=$("automotiveCustomersTable"),body=table.tBodies[0],preview=VaultPreview.mount(table);
  const addresses=["doorNumber","street","area","landmark","village","city","district","state","pincode","country"];
  const main=["name","phone","email","gstin","model","variant","chassisNumber","notes"];
  const moneyDate=value=>value?new Date(new Date(value).getTime()+19800000).toISOString().slice(0,10):"";
  const text=(value)=>String(value??"").trim();
  const button=$("saveAutomotiveCustomer"),clear=$("resetAutomotiveCustomer"),formStatus=$("customerFormStatus");
  let rows=[],editing=null,busy=false;
  const reset=()=>{
    form.reset();editing=null;button.textContent="Save customer";$("customerEditorTitle").textContent="Create new customer";formStatus.textContent="";
  };
  clear.onclick=reset;
  if(!VaultCloud.can("masters")){
    form.querySelectorAll("input,button").forEach(control=>control.disabled=true);
    formStatus.textContent="Your role can view customers but cannot create or edit them.";
  }
  function addCell(tr,value,cls){
    const td=document.createElement("td");if(cls)td.className=cls;td.textContent=value||"—";tr.append(td);return td;
  }
  function edit(row){
    if(!VaultCloud.can("masters"))return;
    editing=row.id;
    for(const key of main)form.elements.namedItem(key).value=text(row[key]);
    for(const key of addresses)form.elements.namedItem(key).value=text(row.address?.[key]);
    $("customerEditorTitle").textContent="Edit "+row.code+" · "+row.name;
    button.textContent="Save changes";
    formStatus.textContent="Permanent account identity "+row.accountLabel+" will be preserved.";
    editor.scrollIntoView({behavior:"smooth",block:"start"});
    form.elements.namedItem("name").focus();
  }
  function render(){
    const from=$("customerCreatedFrom").value,to=$("customerCreatedTo").value;
    if(from&&to&&from>to){status.textContent="Created-from date must be before created-to date.";return;}
    body.replaceChildren();
    const visible=rows.filter(r=>{const d=moneyDate(r.createdAt);return(!from||d>=from)&&(!to||d<=to);});
    visible.forEach((r,i)=>{
      const tr=document.createElement("tr");
      addCell(tr,String(i+1),"preview-number").setAttribute("data-preview-number","");
      for(const value of [r.code,r.name,r.phone,r.email,r.gstin,r.model,r.variant,r.chassisNumber,r.address?.city,r.address?.district,r.address?.state,r.address?.pincode,moneyDate(r.createdAt)])addCell(tr,value);
      const actions=document.createElement("td");actions.setAttribute("data-export-ignore","");
      if(VaultCloud.can("masters")){
        const editButton=document.createElement("button");editButton.type="button";editButton.textContent="Edit";
        editButton.setAttribute("aria-label","Edit "+r.name);editButton.onclick=()=>edit(r);actions.append(editButton);
      }else actions.textContent="Read-only";
      tr.append(actions);body.append(tr);
    });
    $("automotiveCustomerCount").textContent=String(visible.length);
    status.textContent=visible.length+" of "+rows.length+" customers · Protected Customers master · Select "+(rows[0]?.accountLabel||"a customer account")+" on the Home page to record payments.";
    preview.capture();
  }
  async function load(){
    const result=await VaultCloud.automotiveCustomers();
    rows=result.rows||[];render();
  }
  for(const id of ["customerCreatedFrom","customerCreatedTo"])$(id).addEventListener("change",render);
  $("customerClearDates").onclick=()=>{$("customerCreatedFrom").value="";$("customerCreatedTo").value="";render();};
  form.addEventListener("submit",async event=>{
    event.preventDefault();
    if(busy||!VaultCloud.can("masters"))return;
    busy=true;button.disabled=true;clear.disabled=true;formStatus.textContent="Saving customer…";
    const payload={};
    for(const key of main)payload[key]=text(form.elements.namedItem(key).value);
    payload.address=Object.fromEntries(addresses.map(key=>[key,text(form.elements.namedItem(key).value)]));
    try{
      if(editing)await VaultCloud.updateAutomotiveCustomer(editing,payload);
      else await VaultCloud.createAutomotiveCustomer(payload);
      reset();await Promise.all([load(),VaultMasters.refreshAutomotive()]);
      formStatus.textContent="Customer saved and available in the protected Customers master.";
    }catch(error){
      formStatus.textContent=error.message||"Unable to save customer.";
    }finally{busy=false;button.disabled=false;clear.disabled=false;}
  });
  try{await load();}catch(error){
    status.textContent="Customer register unavailable: "+(error.message||"Refresh and retry.");
  }
}
const startCustomers=()=>initializeCustomers().catch(error=>{const status=document.getElementById("customerAccessMessage");if(status)status.textContent="Unable to initialize Customers: "+error.message;console.error("Customers initialization failed",error);});
if(window.VaultCloud?.ready)startCustomers();else document.addEventListener("vault-ready",startCustomers,{once:true});
