(function(){
"use strict";
const states=new WeakMap(), types=["image/png","image/jpeg","image/webp","application/pdf"];
const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text)node.textContent=text;return node;};
const icon=name=>{const i=el("i","fa-solid "+name);i.setAttribute("aria-hidden","true");return i;};
const button=(label,name,fn)=>{const b=el("button","attachment-button");b.type="button";b.append(icon(name),document.createTextNode(" "+label));b.addEventListener("click",fn);return b;};
function savedBlob(record){if(!record||typeof record.data!=="string")return null;const m=/^data:(image\/(?:png|jpeg|webp)|application\/pdf);base64,([A-Za-z0-9+/]+={0,2})$/.exec(record.data);if(!m)return null;try{return new Blob([Uint8Array.from(atob(m[2]),c=>c.charCodeAt(0))],{type:m[1]});}catch{return null;}}
function view(blob,name){
 const url=URL.createObjectURL(blob),d=el("dialog","vault-confirm-dialog attachment-preview");const heading=el("h2",null,"Document preview");const caption=el("p","attachment-filename",name);const actions=el("div","attachment-actions");
 const close=button("Close","fa-xmark",()=>d.close());const download=el("a","attachment-button");download.href=url;download.download=name;download.append(icon("fa-download"),document.createTextNode(" Download"));
 const open=el("a","attachment-button");open.href=url;open.target="_blank";open.rel="noopener";open.append(icon("fa-arrow-up-right-from-square"),document.createTextNode(" Open file"));
 const preview=blob.type.startsWith("image/")?el("img","attachment-full-image"):el("iframe","attachment-pdf");
 preview.src=url;if(preview.tagName==="IMG")preview.alt=name;else preview.title="PDF preview: "+name;
 actions.append(close,open,download);d.append(heading,caption,preview,actions);if(blob.type==="application/pdf")d.append(el("p","attachment-hint","If your browser cannot display PDFs here, use Open file or Download."));
 d.addEventListener("close",()=>{d.remove();URL.revokeObjectURL(url);},{once:true});document.body.append(d);d.showModal();
}
function render(input){
 const s=states.get(input);if(!s)return;if(s.url){URL.revokeObjectURL(s.url);s.url=null;}s.preview.replaceChildren();s.actions.replaceChildren();s.error.textContent="";
 let f=input.files[0];if(f&&(!types.includes(f.type)||f.size>120000)){input.value="";s.error.textContent="Choose a PNG, JPEG, WebP or PDF up to 120 KB.";f=null;}
 const blob=f||savedBlob(s.saved),name=f?.name||s.saved?.name;
 s.card.classList.toggle("has-file",!!blob);s.name.textContent=blob?name:"No attachment";s.status.textContent=blob?(f?"Ready to save":"Saved attachment")+(blob.size?" · "+(blob.size/1024).toFixed(1)+" KB":""):"Image or PDF";
 if(blob){if(blob.type.startsWith("image/")){s.url=URL.createObjectURL(blob);const img=el("img","attachment-thumbnail");img.src=s.url;img.alt="Thumbnail of "+name;s.preview.append(img);}else s.preview.append(icon("fa-file-pdf"));s.actions.append(button("Preview","fa-eye",()=>view(blob,name)));if(f)s.actions.append(button(s.saved?"Undo replacement":"Clear selection","fa-xmark",()=>{input.value="";render(input);}));}
 else s.preview.append(icon("fa-file-arrow-up"));
 s.actions.append(button(blob?"Replace":"Choose file","fa-upload",()=>input.click()));
}
function mount(input,title){
 if(!input||states.has(input))return;
 const parent=input.parentElement,card=el("div","attachment-card"),preview=el("div","attachment-thumb"),info=el("div","attachment-info"),name=el("strong","attachment-filename"),status=el("small","attachment-status"),actions=el("div","attachment-actions"),error=el("p","attachment-error");
 error.setAttribute("role","alert");info.append(el("span","attachment-title",title),name,status);const top=el("div","attachment-top");top.append(preview,info);input.classList.add("attachment-native");input.setAttribute("aria-label",title);input.tabIndex=-1;
 // Leave the real input in the DOM so existing upload/save logic remains unchanged.
 parent.insertBefore(card,input);card.append(top,actions,error,input);states.set(input,{card,preview,name,status,actions,error,saved:null,url:null});input.addEventListener("change",()=>render(input));render(input);
}
function setSaved(input,record){if(!states.has(input))return;input.value="";states.get(input).saved=record||null;render(input);}
const home=[["txn-proof","Payment proof"],["txn-bill","Bill"],["txn-invoice","Invoice"]];
function prepareHome(records=[]){for(const [id,title] of home){const input=document.getElementById(id);if(!input)continue;mount(input,title);setSaved(input,records.find(x=>x.kind===title));}}
function init(){prepareHome();const f=document.getElementById("entryForm");if(document.getElementById("txn-proof"))f?.addEventListener("reset",()=>queueMicrotask(()=>prepareHome()));}
function cleanup(root){for(const input of root.querySelectorAll("input[type=file]")){const s=states.get(input);if(s?.url)URL.revokeObjectURL(s.url);states.delete(input);}}
window.VaultAttachments={mount,setSaved,prepareHome,cleanup};if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();
