"use strict";
// Shared responsive navigation. Preserve native links and cloud-save interception.
(function () {
  function initializeNavigation() {
    const toggle = document.getElementById("hamburger");
    const nav = document.getElementById("vaultNavigation");
    const shell = document.querySelector(".vault-shell");
    if (!toggle || !nav || !shell) return;
    // Canonical routes; static links remain a no-JS fallback.
    const list = document.getElementById("navLinks");
    const script = Array.from(document.scripts).find(s => /\/scripts\/navigation\.js(?:\?|$)/.test(s.src));
    if (list && script) {
      const root = new URL("../", script.src);
      const automotive=()=>{
        if(!window.VaultCloud?.ready)return false;
        try{const p=JSON.parse(VaultCloud.storage.getItem("vaultSettings")||"{}").profile?.value;
          return p?.type==="organization"&&p.businessModel==="automotive";}catch{return false;}
      };
      const routes=[["index.html","fa-solid fa-house","Home"],["Routes/accounts.html","fa-solid fa-address-book","Accounts"],["Routes/accounting.html","fa-solid fa-calculator","Accounting"],["Routes/masters.html","fa-solid fa-sitemap","Masters"],["Routes/transfer.html","fa-solid fa-right-left","Transfers"],["Routes/reports.html","fa-solid fa-chart-column","Reports"],["Routes/settings.html","fa-solid fa-gear","Settings"],["Routes/docs.html","fa-solid fa-book-open","Help"]];
      const renderLinks=()=>{
        const filtered=routes.slice();
        if(automotive())filtered.splice(2,0,["Routes/customers.html","fa-solid fa-users","Customers"]);
        list.replaceChildren(...filtered.map(([path,iconClass,label])=>{
          const li=document.createElement("li"),link=document.createElement("a");
          link.href=new URL(path,root).href;
          if(new URL(link.href).pathname===location.pathname.replace(/\/$/,"/index.html")){
            link.classList.add("active");link.setAttribute("aria-current","page");
          }
          const icon=document.createElement("i");icon.className=iconClass;icon.setAttribute("aria-hidden","true");
          const span=document.createElement("span");span.textContent=label;link.append(icon,span);li.append(link);return li;
        }));
      };
      renderLinks();
      document.addEventListener("vault-ready",renderLinks);
      document.addEventListener("vault-business-model-changed",renderLinks);
    }
    // Priority navigation: keep the largest fitting prefix of native links.
    if(!list)return;
    const more=document.createElement("li"),button=document.createElement("button"),menu=document.createElement("ul");
    more.className="vault-more";button.type="button";button.className="vault-more-button";button.innerHTML='More <i class="fa-solid fa-chevron-down" aria-hidden="true"></i>';
    menu.className="vault-more-menu";menu.id="vaultMoreMenu";menu.hidden=true;
    button.setAttribute("aria-controls",menu.id);button.setAttribute("aria-expanded","false");
    more.append(button,menu);toggle.hidden=true;
    const style=document.createElement("style");
    style.textContent=`
.vault-shell .vault-shell-inner{grid-template-columns:auto minmax(0,1fr) auto;padding:10px var(--workspace-gutter);gap:12px}
.vault-shell .vault-navigation{display:block;grid-column:2;grid-row:1;min-width:0}
.vault-shell .vault-shell-actions{grid-column:3;grid-row:1}
.vault-shell .hamburger{display:none!important}
.vault-shell .nav-links{display:flex;flex-wrap:nowrap;justify-content:flex-start;gap:4px;overflow:visible}
.vault-shell .nav-links>li{flex:none}
.vault-shell .nav-links a{white-space:nowrap}
.vault-more{position:relative}
.vault-more-button{display:flex;align-items:center;gap:7px;white-space:nowrap;background:transparent;color:var(--muted);border:0;border-radius:8px;padding:10px;font:inherit;font-size:.86rem;font-weight:600;cursor:pointer}
.vault-more-button:hover,.vault-more-button[aria-expanded=true],.vault-more.has-active .vault-more-button{background:var(--panel2);color:var(--gold2)}
.vault-more-menu{position:absolute;right:0;top:calc(100% + 8px);z-index:120;list-style:none;margin:0;padding:6px;min-width:180px;max-height:70vh;overflow:auto;background:var(--panel,#141414);border:1px solid var(--line,#444);border-radius:10px;box-shadow:0 12px 30px #0008}
.vault-more-menu[hidden]{display:none!important}
.vault-more-menu li{display:block}
.vault-more-menu a{width:100%;box-sizing:border-box;border-radius:7px}
@media(max-width:550px){.vault-shell .vault-shell-inner{grid-template-columns:minmax(0,1fr) auto;gap:8px}.vault-shell .vault-shell-actions{grid-column:2;grid-row:1}.vault-shell .vault-navigation{grid-column:1/-1;grid-row:2}}
`;
    document.head.append(style);
    const setOpen=open=>{menu.hidden=!open;button.setAttribute("aria-expanded",String(open));};
    const fit=()=>{
      const wasOpen=!menu.hidden;
      // Restore moved nodes before measuring; a profile rerender replaces the entire list.
      if(more.parentNode===list){for(const item of [...menu.children])list.insertBefore(item,more);more.remove();}
      else menu.replaceChildren();
      const items=[...list.children];
      if(!items.length){setOpen(false);return;}
      if(list.scrollWidth<=nav.clientWidth+1){setOpen(false);return;}
      list.append(more);
      while(list.scrollWidth>nav.clientWidth+1&&more.previousElementSibling){
        menu.prepend(more.previousElementSibling);
      }
      more.classList.toggle("has-active",!!menu.querySelector('[aria-current="page"]'));
      if(!menu.children.length){more.remove();setOpen(false);}else setOpen(wasOpen);
    };
    let pending=false;
    const scheduleFit=()=>{if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;fit();});};
    button.addEventListener("click",()=>setOpen(menu.hidden));
    nav.addEventListener("click",event=>{if(event.target.closest("a"))setOpen(false);});
    document.addEventListener("click",event=>{if(!more.contains(event.target))setOpen(false);});
    document.addEventListener("keydown",event=>{if(event.key==="Escape"&&!menu.hidden){setOpen(false);button.focus();}});
    window.addEventListener("resize",scheduleFit);
    document.addEventListener("vault-ready",scheduleFit);
    document.addEventListener("vault-business-model-changed",scheduleFit);
    document.fonts?.ready.then(scheduleFit);
    if(window.ResizeObserver)new ResizeObserver(scheduleFit).observe(nav);
    scheduleFit();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initializeNavigation, { once:true });
  else initializeNavigation();
})();

/* Accessible checkbox interface for all multi-select controls; native state remains the form source. */
(function(){
  const groups = new Map();
  function scan(){
    document.querySelectorAll("select[multiple]").forEach(select=>{
      if(groups.has(select)) return;
      const box=document.createElement("div");
      box.className="vault-checkbox-group";
      box.setAttribute("role","group");
      box.setAttribute("aria-label",document.querySelector('label[for="'+select.id+'"]')?.textContent || select.id);
      select.after(box);
      const originalTab=select.getAttribute("tabindex");
      select.setAttribute("tabindex","-1");
      select.setAttribute("aria-hidden","true");
      select.classList.add("vault-checkbox-source");
      const update=()=>{
        box.hidden=!select.multiple || select.style.display==="none" || select.hidden;
        const options=Array.from(select.options);
        box.replaceChildren();
        const toolbar=document.createElement("div");toolbar.className="vault-checkbox-toolbar";
        const count=document.createElement("span");
        const sync=()=>{count.textContent=options.filter(o=>o.selected).length+" selected";};
        const notify=()=>{sync();select.dispatchEvent(new Event("change",{bubbles:true}));};
        for(const [label,value] of [["Select all",true],["Clear all",false]]){
          const button=document.createElement("button");button.type="button";button.className="report-btn";button.textContent=label;
          button.addEventListener("click",()=>{options.forEach(o=>{if(!o.disabled)o.selected=value;});update();notify();});toolbar.append(button);
        }
        toolbar.append(count);box.append(toolbar);
        const list=document.createElement("div");list.className="vault-checkbox-options";
        options.forEach(o=>{
          const label=document.createElement("label"), input=document.createElement("input");
          input.type="checkbox";input.checked=o.selected;input.disabled=o.disabled||select.disabled;
          input.addEventListener("change",()=>{o.selected=input.checked;notify();});
          label.append(input,document.createTextNode(o.text));list.append(label);
        });box.append(list);sync();
      };
      const observer=new MutationObserver(update);
      observer.observe(select,{childList:true,subtree:true,attributes:true,attributeFilter:["style","multiple","disabled","hidden","selected"]});
      groups.set(select,{box,observer,originalTab});update();
    });
    for(const [select,g] of groups){
      if(!select.multiple || !select.isConnected){
        g.observer.disconnect();g.box.remove();select.classList.remove("vault-checkbox-source");select.removeAttribute("aria-hidden");
        if(g.originalTab===null)select.removeAttribute("tabindex");else select.setAttribute("tabindex",g.originalTab);
        groups.delete(select);
      }
    }
  }
  function init(){
    const style=document.createElement("style");style.textContent=`
      select.vault-checkbox-source{position:absolute!important;width:1px!important;height:1px!important;opacity:0!important;pointer-events:none!important;overflow:hidden!important;}
      .vault-checkbox-group{width:100%;min-width:0;border:1px solid currentColor;border-radius:10px;padding:12px;margin:8px 0 16px;box-sizing:border-box;}
      .vault-checkbox-group[hidden]{display:none!important;}
      .vault-checkbox-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;}
      .vault-checkbox-options{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:8px;max-height:260px;overflow:auto;}
      .vault-checkbox-options label{display:flex!important;align-items:center;gap:10px;padding:8px;overflow-wrap:anywhere;}
      .vault-checkbox-options input{width:18px!important;height:18px!important;flex:none;accent-color:#d4af37;margin:0!important;}
      #ledgerPeriodForm button[type=submit]{margin-top:16px;}
      .ledger-bulk-actions{display:flex;flex-wrap:wrap;gap:12px;margin:16px 0;}
    `;document.head.append(style);
    scan();new MutationObserver(records=>{if(records.some(r=>r.type==="attributes"&&r.target.tagName==="SELECT"||Array.from(r.addedNodes).some(n=>n.nodeType===1&&(n.matches("select")||n.querySelector("select")))))scan();}).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:["multiple"]});
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();
