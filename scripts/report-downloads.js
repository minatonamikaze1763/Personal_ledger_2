/* VaultSphere shared table and metric report downloads. */
(function () {
  "use strict";
  const libraries = {
    canvas: ["https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js", "html2canvas"],
    pdf: ["https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js", "jspdf"],
    zip: ["https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js", "JSZip"]
  };
  const pending = new Map();
  const tableControls = new WeakMap();
  const metrics = ".overview-grid,.audit-summary,.audit-card,.analytics-tile,.chart-card,.vault-report-summary,.summary-box,.period-analytics > .report-table-section";
  const fileName = value => (String(value || "vaultsphere-report").trim().replace(/[\\/:*?"<>|]+/g, "_").replace(/\s+/g, "-").slice(0,100) || "vaultsphere-report");
  const icons = {csv:"fa-file-csv",pdf:"fa-file-pdf",zip:"fa-file-zipper"};
  const labels = {csv:"Download CSV",pdf:"Download PDF",zip:"Download Images ZIP"};
  function load(kind) {
    const [src, global] = libraries[kind];
    if (window[global]) return Promise.resolve(window[global]);
    if (!pending.has(kind)) pending.set(kind, new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src; script.async = true;
      script.onload = () => window[global] ? resolve(window[global]) : reject(new Error(kind + " library unavailable"));
      script.onerror = () => reject(new Error("Could not load " + kind + " export library. Check your connection."));
      document.head.append(script);
    }).catch(error => { pending.delete(kind); throw error; }));
    return pending.get(kind);
  }
  async function synced() {
    if (window.VaultCloud && typeof VaultCloud.flush === "function" && !await VaultCloud.flush())
      throw new Error("Resolve the pending cloud save before downloading a report.");
  }
  function download(blob, name) {
    const url = URL.createObjectURL(blob), link = document.createElement("a");
    link.href = url; link.download = name; document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function errorNotice(error) {
    console.error("VaultSphere report download", error);
    const message = error?.message || "Please try the download again.";
    if (window.VaultDialog?.notice) await VaultDialog.notice({title:"Download unavailable",message});
    else window.alert(message);
  }
  async function capture(element) {
    const html2canvas = await load("canvas");
    return html2canvas(element, {backgroundColor:"#171714",scale:2,useCORS:true,
      width:Math.ceil(element.scrollWidth),height:Math.ceil(element.scrollHeight),
      windowWidth:Math.max(document.documentElement.clientWidth,element.scrollWidth),
      onclone(doc) {
        doc.querySelectorAll(".vault-accounting-download,.vault-metric-actions,.vault-metric-download,.vault-download-control,.preview-column-filter,.sort-indicator,[data-export-ignore]").forEach(node => node.remove());
      }
    });
  }
  async function pngBlob(canvas) {
    return new Promise((resolve,reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Image export failed.")), "image/png"));
  }
  async function captureMetric(element, name) {
    await synced();
    const image = await capture(element);
    download(await pngBlob(image), fileName(name) + ".png");
  }
  function reportTitle(element) {
    if (element.matches(".overview-grid")) return "Balance summary and Financial health";
    return element.querySelector(":scope > .vault-metric-heading > h2,:scope > .vault-metric-heading > h3,:scope > h2,:scope > h3,.audit-title h2,.accounting-metric-top,dt,.analytics-label")?.textContent.trim()
      || element.getAttribute("aria-label") || "Metric report";
  }
  function addMetricButton(element) {
    // Only the outermost metric section owns its combined PNG export.
    if (element.parentElement?.closest(metrics)) return;
    if (element.closest("#reportSection .accounting-metrics,#outstandingCards .accounting-metrics")) return;
    if (element.dataset.vaultDownloadReady === "true" || element.closest(".vault-export-sheet")) return;
    element.dataset.vaultDownloadReady = "true";
    const button = document.createElement("button");
    button.type = "button"; button.className = "vault-metric-download";
    button.title = "Download " + reportTitle(element) + " as PNG";
    button.setAttribute("aria-label", button.title);
    button.innerHTML = '<i class="fa-solid fa-download" aria-hidden="true"></i><span>PNG</span>';
    button.addEventListener("click", async event => {
      event.preventDefault(); event.stopPropagation(); button.disabled = true;
      try { await captureMetric(element, reportTitle(element)); } catch (error) { await errorNotice(error); }
      finally { button.disabled = false; }
    });
    const actions = document.createElement("div");
    actions.className = "vault-metric-actions";
    actions.append(button);
    const heading = element.matches(".overview-grid")
      ? element.querySelector(".summary-container > h2")
      : element.querySelector(":scope > h2,:scope > h3,:scope > h4,.audit-title h2,:scope > .analytics-label,:scope > dt,:scope > span:first-child");
    if (heading) {
      const row = document.createElement("div");
      row.className = "vault-metric-heading";
      heading.before(row);
      row.append(heading, actions);
    } else {
      element.classList.add("vault-metric-no-heading");
      element.prepend(actions);
    }
  }
  function syncAccountingDownload() {
    const section = document.getElementById("reportSection");
    const heading = section?.querySelector("#heading");
    const header = section?.querySelector(".section-header");
    if (!heading || !header) return;
    const getTarget = () => {
      const outstanding = document.getElementById("outstandingCards");
      return outstanding && !outstanding.hidden && outstanding.querySelector(".accounting-metrics")
        ? outstanding : section.querySelector("#summary .accounting-metrics")?.parentElement;
    };
    let button = header.querySelector(".vault-accounting-download");
    if (!button) {
      button = document.createElement("button");
      button.type = "button";
      button.className = "report-btn vault-accounting-download";
      button.innerHTML = '<i class="fa-solid fa-download" aria-hidden="true"></i> Download PNG';
      button.addEventListener("click", async () => {
        const target = getTarget();
        if (!target) return;
        button.disabled = true;
        try { await captureMetric(target, heading.textContent.trim()); }
        catch (error) { await errorNotice(error); }
        finally { button.disabled = false; }
      });
      (header.querySelector(".accounting-actions") || header).append(button);
    }
    button.hidden = !getTarget();
  }
  function scanMetrics(root = document) {
    // Reconcile previously mounted controls if a report is dynamically regrouped.
    document.querySelectorAll(metrics).forEach(element => {
      if (!element.parentElement?.closest(metrics) && !element.closest("#reportSection .accounting-metrics,#outstandingCards .accounting-metrics")) return;
      if (element.dataset.vaultDownloadReady !== "true") return;
      element.querySelectorAll(".vault-metric-actions").forEach(actions => {
        if (actions.closest(metrics) !== element) return;
        const row = actions.parentElement;
        actions.remove();
        if (row.classList.contains("vault-metric-heading")) row.replaceWith(...row.childNodes);
      });
      element.classList.remove("vault-metric-no-heading");
      delete element.dataset.vaultDownloadReady;
    });
    if (root.nodeType === 1 && root.matches?.(metrics)) addMetricButton(root);
    root.querySelectorAll?.(metrics).forEach(addMetricButton);
    syncAccountingDownload();
  }
  function installMetricObserver() {
    if (!document.body) return;
    scanMetrics();
    let scheduled = false;
    new MutationObserver(records => {
      if (!records.some(record => [...record.addedNodes].some(node =>
        node.nodeType === 1 && !node.classList.contains("vault-metric-download") && !node.classList.contains("vault-metric-actions")))) return;
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => { scheduled = false; scanMetrics(); });
    }).observe(document.body,{subtree:true,childList:true});
  }
  function exportCells(row) {
    return Array.from(row.cells).filter(cell => !cell.classList.contains("actions") && !cell.hasAttribute("data-export-ignore"))
      .map(cell => {
        const clone = cell.cloneNode(true);
        clone.querySelectorAll(".sort-indicator,.preview-column-filter,.vault-metric-download,button").forEach(el => el.remove());
        return clone.textContent.trim() === "—" ? "" : clone.textContent.trim();
      });
  }
  function csvCell(value) {
    let text = String(value ?? "");
    if (/^[\s]*[=+@-]/.test(text) && !/^[\s]*[+-]?(?:\d+(?:\.\d*)?|\.\d+)[\s]*$/.test(text))
      text = "'" + text;
    return '"' + text.replace(/"/g,'""') + '"';
  }
  function safeTransactionIds(rows) {
    // Preserve the existing safety check for asynchronously assigned transaction numbers.
    if (rows.some(row => Array.from(row.querySelectorAll("[data-transaction-key]"))
      .some(cell => !/^TRAN\d{7,}$/.test(cell.textContent.trim()))))
      throw new Error("Transaction IDs are pending sync. Try again after NDC Cloud saves.");
  }
  async function reportRows(table) {
    const rows = await (window.VaultPreview?.exportRows(table) ?? Array.from(table.tBodies[0]?.rows || []));
    safeTransactionIds(rows);
    if (!rows.length) throw new Error("There are no matching report records to export.");
    return rows;
  }
  function rowsFor(table, rows) {
    const header = table.tHead?.rows[0];
    if (!header) throw new Error("Report header is missing.");
    const footers = window.VaultPreview?.footerRows(table) || Array.from(table.tFoot?.rows || []);
    return {header:exportCells(header), rows:rows.map(exportCells),footers:footers.map(exportCells)};
  }
  function csv(table, rows, name) {
    const {header,rows:values,footers} = rowsFor(table,rows);
    const content = [header,...values,...footers].map(cells => cells.map(csvCell).join(",")).join("\r\n");
    download(new Blob(["\uFEFF",content],{type:"text/csv;charset=utf-8"}), fileName(name) + ".csv");
  }
  function pageSheet(table, rows, name, page, total, last) {
    const sheet = document.createElement("section");sheet.className = "vault-export-sheet";
    sheet.setAttribute("aria-hidden","true");
    const heading = document.createElement("h2");heading.textContent = name;
    const sub = document.createElement("p");sub.textContent = "VaultSphere · Page " + page + " of " + total;
    sheet.append(heading,sub);
    const exported = document.createElement("table");
    const head = exported.createTHead().insertRow();
    const originals = Array.from(table.tHead?.rows[0]?.cells || []);
    originals.filter(c => !c.hasAttribute("data-export-ignore") && !c.classList.contains("actions")).forEach(c => {
      const th = document.createElement("th");th.textContent = exportCells({cells:[c]})[0] || "";head.append(th);
    });
    const body=exported.createTBody();
    rows.forEach(row => {
      const tr=body.insertRow();
      exportCells(row).forEach(value => { tr.insertCell().textContent=value; });
    });
    if (last) {
      const originalsFoot = window.VaultPreview?.footerRows(table) || Array.from(table.tFoot?.rows || []);
      originalsFoot.forEach(row => {
        const tr = exported.createTFoot().insertRow();
        exportCells(row).forEach(value => { tr.insertCell().textContent=value; });
      });
    }
    sheet.append(exported);
    document.body.append(sheet);
    return sheet;
  }
  async function pageCanvases(table, rows, name, pageSize, onPage) {
    const size=pageSize==="all" ? Math.max(1,rows.length) : Math.max(1,Number(pageSize)||10);
    const total=Math.max(1,Math.ceil(rows.length/size));
    for(let index=0;index<total;index++) {
      const sheet=pageSheet(table,rows.slice(index*size,(index+1)*size),name,index+1,total,index===total-1);
      try { await onPage(await capture(sheet),index+1,total); }
      finally { sheet.remove(); }
    }
  }
  function pdfChunks(canvas, pdf, firstPage = false) {
    const pageW=pdf.internal.pageSize.getWidth(),pageH=pdf.internal.pageSize.getHeight();
    const maxWidth=pageW-16,maxHeight=pageH-16,scale=maxWidth/canvas.width;
    const pixels=Math.max(1,Math.floor(maxHeight/scale));
    let y=0,firstChunk=true;
    while(y<canvas.height) {
      const height=Math.min(pixels,canvas.height-y);
      const part=document.createElement("canvas");
      part.width=canvas.width;part.height=height;
      part.getContext("2d").drawImage(canvas,0,y,canvas.width,height,0,0,canvas.width,height);
      if (!firstPage || !firstChunk) pdf.addPage();
      firstChunk=false;
      pdf.addImage(part.toDataURL("image/png"),"PNG",8,8,maxWidth,height*scale);
      y+=height;
    }
  }
  async function runTable(table,name,format,pageSize,originalCsv) {
    await synced();
    if (format==="csv" && originalCsv && table.id==="ledgerTransactionTable") { originalCsv.click(); return; }
    const rows=await reportRows(table);
    if (format==="csv") { if(originalCsv)originalCsv.click();else csv(table,rows,name); return; }
    if(format==="pdf") {
      const jspdf=await load("pdf");
      const pdf=new jspdf.jsPDF({orientation:"landscape",unit:"mm",format:"a4"});
      let first=true;
      await pageCanvases(table,rows,name,pageSize,async image => { pdfChunks(image,pdf,first); first=false; });
      pdf.save(fileName(name)+".pdf");
      return;
    }
    if(format==="zip") {
      const JSZip=await load("zip"),zip=new JSZip();
      await pageCanvases(table,rows,name,pageSize,async (image,index,total) =>
        zip.file(fileName(name)+"-page-"+String(index).padStart(String(total).length,"0")+".png",await pngBlob(image)));
      download(await zip.generateAsync({type:"blob"}),fileName(name)+"-pages.zip");
    }
  }
  function mountTable(table,{toolbar,heading,pageSize,originalCsv}={}) {
    if (!table || tableControls.has(table)) return;
    const parent=toolbar || table.closest(".table-scroll,.table-wrapper")?.previousElementSibling;
    if (!parent) return;
    const reportName=() => table.closest("section")?.querySelector("h2,h3")?.textContent.trim()
      || document.querySelector(".page-header h1")?.textContent.trim() || table.id || "Transaction report";
    const wrap=document.createElement("div");wrap.className="vault-download-control";
    const main=document.createElement("button");main.type="button";main.className="vault-download-main report-btn";
    const toggle=document.createElement("button");toggle.type="button";toggle.className="vault-download-toggle report-btn";
    toggle.setAttribute("aria-label","Select download format");toggle.setAttribute("aria-haspopup","true");
    toggle.setAttribute("aria-expanded","false");
    toggle.innerHTML='<i class="fa-solid fa-chevron-down" aria-hidden="true"></i>';
    const menu=document.createElement("div");menu.className="vault-download-menu";menu.hidden=true;
    let selected="pdf";
    const options={};
    function update() {
      main.innerHTML='<i class="fa-solid '+icons[selected]+'" aria-hidden="true"></i> '+labels[selected];
      main.title="Download " + reportName() + " as " + selected.toUpperCase();
      Object.entries(options).forEach(([format,button])=>button.setAttribute("aria-checked",String(selected===format)));
    }
    function close() {menu.hidden=true;toggle.setAttribute("aria-expanded","false");}
    for(const [format,label] of Object.entries(labels)) {
      const option=document.createElement("button");option.type="button";
      option.setAttribute("role","menuitemradio");option.className="vault-download-option";
      option.innerHTML='<i class="fa-solid '+icons[format]+'" aria-hidden="true"></i> '+label;
      option.addEventListener("click",()=>{selected=format;update();close();main.focus();});
      menu.append(option);options[format]=option;
    }
    toggle.addEventListener("click",()=>{menu.hidden=!menu.hidden;toggle.setAttribute("aria-expanded",String(!menu.hidden));});
    document.addEventListener("pointerdown",event=>{if(!wrap.contains(event.target))close();});
    wrap.addEventListener("keydown",event=>{if(event.key==="Escape"){close();toggle.focus();}});
    main.addEventListener("click",async()=> {
      main.disabled=true;toggle.disabled=true;
      try {await runTable(table,reportName(),selected,pageSize?.() ?? 10,originalCsv);}
      catch(error){await errorNotice(error);}
      finally{main.disabled=false;toggle.disabled=false;}
    });
    wrap.append(main,toggle,menu);parent.append(wrap);update();
    if(originalCsv) originalCsv.hidden=true;
    tableControls.set(table,wrap);
  }
  window.VaultDownloads={mountTable,scanMetrics,downloadMetric:captureMetric,runTable};
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",installMetricObserver);
  else installMetricObserver();
})();

