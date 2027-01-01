/* Shared NDC-style report previews. All paging/search is in memory. */
(function () {
  "use strict";
  const previews = new WeakMap();
  const PAGE_SIZES = [10, 25, 50, 100, "all"];
  const financialColumn = label => /(?:₹|\bdebit\b|\bcredit\b|\bbalance\b|\bamount\b|\breceived\b|\bshort\b|\bexcess\b|\bsettled\b|\boutstanding\b|\bwithdrawal\b|\bdeposit\b|\bexpenses?\b|\bincome\b|\bprofit\b|\bloss\b|\bnet\b|\bcost\b|\btaxable\b|\bcontribution\b|\breturned\b)/i.test(label);
  function monetaryNumber(value) {
    const raw = String(value ?? "").trim().replace(/,/g, "").replace(/₹/g, "").replace(/\s/g, "").replace(/−/g, "-");
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw)) return null;
    const n = Number(raw); return Number.isFinite(n) ? n : null;
  }
  function financialTotals(headers, records) {
    const labels = headers.map(label => String(label || "").replace(/[▲▼⇅]/g, "").trim());
    const idx = pattern => labels.findIndex(label => pattern.test(label));
    const debit = idx(/^(?:total\s+)?(?:debit|debits|debit balance|money out)(?:\s*\(.*\))?$/i);
    const credit = idx(/^(?:total\s+)?(?:credit|credits|credit balance|money in)(?:\s*\(.*\))?$/i);
    const closing = idx(/^(?:final|closing|running)\s+balance(?:\s*\(.*\))?$/i);
    const type = idx(/^type$/i), amount = idx(/^amount(?:\s*\(.*\))?$/i);
    const get = (row, index) => monetaryNumber(row.values[index]);
    let totalDebit = 0, totalCredit = 0;
    if (debit >= 0 || credit >= 0) for (const row of records) {
      totalDebit += debit >= 0 ? Math.abs(get(row, debit) || 0) : 0;
      totalCredit += credit >= 0 ? Math.abs(get(row, credit) || 0) : 0;
    } else if (type >= 0 && amount >= 0) for (const row of records) {
      const n = get(row, amount); if (n === null) continue;
      const direction = String(row.values[type] || "").toLowerCase();
      if (/^(?:income|credit|received|deposit|in)$/.test(direction)) totalCredit += n;
      if (/^(?:expense|debit|paid|withdrawal|out)$/.test(direction)) totalDebit += n;
    }
    const hasMovements = debit >= 0 || credit >= 0 || (type >= 0 && amount >= 0);
    const money = value => "₹" + value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const result = [];
    if (hasMovements) {
      result.push({label:"Total credits",value:money(totalCredit),columnIndex:credit>=0?credit:null});
      result.push({label:"Total debits",value:money(totalDebit),columnIndex:debit>=0?debit:null});
    }
    if (closing >= 0) {
      // Running balances must never be summed over rows or pages.
      const dated = idx(/^date(?:\s*\(.*\))?$|^payment date$|^transaction date$/i);
      const ordered = records.filter(row => get(row, closing) !== null).slice();
      if (dated >= 0) ordered.sort((a,b) => String(a.values[dated]).localeCompare(String(b.values[dated])) || a.order - b.order);
      const last = ordered.at(-1);
      if (last) result.push({label:"Final closing balance",value:money(get(last,closing)),columnIndex:closing});
    } else if (hasMovements) {
      result.push({label:"Net movement",value:money(totalCredit-totalDebit),columnIndex:amount>=0?amount:null});
    }
    const skip = new Set([debit,credit,closing,type]);
    if (hasMovements) skip.add(amount);
    for (let i=0;i<labels.length;i++) {
      if (skip.has(i) || !financialColumn(labels[i])) continue;
      const values = records.map(row => get(row,i)).filter(n => n !== null);
      if (!values.length) continue;
      result.push({label:"Total "+labels[i].replace(/\s*\(.*\)/,""),value:money(values.reduce((n,v)=>n+v,0)),columnIndex:i});
    }
    return result;
  }
  let activeMenu = null, owner = null;
  function closeMenu(restoreFocus = false) {
    if (!activeMenu) return;
    activeMenu.remove();
    owner.setAttribute("aria-expanded", "false");
    if (restoreFocus && owner.isConnected) owner.focus();
    activeMenu = owner = null;
  }
  document.addEventListener("click", e => {
    if (activeMenu && !activeMenu.contains(e.target) && !owner.contains(e.target)) closeMenu();
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && activeMenu) { e.preventDefault(); closeMenu(true); }
  });
  window.addEventListener("resize", () => closeMenu());
  window.addEventListener("scroll", e => { if (activeMenu && !activeMenu.contains(e.target)) closeMenu(); }, true);
  function actionCell(row, actions) {
    let cell = row.querySelector(".actions");
    if (!cell) { cell = row.insertCell(); cell.className = "actions"; }
    cell.replaceChildren();
    if (!actions.length) { cell.textContent = "—"; return; }
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "preview-menu-trigger";
    trigger.setAttribute("aria-label", "Row actions");
    trigger.setAttribute("aria-expanded", "false");
    trigger.innerHTML = '<i class="fa-solid fa-ellipsis" aria-hidden="true"></i>';
    cell.append(trigger);
    trigger.addEventListener("click", () => {
      const alreadyOpen = owner === trigger;
      closeMenu();
      if (alreadyOpen) return;
      const menu = document.createElement("div");
      menu.className = "preview-action-menu";
      menu.setAttribute("role", "group");
      menu.setAttribute("aria-label", "Row actions");
      for (const action of actions) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = action.danger ? "preview-action-danger" : "";
        const icon = document.createElement("i");
        icon.className = "fa-solid " + action.icon;
        icon.setAttribute("aria-hidden", "true");
        button.append(icon, document.createTextNode(action.label));
        button.addEventListener("click", () => { closeMenu(true); action.run(); });
        menu.append(button);
      }
      document.body.append(menu);
      activeMenu = menu; owner = trigger;
      trigger.setAttribute("aria-expanded", "true");
      const r = trigger.getBoundingClientRect(), m = menu.getBoundingClientRect();
      menu.style.left = Math.max(8, Math.min(r.right - m.width, window.innerWidth - m.width - 8)) + "px";
      menu.style.top = Math.max(8, r.bottom + m.height + 8 <= window.innerHeight ? r.bottom + 4 : r.top - m.height - 4) + "px";
      menu.querySelector("button").focus();
    });
  }
  function details(fields) {
    const dialog = document.createElement("dialog");
    dialog.className = "preview-dialog";
    const title = document.createElement("h2"); title.textContent = "Transaction details";
    const list = document.createElement("dl");
    fields.forEach(([label, value]) => {
      const term = document.createElement("dt"), definition = document.createElement("dd");
      term.textContent = label; definition.textContent = String(value ?? "—");
      list.append(term, definition);
    });
    const close = document.createElement("button"); close.type = "button"; close.textContent = "Close";
    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => dialog.remove(), { once: true });
    dialog.append(title, list, close); document.body.append(dialog); dialog.showModal();
  }
  async function openLedger(name, id, action = "edit") {
    if (!await VaultCloud.flush()) return;
    // Tab-scoped, one-time navigation intent: no ledger data in the URL.
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(name));
    const ledgerKey = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
    sessionStorage.setItem("vault-report-target", JSON.stringify({ ledgerKey, id, action }));
    location.assign("../index.html");
  }
  function printAction(ledger, tx) {
    return { label: "Print transaction", icon: "fa-print", run: () => VaultReceipt.open(ledger, tx) };
  }
  function transactionActions(ledger, tx) {
    if (tx?.accountingSource) {
      const isHomePage = location.pathname.endsWith("index.html") || location.pathname.endsWith("/");
      const projectedId = tx.id; // e.g., "accounting:journalId:lineIndex"
      const transactionId = VaultCloud.transactionId(tx);
      return [
        {label:"View accounting posting",icon:"fa-eye",run:()=>details([
          ["Transaction ID",transactionId||"Pending sync"],
          ["Ledger",ledger],["Date",tx.date],["Branch",window.VaultMasters?.branchLabel(tx.branch)||tx.branch||"HO"],
          ["Account",tx.account],["Direction",tx.type==="income"?"Debit to bank/cash (received)":"Credit from bank/cash (paid)"],
          ["Amount",Number(tx.amount).toFixed(2)],["Description",tx.desc],
          ["Finance",tx.financeAccount||"—"],["Customer",(()=>{const c=window.VaultMasters?.linkedCustomers().find(c=>c.id===tx.customerAccount);return c?c.id+" – "+c.name:tx.customerAccount||"—";})()],
          ["Bank UTR",tx.utr||"—"],["Recorded by",tx.entryByUser||"—"],
          ["Source","Accounting journal · read-only projection; no duplicate ledger transaction"]
        ])},
        {label:"Open accounting journal",icon:"fa-book",run:()=>location.assign((location.pathname.includes("/Routes/")?"accounting.html":"Routes/accounting.html")+"?module=journal&query="+encodeURIComponent(tx.accountingJournalId))},
        ...(VaultCloud.can("editTransactions") ? [{
          label: "Edit transaction",
          icon: "fa-pen",
          run: () => {
            if (isHomePage) {
              // On Home page: accounting journal entries are read-only
              VaultDialog.notice({ title: "Edit not available", message: "Accounting journal entries cannot be edited from the home ledger. Use the Accounting workspace to modify journal vouchers." });
            } else {
              // From reports: navigate to Home with edit action
              openLedger(ledger, projectedId, "edit");
            }
          }
        }] : []),
        ...(VaultCloud.can("deleteTransactions") ? [{
          label: tx.accountingKind === "receivable" || tx.accountingKind === "payable" ? "Delete receivable/payable" : "Delete transaction",
          icon: "fa-trash",
          danger: true,
          run: async () => {
            if (isHomePage && transactionId) {
              // On Home page: invoke local delete handler directly with projected identity
              const deleteHandler = window.deleteEntry || (window.VaultPreview && window.VaultPreview.deleteEntry);
              if (deleteHandler) {
                deleteHandler(projectedId, tx.desc);
              } else {
                // Fallback: store full identity for vault-ready handler
                const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ledger));
                const ledgerKey = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
                sessionStorage.setItem("vault-report-target", JSON.stringify({
                  ledgerKey,
                  id: projectedId,
                  action: "delete",
                  accountingSource: true,
                  accountingJournalId: tx.accountingJournalId,
                  accountingLine: tx.accountingLine,
                  transactionId: transactionId
                }));
                location.assign("../index.html");
              }
            } else if (transactionId) {
              // From reports: navigate to Home with full identity
              const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ledger));
              const ledgerKey = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
              sessionStorage.setItem("vault-report-target", JSON.stringify({
                ledgerKey,
                id: projectedId,
                action: "delete",
                accountingSource: true,
                accountingJournalId: tx.accountingJournalId,
                accountingLine: tx.accountingLine,
                transactionId: transactionId
              }));
              location.assign("../index.html");
            } else if (tx.accountingJournalId && (tx.accountingKind === "receivable" || tx.accountingKind === "payable")) {
              // Receivable/payable deletion without transactionId - use journalId directly
              const confirmed = await VaultDialog.confirm({
                title: "Delete receivable/payable?",
                message: "This will permanently delete the receivable or payable journal voucher and all associated accounting postings. This action cannot be undone.",
                detail: tx.accountingRef + " · " + (tx.desc || ""),
                confirmLabel: "Delete permanently",
                variant: "danger",
                icon: "fa-trash"
              });
              if (confirmed) {
                const table = document.querySelector("#resultsTable");
                VaultCloud.setTableLoading(table, true, "Deleting receivable/payable…");
                try {
                  await VaultCloud.deleteJournal(tx.accountingJournalId);
                  // Refresh the report
                  if (typeof generateReport === "function") await generateReport();
                } catch (error) {
                  await VaultDialog.notice({ title: "Deletion failed", message: error.message });
                } finally {
                  VaultCloud.setTableLoading(table, false);
                }
              }
            } else {
              VaultDialog.notice({ title: "Invalid transaction ID", message: "This transaction does not have a valid public ID. Please sync with NDC Cloud before deleting." });
            }
          }
        }] : [])
      ];
    }
    return [
      { label: "View details", icon: "fa-eye", run: () => details([
        ["Transaction ID", VaultCloud.transactionId(tx) || "Pending"], ["Ledger", ledger],
        ["Date", tx.date],["Branch",window.VaultMasters?.branchLabel(tx.branch)||tx.branch||"HO"], ["Account", tx.account], ["Type", tx.type], ["Amount", Number(tx.amount || 0).toFixed(2)],
        ["Description", tx.desc], ["UPI transaction ID",tx.upiId||"—"], ["Bank UTR",tx.utr||"—"], ["Custom reference",tx.customReference||"—"], ["Tags",(tx.tags||[]).join(", ")||"—"], ["Entry by user", VaultCloud.entryByUser(tx) || "Pending sync"], ...(tx.transactionType === "linked-transaction" ? [["From", tx.transferredFrom], ["To", tx.transferredTo]] : [])
      ]) },
      ...(tx.attachments||[]).map(proof=>({label:"Download "+proof.kind,icon:"fa-download",run:()=>{const a=document.createElement("a");a.href=proof.data;a.download=proof.name;a.click();}})),
      printAction(ledger, tx),
      {label:"View edit history",icon:"fa-clock-rotate-left",run:()=>VaultCloud.showHistory(VaultCloud.transactionId(tx))},
      ...(VaultCloud.can("editTransactions") ? [{ label: "Edit transaction", icon: "fa-pen", run: () => openLedger(ledger, tx.id) }] : []),
      ...(VaultCloud.can("deleteTransactions") ? [{ label: "Delete transaction", icon: "fa-trash", danger: true, run: () => openLedger(ledger, tx.id, "delete") }] : [])
    ];
  }
  function ledgerActions(name) {
    return [{ label: "Open ledger", icon: "fa-arrow-up-right-from-square", run: () => openLedger(name) }];
  }
  function mount(table, { search = true } = {}) {
    if (previews.has(table)) return previews.get(table);
    const body = table.tBodies[0], wrapper = table.parentElement;
    const toolbar = document.createElement("div");
    toolbar.className = "preview-toolbar";
    const heading = document.createElement("div"); heading.className = "preview-heading";
    heading.innerHTML = '<strong>Report preview</strong><span>10 records per page</span>';
    toolbar.append(heading);
    const input = document.createElement("input");
    input.type = "search"; input.placeholder = "Search records…"; input.setAttribute("aria-label", "Search report records");
    if (search) toolbar.append(input);
    const clear = document.createElement("button"); clear.type = "button"; clear.className = "report-btn"; clear.textContent = "Clear table filters";
    toolbar.append(clear);
    if (table.tFoot) heading.querySelector("span").textContent = "10 records per page · Totals for the generated report";
    const existingExport = ({results:"export",ledgerTransactionTable:"exportLedgerTransactions",transactionTable:"exportAccountTransactions"})[table.id];
    const exportButton = existingExport && document.getElementById(existingExport);
    wrapper.before(toolbar);
    const footer = document.createElement("div");
    footer.className = "preview-pagination";
    const status = document.createElement("span"); status.setAttribute("aria-live", "polite");
    const controls = document.createElement("div");
    const previous = document.createElement("button"); previous.type = "button"; previous.textContent = "Previous";
    const next = document.createElement("button"); next.type = "button"; next.textContent = "Next";
    const pageLabel = document.createElement("span");
    const pageSizeLabel = document.createElement("label");
    pageSizeLabel.className = "preview-page-size";
    pageSizeLabel.textContent = "Show";
    const pageSizeSelect = document.createElement("select");
    pageSizeSelect.setAttribute("aria-label","Entries per page");
    for(const size of PAGE_SIZES)pageSizeSelect.add(new Option(size==="all"?"All":String(size),String(size)));
    pageSizeLabel.append(pageSizeSelect,document.createTextNode("entries"));
    controls.append(pageSizeLabel,previous,pageLabel,next); footer.append(status, controls); wrapper.after(footer);
    table.classList.add("workspace-preview-table");
    window.VaultDownloads?.mountTable(table, {
      toolbar,
      pageSize: () => pageSize,
      originalCsv: exportButton || null
    });
    let cache = [], matched = [], page = 1, pageSize = 10;
    const sourceOrder=new Map();
    function updateTotals(){
      const headerCells=Array.from(table.tHead?.rows[0]?.cells||[]);
      const labels=headerCells.map(h=>{const copy=h.cloneNode(true);copy.querySelectorAll(".sort-indicator, .preview-column-filter").forEach(e=>e.remove());return copy.textContent.trim();});
      const records=matched.map(row=>({order:sourceOrder.get(row)||0,values:Array.from(row.cells).map(cell=>cell.textContent.trim())}));
      const totals=financialTotals(labels,records);
      let foot=table.tFoot, tr=foot?.querySelector('tr[data-vault-totals="true"]');
      // Preserve authored financial statement footers only when they are genuine totals.
      if(foot&&Array.from(foot.rows).some(row=>row.dataset.vaultTotals!=="true"&&row.cells.length&&/^(?:totals?|final balance|closing balance|grand total)/i.test(row.cells[0].textContent.trim())))return;
      if(!totals.length){tr?.remove();return;}
      if(!foot)foot=table.createTFoot();
      if(!tr){tr=foot.insertRow();tr.dataset.vaultTotals="true";tr.className="preview-totals-row";}
      tr.replaceChildren();
      const byColumn=new Map(totals.filter(v=>v.columnIndex!==null&&v.columnIndex!==undefined).map(v=>[v.columnIndex,v]));
      const extras=totals.filter(v=>v.columnIndex===null||v.columnIndex===undefined||(v.columnIndex===0&&v.label==="Net movement"));
      headerCells.forEach((header,index)=>{
        const cell=tr.insertCell();cell.className="preview-total-cell";
        if(index===headerCells.length-1&&header.hasAttribute("data-export-ignore")){cell.setAttribute("data-export-ignore","");return;}
        const value=byColumn.get(index);
        if(index===0){
          const label=document.createElement("strong");label.className="preview-total-heading";label.textContent="TOTALS · "+matched.length+" records";
          cell.append(label);
          if(extras.length){
            const wrap=document.createElement("div");wrap.className="preview-total-tags";
            extras.forEach(item=>{const chip=document.createElement("span");chip.className="preview-total-tag";chip.textContent=item.label+": "+item.value;wrap.append(chip);});
            cell.append(wrap);
          }
        }
        if(value){
          const number=document.createElement("strong");number.className="preview-total-number";number.textContent=value.value;
          number.title=value.label;cell.append(number);
        }
        if(!cell.childNodes.length)cell.textContent="—";
      });
    }
    let sortIndex = -1, sortDirection = 1;
    let signature = "", indicators = [], filterButtons = [];
    const columnFilters = new Map();
    let openFilter = null;
    function closeColumnFilter(restoreFocus = false) {
      if (!openFilter) return;
      const { panel, trigger } = openFilter;
      panel.remove();
      openFilter = null;
      if (restoreFocus && trigger.isConnected) trigger.focus();
    }
    function columnValues(index) {
      return [...new Set(cache.filter(row => row.dataset.previewPinned !== "true")
        .map(row => row.cells[index]?.textContent.trim() || ""))]
        .sort((a, b) => collator.compare(a, b));
    }
    function updateFilterButtons() {
      filterButtons.forEach(button => {
        const active = columnFilters.has(Number(button.dataset.index));
        button.classList.toggle("preview-filter-active", active);
        button.setAttribute("aria-pressed", String(active));
        button.title = active ? "Filter active: " + button.dataset.label : "Filter " + button.dataset.label;
      });
      clear.disabled = !input.value.trim() && !columnFilters.size;
    }
    function openColumnFilter(trigger, index, label) {
      if (openFilter?.trigger === trigger) { closeColumnFilter(true); return; }
      closeColumnFilter();
      const panel = document.createElement("div");
      panel.className = "preview-column-menu";
      panel.setAttribute("role", "group");
      panel.setAttribute("aria-label", "Filter " + label);
      const title = document.createElement("strong"); title.textContent = "Filter " + label;
      const query = document.createElement("input");
      query.type = "search"; query.placeholder = "Search values…";
      query.setAttribute("aria-label", "Search " + label + " values");
      const options = document.createElement("div"); options.className = "preview-column-options";
      const actions = document.createElement("div"); actions.className = "preview-column-actions";
      const toggleAll = document.createElement("button"); toggleAll.type = "button";
      const reset = document.createElement("button"); reset.type = "button"; reset.textContent = "Clear filter";
      actions.append(toggleAll, reset);
      panel.append(title, query, options, actions);
      document.body.append(panel);
      openFilter = {panel, trigger};
      const position = () => {
        const r = trigger.getBoundingClientRect(), w = panel.offsetWidth, h = panel.offsetHeight;
        panel.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + "px";
        panel.style.top = Math.max(8, r.bottom + h + 8 <= window.innerHeight ? r.bottom + 4 : Math.max(8, r.top - h - 4)) + "px";
      };
      function drawOptions() {
        options.replaceChildren();
        const values = columnValues(index);
        const selected = columnFilters.get(index);
        const term = query.value.trim().toLocaleLowerCase();
        const visible = values.filter(value => value.toLocaleLowerCase().includes(term));
        const allSelected = values.every(value => !selected || selected.has(value));
        toggleAll.textContent = allSelected ? "Clear all" : "Select all";
        toggleAll.setAttribute("aria-label", allSelected ? "Clear all " + label + " values" : "Select all " + label + " values");
        visible.forEach(value => {
          const row = document.createElement("label"); row.className = "preview-column-option";
          const checkbox = document.createElement("input"); checkbox.type = "checkbox";
          checkbox.checked = !selected || selected.has(value);
          const text = document.createElement("span"); text.textContent = value || "(Empty)";
          checkbox.addEventListener("change", () => {
            // First exclusion starts from all values; further clicks update the selection.
            const next = new Set(columnFilters.get(index) || values);
            if (checkbox.checked) next.add(value); else next.delete(value);
            if (next.size === values.length) columnFilters.delete(index);
            else columnFilters.set(index, next);
            page = 1; refilter(); render(); drawOptions();
          });
          row.append(checkbox, text); options.append(row);
        });
        if (!visible.length) {
          const empty = document.createElement("span");
          empty.className = "preview-column-no-values"; empty.textContent = "No values found.";
          options.append(empty);
        }
        position();
      }
      query.addEventListener("input", drawOptions);
      toggleAll.addEventListener("click", () => {
        const values = columnValues(index);
        const current = columnFilters.get(index);
        const allSelected = values.every(value => !current || current.has(value));
        if (allSelected) columnFilters.set(index, new Set());
        else columnFilters.delete(index);
        page = 1; refilter(); render(); drawOptions();
      });
      reset.addEventListener("click", () => {
        columnFilters.delete(index); page = 1; refilter(); render(); closeColumnFilter(true);
      });
      drawOptions();
      query.focus();
    }
    document.addEventListener("pointerdown", event => {
      if (openFilter && !openFilter.panel.contains(event.target) && !openFilter.trigger.contains(event.target)) closeColumnFilter();
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && openFilter) { event.preventDefault(); closeColumnFilter(true); }
    });
    window.addEventListener("resize", () => closeColumnFilter());
    window.addEventListener("scroll", event => {
      if (openFilter && !openFilter.panel.contains(event.target)) closeColumnFilter();
    }, true);
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
    function compareRows(a, b) {
      const pinned = Number(b.dataset.previewPinned === "true") - Number(a.dataset.previewPinned === "true");
      if (pinned) return pinned;
      const x = a.cells[sortIndex]?.textContent.trim() || "", y = b.cells[sortIndex]?.textContent.trim() || "";
      const empty = value => !value || /^[-—–]$/.test(value);
      if (empty(x) || empty(y)) return Number(empty(x)) - Number(empty(y));
      const field = indicators.find(el => el.closest("th").cellIndex === sortIndex)?.dataset.col || "";
      const numeric = /amount|debit|credit|balance|total|income|expense|count|quantity|rate|percentage|value|cost|₹|profit|loss|difference|variance|days/i.test(field);
      const parse = v => Number(v.replace(/[₹,%\s]/g, "").replace(/^\((.*)\)$/, "-$1"));
      const nx = parse(x), ny = parse(y);
      return sortDirection * (numeric && Number.isFinite(nx) && Number.isFinite(ny) ? nx - ny : collator.compare(x, y));
    }
    function prepareHeaders() {
      const headers = Array.from(table.tHead?.rows[0]?.cells || []);
      const labels = headers.map(header => { const clone = header.cloneNode(true); clone.querySelectorAll(".sort-indicator, .preview-column-filter").forEach(el => el.remove()); return clone.textContent.trim(); });
      const key = labels.join("|");
      if (key !== signature) {
        signature = key; sortIndex = -1; sortDirection = 1; columnFilters.clear(); closeColumnFilter();
      
      }
      indicators = [];
      filterButtons = [];
      headers.forEach((header, i) => {
        if (/^(sl\.?\s*no\.?|s\.?\s*no\.?|#|actions?)$/i.test(labels[i]) || header.hasAttribute("data-export-ignore")) return;
        let indicator = header.querySelector(".sort-indicator");
        if (!indicator) { indicator = document.createElement("button"); indicator.type = "button"; indicator.className = "sort-indicator"; header.append(" ", indicator); }
        indicator.dataset.col = labels[i];
        indicator.setAttribute("aria-label", "Sort by " + labels[i]);
        indicator.setAttribute("role", "button"); indicator.tabIndex = 0;
        indicator.onclick = () => {
          sortDirection = sortIndex === i ? -sortDirection : 1; sortIndex = i;
          updateIndicators(); page = 1; refilter(); render();
        };
        indicator.onkeydown = e => { if (indicator.tagName !== "BUTTON" && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); indicator.click(); } };
        indicators.push(indicator);
        let filterButton = header.querySelector(".preview-column-filter");
        if (!filterButton) {
          filterButton = document.createElement("button");
          filterButton.type = "button"; filterButton.className = "preview-column-filter";
          filterButton.innerHTML = '<i class="fa-solid fa-filter" aria-hidden="true"></i>';
          header.append(" ", filterButton);
        }
        filterButton.dataset.index = String(i);
        filterButton.dataset.label = labels[i];
        filterButton.setAttribute("aria-label", "Filter " + labels[i]);
        filterButton.setAttribute("aria-haspopup", "true");
        filterButton.onclick = event => { event.stopPropagation(); openColumnFilter(filterButton, i, labels[i]); };
        filterButtons.push(filterButton);
      });
      updateIndicators();
      updateFilterButtons();
    }
    function updateIndicators() {
      indicators.forEach(el => {
        const selected = el.closest("th").cellIndex === sortIndex;
        el.textContent = selected ? (sortDirection === 1 ? "▲" : "▼") : "⇅";
        el.closest("th").setAttribute("aria-sort", selected ? (sortDirection === 1 ? "ascending" : "descending") : "none");
      });
    }
    function refreshIds(rows) {
      rows.forEach(row => VaultCloud.refreshTransactionCells(row));
    }
    function refilter() {
      refreshIds(cache);
      const q = input.value.trim().toLowerCase();
      matched = cache.filter(row => row.dataset.previewPinned === "true" || !q || Array.from(row.cells).some(cell => !cell.classList.contains("actions") && !cell.hasAttribute("data-preview-number") && cell.textContent.toLowerCase().includes(q)));
      if (columnFilters.size) matched = matched.filter(row => row.dataset.previewPinned === "true" ||
        [...columnFilters].every(([index, values]) => values.has(row.cells[index]?.textContent.trim() || "")));
      updateFilterButtons();
      if (sortIndex !== -1) matched.sort(compareRows);
      matched.forEach((row,index) => { const cell = row.querySelector("[data-preview-number]"); if (cell) cell.textContent = String(index + 1); });
      updateTotals();
    }
    function render() {
      closeMenu();
      const q = input.value.trim().toLowerCase();
      const limit = pageSize === "all" ? Math.max(matched.length,1) : pageSize;
      const pages = Math.max(1, Math.ceil(matched.length / limit));
      page = Math.max(1, Math.min(page, pages));
      const start = (page - 1) * limit;
      const visible = matched.slice(start, start + limit);
      refreshIds(visible);
      body.replaceChildren(...visible);
      if (!matched.length) {
        const row = body.insertRow(), cell = row.insertCell();
        cell.colSpan = table.tHead?.rows[0]?.cells.length || 1;
        cell.className = "preview-empty";
        cell.textContent = q || columnFilters.size ? "No matching records." : "No records to display.";
      }
      status.textContent = matched.length ? `Showing ${start + 1}–${Math.min(start + limit, matched.length)} of ${matched.length} records` : "0 records";
      heading.querySelector("span").textContent = (pageSize === "all" ? "All records" : pageSize + " records per page") + " · Totals across filtered records";
      pageLabel.textContent = `Page ${page} of ${pages}`;
      previous.disabled = page === 1; next.disabled = page >= pages;
    }
    previous.addEventListener("click", () => { page--; render(); });
    next.addEventListener("click", () => { page++; render(); });
    pageSizeSelect.addEventListener("change", () => {pageSize=pageSizeSelect.value==="all"?"all":Number(pageSizeSelect.value);page=1;render();});
    input.addEventListener("input", () => { page = 1; refilter(); render(); });
    const applyFilters = () => { page = 1; refilter(); render(); };
    clear.addEventListener("click", () => { input.value = ""; columnFilters.clear(); closeColumnFilter(); applyFilters(); });
    const api = {
      capture({ preservePage = false, resetFilters = false } = {}) { if(resetFilters){input.value="";columnFilters.clear();sortIndex=-1;sortDirection=1;closeColumnFilter();} prepareHeaders(); cache = Array.from(body.rows).filter(row => !row.querySelector(".preview-empty"));sourceOrder.clear();cache.forEach((row,i)=>sourceOrder.set(row,i)); if (!preservePage) page = 1; refilter(); render(); },
      exportRows() { refilter(); return matched.slice(); }
    };
    previews.set(table, api);
    prepareHeaders();
    render();
    return api;
  }
  // Server-backed home ledger preview. Other generated report tables retain their
  // existing in-memory preview. Only a requested page is rendered; full exports
  // and the explicit All option traverse bounded, revision-pinned API pages.
  function mountServer(table) {
    if(previews.has(table))return previews.get(table);
    const el=(tag,cls,label)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(label!==undefined)n.textContent=label;return n;};
    const body=table.tBodies[0],wrapper=table.parentElement,toolbar=el("div","preview-toolbar"),heading=el("div","preview-heading");
    const hint=el("span","","Server-paginated transactions");heading.append(el("strong","","Report preview"),hint);
    const clear=el("button","report-btn","Clear table filters"),retry=el("button","report-btn","Refresh page");
    clear.type=retry.type="button";toolbar.append(heading,clear,retry);wrapper.before(toolbar);
    const footer=el("div","preview-pagination"),status=el("span"),controls=el("div"),prev=el("button","","Previous"),next=el("button","","Next"),pageLabel=el("span"),label=el("label","preview-page-size","Show"),size=el("select");
    prev.type=next.type="button";status.setAttribute("aria-live","polite");size.setAttribute("aria-label","Entries per page");
    for(const count of PAGE_SIZES)size.add(new Option(count==="all"?"All":String(count),String(count)));
    label.append(size,document.createTextNode("entries"));controls.append(label,prev,pageLabel,next);footer.append(status,controls);wrapper.after(footer);table.classList.add("workspace-preview-table");
    let config=null,page=1,pageSize=10,sort={index:-1,direction:1},columns=new Map(),controller=null,version=0,total=0,menu=null;
    const headers=Array.from(table.tHead.rows[0].cells),buttons=[],indicators=[];
    const serialized=()=>[...columns].map(([index,c])=>({index,mode:c.mode,values:[...c.values]}));
    const selected=(c,v)=>!c||(c.mode==="include"?c.values.has(v):!c.values.has(v));
    function controlsState(){
      clear.disabled=!columns.size&&sort.index===-1;
      buttons.forEach(({index,button})=>{button.classList.toggle("preview-filter-active",columns.has(index));button.setAttribute("aria-pressed",String(columns.has(index)));});
      indicators.forEach(({index,indicator})=>{indicator.textContent=sort.index===index?(sort.direction===1?"▲":"▼"):"⇅";indicator.closest("th").setAttribute("aria-sort",sort.index===index?(sort.direction===1?"ascending":"descending"):"none");});
    }
    function closeFilter(){if(!menu)return;menu.abort?.abort();menu.panel.remove();menu=null;}
    function clearBody(message){body.replaceChildren();const cell=body.insertRow().insertCell();cell.colSpan=headers.length;cell.className="preview-empty";cell.textContent=message;}
    function footerTotals(result){
      let foot=table.tFoot;if(!foot)foot=table.createTFoot();
      let tr=foot.querySelector('tr[data-vault-totals="true"]');if(!tr){tr=foot.insertRow();tr.dataset.vaultTotals="true";tr.className="preview-totals-row";}
      tr.replaceChildren();
      const money=n=>n==null?"—":"₹"+(n/100).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
      headers.forEach((h,i)=>{const c=tr.insertCell();c.className="preview-total-cell";if(h.hasAttribute("data-export-ignore")){c.setAttribute("data-export-ignore","");return;}
        if(i===0)c.append(el("strong","preview-total-heading","TOTALS · "+result.total+" records"));
        else if([7,8,9].includes(i))c.append(el("strong","preview-total-number",money(i===7?result.totals.debitPaise:i===8?result.totals.creditPaise:result.totals.closingPaise)));
        else c.textContent="—";
      });
    }
    async function fetchPage(c,params,signal,revision){
      const result=await c.request({...c.query,sort:params.sort,columnFilters:params.columns,offset:params.offset,limit:params.limit,...(params.facet?{facet:params.facet}:{}),...(revision===undefined?{}:{revision})},signal);
      if(params.facet)return result;
      if(!Number.isSafeInteger(result.revision)||!Number.isSafeInteger(result.total)||result.total<0||result.offset!==params.offset||result.limit!==params.limit||!Array.isArray(result.records)||result.records.length>params.limit||(revision!==undefined&&result.revision!==revision))throw Error("Invalid or stale server transaction page");
      return result;
    }
    async function collect(c,offset,limit,all,signal,filters,order){
      let result=await fetchPage(c,{sort:order,columns:filters,offset,limit},signal),records=result.records.slice();
      if(all)while(offset+records.length<result.total){
        if(signal?.aborted)throw new DOMException("Cancelled","AbortError");
        const part=await fetchPage(c,{sort:order,columns:filters,offset:offset+records.length,limit:100},signal,result.revision);
        if(part.total!==result.total||!part.records.length)throw Error("Workspace changed during paging");
        records.push(...part.records);
      }
      return {...result,records};
    }
    async function render(){
      closeMenu();controller?.abort();const own=new AbortController();controller=own;const generation=++version,c=config;
      controlsState();prev.disabled=next.disabled=true;
      if(!c?.query.ledger){total=0;clearBody("No ledger selected.");status.textContent="0 records";pageLabel.textContent="Page 1 of 1";table.tFoot?.remove();return;}
      table.setAttribute("aria-busy","true");status.textContent="Loading server records…";clearBody("Loading…");table.tFoot?.remove();
      try{
        const all=pageSize==="all",limit=all?100:pageSize,filters=serialized(),order={...sort};
        let result=await collect(c,all?0:(page-1)*limit,limit,all,own.signal,filters,order);
        if(own.signal.aborted||generation!==version)return;
        const pages=all?1:Math.max(1,Math.ceil(result.total/limit));
        if(page>pages){page=pages;void render();return;}
        total=result.total;const fragment=document.createDocumentFragment();for(const record of result.records)fragment.append(c.makeRow(record));body.replaceChildren(fragment);if(!result.records.length)clearBody("No matching records.");
        footerTotals(result);c.onSummary?.(result.summary);
        status.textContent=total?"Showing "+(result.offset+1)+"–"+(result.offset+result.records.length)+" of "+total+" records":"0 records";
        pageLabel.textContent="Page "+page+" of "+pages;hint.textContent=(all?"All records":limit+" records per page")+" · Server pagination · Totals across filtered records";
        prev.disabled=page<=1;next.disabled=page>=pages;
      }catch(e){if(own.signal.aborted||generation!==version)return;clearBody(e.status===409?"Workspace changed. Reload VaultSphere to reconcile.":e.message);status.textContent="Unable to load server transactions. Select Refresh page to retry.";}
      finally{if(generation===version)table.removeAttribute("aria-busy");}
    }
    function openColumn(trigger,index,label){
      if(menu?.trigger===trigger){closeFilter();return;}closeFilter();
      const panel=el("div","preview-column-menu"),search=el("input"),options=el("div","preview-column-options"),actions=el("div","preview-column-actions"),toggle=el("button"),reset=el("button","","Clear filter");
      search.type="search";search.placeholder="Search values…";search.setAttribute("aria-label","Search "+label+" values");toggle.type=reset.type="button";actions.append(toggle,reset);panel.append(el("strong","","Filter "+label),search,options,actions);document.body.append(panel);const m={panel,trigger,abort:null};menu=m;
      const position=()=>{const r=trigger.getBoundingClientRect();panel.style.left=Math.max(8,Math.min(r.left,window.innerWidth-panel.offsetWidth-8))+"px";panel.style.top=Math.max(8,Math.min(r.bottom+4,window.innerHeight-panel.offsetHeight-8))+"px";};
      const refreshToggle=()=>toggle.textContent=columns.has(index)?"Select all":"Clear all";
      async function draw(){
        m.abort?.abort();const own=new AbortController();m.abort=own;options.replaceChildren(el("span","","Loading values…"));
        try{const c=config;if(!c?.query.ledger)return;const result=await fetchPage(c,{sort:{...sort},columns:serialized(),offset:0,limit:1,facet:{index,query:search.value}},own.signal);
          if(menu!==m||own.signal.aborted)return;
          if(!Array.isArray(result.values))throw Error("Invalid column values");
          options.replaceChildren();
          for(const value of result.values){const row=el("label","preview-column-option"),cb=el("input");cb.type="checkbox";cb.checked=selected(columns.get(index),value);cb.onchange=()=>{
            const c=columns.get(index)||{mode:"exclude",values:new Set()};
            if(c.mode==="include"){if(cb.checked)c.values.add(value);else c.values.delete(value);}
            else{if(cb.checked)c.values.delete(value);else c.values.add(value);}
            if(c.mode==="exclude"&&!c.values.size)columns.delete(index);else columns.set(index,c);
            page=1;refreshToggle();void render();
          };row.append(cb,el("span","",value||"(Empty)"));options.append(row);}
          if(!result.values.length)options.append(el("span","preview-column-no-values","No values found."));
          if(result.more)options.append(el("span","preview-column-no-values","More values available. Refine the search."));
          position();
        }catch(e){if(!own.signal.aborted&&menu===m)options.replaceChildren(el("span","",e.message));}
      }
      toggle.onclick=()=>{if(columns.has(index))columns.delete(index);else columns.set(index,{mode:"include",values:new Set()});page=1;refreshToggle();void render();void draw();};
      reset.onclick=()=>{columns.delete(index);page=1;closeFilter();void render();};
      let timer;search.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>{if(menu===m)void draw();},150);};
      refreshToggle();position();search.focus();void draw();
    }
    headers.forEach((header,index)=>{
      if(index<1||index>12)return;
      const clone=header.cloneNode(true);clone.querySelectorAll(".sort-indicator,.preview-column-filter").forEach(n=>n.remove());const label=clone.textContent.trim();
      let indicator=header.querySelector(".sort-indicator");if(!indicator){indicator=el("button","sort-indicator");indicator.type="button";header.append(" ",indicator);}
      indicator.setAttribute("role","button");indicator.tabIndex=0;indicator.setAttribute("aria-label","Sort by "+label);
      indicator.onclick=()=>{sort={index,direction:sort.index===index?-sort.direction:1};page=1;closeFilter();void render();};
      indicator.onkeydown=e=>{if(indicator.tagName!=="BUTTON"&&["Enter"," "].includes(e.key)){e.preventDefault();indicator.click();}};
      indicators.push({index,indicator});const button=el("button","preview-column-filter");button.type="button";button.innerHTML='<i class="fa-solid fa-filter" aria-hidden="true"></i>';button.setAttribute("aria-label","Filter "+label);button.setAttribute("aria-haspopup","true");button.onclick=e=>{e.stopPropagation();openColumn(button,index,label);};header.append(" ",button);buttons.push({index,button});
    });
    document.addEventListener("pointerdown",e=>{if(menu&&!menu.panel.contains(e.target)&&!menu.trigger.contains(e.target))closeFilter();});
    document.addEventListener("keydown",e=>{if(menu&&e.key==="Escape")closeFilter();});
    prev.onclick=()=>{if(page>1){page--;closeFilter();void render();}};
    next.onclick=()=>{if(pageSize!=="all"&&page*pageSize<total){page++;closeFilter();void render();}};
    size.onchange=()=>{pageSize=size.value==="all"?"all":Number(size.value);page=1;closeFilter();void render();};
    clear.onclick=()=>{columns.clear();sort={index:-1,direction:1};page=1;closeFilter();void render();};
    retry.onclick=()=>{closeFilter();void render();};
    const api={
      update(nextConfig,{preservePage=false}={}){if(config?.query.ledger!==nextConfig.query.ledger){columns.clear();sort={index:-1,direction:1};page=1;}if(!preservePage)page=1;config=nextConfig;closeFilter();void render();},
      async exportRows(){const c=config,generation=version;if(!c?.query.ledger)return [];const result=await collect(c,0,100,true,undefined,serialized(),{...sort});if(version!==generation)throw Error("Transaction filters changed during export. Try again.");footerTotals(result);return result.records.map(c.makeRow);}
    };
    previews.set(table,api);
    window.VaultDownloads?.mountTable(table,{toolbar,pageSize:()=>pageSize,originalCsv:document.getElementById("exportLedgerTransactions")});
    controlsState();return api;
  }
  window.VaultPreview = { mount, mountServer, actionCell, transactionActions, printAction, ledgerActions, details, financialTotals,
    exportRows(table) { return previews.get(table)?.exportRows(); },
    footerRows(table){return Array.from(table?.tFoot?.rows||[]);}
  };
})();

