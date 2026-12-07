let lastState = null, redoState = null, transactions = [];
let ledger = [];
let editingId = null; // replace editingIndex
let fileName = "Untitled";
let currentLedgerKey = "";
let isUsingFilter = false;
let globalFilterData = [];
let sortState = { col: null, dir: "asc" };
let sortedLedger = [];
let currencySymbol = "";
let hasUnsavedChanges = false;
const SETTINGS_KEY = "vaultSettings";

function loadSettingsValues() {
  const saved = VaultCloud.storage.getItem(SETTINGS_KEY);
  if (saved) {
    try {
      return JSON.parse(saved); // gives you { autoSave: {value: true}, ... }
    } catch (e) {
      console.error("Failed to parse settings", e);
    }
  }
  return {}; // fallback
}

function getSetting(key, fallback) {
  return settings[key]?.value ?? fallback;
}

// Usage:
const settings = {};

function buildAccountSelector(historical = "") {
  VaultMasters.populate(document.getElementById("account"), { historical });
}

function buildFilterAccounts() {
  const filterAccounts = document.getElementById("filter-accounts");
  const currentValue = filterAccounts.value; // save what user selected before refresh
  
  filterAccounts.innerHTML = '';
  filterAccounts.innerHTML = `<option value="">All Accounts</option>`;
  
  // ✅ Collect unique accounts from ledger
  const uniqueAccounts = [...new Set(ledger.map(entry => entry.account))].sort();
  
  uniqueAccounts.forEach(acc => {
    const option = document.createElement("option");
    option.value = acc;
    option.textContent = acc;
    
    // ✅ restore selection if it matches
    if (currentValue === acc) {
      option.selected = true;
    }
    
    filterAccounts.appendChild(option);
  });
  
  // ✅ also restore "All Accounts" if previously selected
  if (currentValue === "") {
    filterAccounts.querySelector('option[value=""]').selected = true;
  }
}
async function generateTransactionId(date, desc, amount) {
  // Normalize values
  const normalizedDate = new Date(date).toISOString().split("T")[0]; // yyyy-mm-dd
  const normalizedDesc = desc.trim().toLowerCase();
  const normalizedAmount = parseFloat(amount).toFixed(2);
  
  // Add a salt (timestamp + random)
  const salt = Date.now().toString() + Math.random().toString(36).substring(2, 6);
  
  // Build string
  const baseString = `${normalizedDate}|${normalizedDesc}|${normalizedAmount}|${salt}`;
  
  // Hash using SHA-256
  const buffer = new TextEncoder().encode(baseString);
  const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hashHex = hashArray.map(b => b.toString(16).padStart(2, "0")).join("");
  
  // Return shorter, prefixed ID
  return "tx_" + hashHex.substring(0, 12);
}

function getClosingBalance(data) {
  return data.reduce((acc, txn) => {
    if (txn.type === "income") return acc + txn.amount;
    if (txn.type === "expense") return acc - txn.amount;
    return acc;
  }, 0);
}
/*
function renderTable(data = ledger, showRecurringOnly = false) {
  const table = document.getElementById("tableBody");
  const balanceDiv = document.getElementById("balance");
  const totalIncomeSpan = document.getElementById("totalIncome");
  const totalExpenseSpan = document.getElementById("totalExpense");
  const finalBalanceSpan = document.getElementById("finalBalance");
  
  table.innerHTML = "";
  let balance = 0;
  let totalIncome = 0;
  let totalExpense = 0;
  
  // Sort the filtered data
  const displayData = [...data].sort((a, b) => new Date(a.date) - new Date(b.date));
  if (isUsingFilter && displayData.length > 0) {
    const ledgerSorted = [...ledger].sort((a, b) => new Date(a.date) - new Date(b.date));
    const firstLedgerDate = new Date(ledgerSorted[0].date);
    const firstDisplayDate = new Date(displayData[0].date);
    
    if (firstDisplayDate > firstLedgerDate) {
      // ✅ Only consider transactions BEFORE the filter's first date
      const beforeRange = ledgerSorted.filter(txn => new Date(txn.date) < firstDisplayDate);
      
      // Compute closing balance of all previous transactions
      const openingBalance = getClosingBalance(beforeRange);
      
      // Inject opening balance entry dated exactly at filter start
      displayData.unshift({
        date: firstDisplayDate.toISOString().split("T")[0], // ensures it matches filter start date
        type: "income",
        desc: "Opening Balance",
        amount: openingBalance,
        account: "Balance Diff"
      });
    }
  }
  const recurringIndices = getRecurringIndices(displayData);
  
  displayData.forEach((entry, index) => {
    const isRecurring = recurringIndices.has(index);
    if (showRecurringOnly && !isRecurring) return;
    
    if (entry.type === "income") {
      balance += entry.amount;
      totalIncome += entry.amount;
    } else {
      balance -= entry.amount;
      totalExpense += entry.amount;
    }
    
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${index + 1}</td>
      <td>${VaultCloud.escape(entry.date)}</td>
      <td>${VaultCloud.escape(entry.account)}</td>
<td>
  ${VaultCloud.escape(entry.desc)}
  ${isRecurring ? '<span class="recurring-badge">®</span>' : ''}
  ${entry.transactionType === "linked-transaction" 
      ? (entry.transferredFrom === currentLedgerKey 
          ? '<span class="highlight">to Ledger: ' + VaultCloud.escape(entry.transferredTo) + '</span>' 
          : '<span class="highlight">from Ledger: ' + VaultCloud.escape(entry.transferredFrom) + '</span>') 
      : ''}
</td>  
 <td>${entry.type === 'expense' ? 'Debit' : 'Credit'}</td>
<td class="${entry.type === 'expense' && 'expense-label'}">
  ${entry.type === 'expense' ? '-' + entry.amount.toFixed(2) : '-'}
</td> 
<td class = "${entry.type === 'income' && 'income-label'}" >
${ entry.type === 'income' ? '+' + entry.amount.toFixed(2) : '-' }
</td>    
<td>${balance.toFixed(2)}</td>
      <td class="actions">
        <button class="edit-entry">Edit</button><button class="delete-btn">Delete</button>
      </td>
    `;
    if (entry.type === "opening") row.querySelector(".actions")?.replaceChildren();
    row.querySelector(".edit-entry")?.addEventListener("click", () => editEntry(entry.id));
    row.querySelector(".delete-btn")?.addEventListener("click", () => deleteEntry(entry.id, entry.desc));
    VaultCloud.attachTransactionId(row, entry);
    table.appendChild(row);
  });
  
  balanceDiv.textContent = `Balance :  ${ currencySymbol + balance.toFixed(2)}`;
  totalIncomeSpan.textContent = totalIncome.toFixed(2);
  totalExpenseSpan.textContent = totalExpense.toFixed(2);
  finalBalanceSpan.textContent = balance.toFixed(2);
  updateWealthLight(totalIncome, totalExpense);
  showLowBalancePlan(balance);
  refreshReports();
  renderBudgetPlan();
}
*/
function renderTable(data = ledger, showRecurringOnly = false) {
  const table = document.getElementById("tableBody");
  const balanceDiv = document.getElementById("balance");
  
  const openingBalanceSpan = document.getElementById("openingBalance");
  const totalIncomeSpan = document.getElementById("totalIncome");
  const totalExpenseSpan = document.getElementById("totalExpense");
  const finalBalanceSpan = document.getElementById("finalBalance");
  
  const preview = VaultPreview.mount(table.closest("table"), { search: false });
  table.innerHTML = "";
  
  let openingBalance = 0;
  let balance = 0;
  let totalIncome = 0;
  let totalExpense = 0;
  
  // ===== SORT DATA =====
  const displayData = [...data].sort(
    (a, b) => new Date(a.date) - new Date(b.date)
  );
  
  // ===== OPENING BALANCE INJECTION =====
  if (isUsingFilter && displayData.length > 0) {
    const ledgerSorted = [...ledger].sort(
      (a, b) => new Date(a.date) - new Date(b.date)
    );
    
    const firstLedgerDate = new Date(ledgerSorted[0].date);
    const firstDisplayDate = new Date(displayData[0].date);
    
    if (firstDisplayDate > firstLedgerDate) {
      const beforeRange = ledgerSorted.filter(
        txn => new Date(txn.date) < firstDisplayDate
      );
      
      openingBalance = getClosingBalance(beforeRange);
      
      displayData.unshift({
        date: firstDisplayDate.toISOString().split("T")[0],
        type: "opening",
        desc: "Opening Balance",
        amount: openingBalance,
        account: "Balance Diff"
      });
    }
  }
  
  // ===== RECURRING =====
  const recurringIndices = getRecurringIndices(displayData);
  
  // ===== RENDER ROWS =====
  displayData.forEach((entry, index) => {
    const isRecurring = recurringIndices.has(index);
    if (showRecurringOnly && !isRecurring) return;
    
    // ---- BALANCE LOGIC ----
    if (entry.type === "opening") {
      balance = entry.amount;
      openingBalance = entry.amount;
    } else if (entry.type === "income") {
      balance += entry.amount;
      totalIncome += entry.amount;
    } else if (entry.type === "expense") {
      balance -= entry.amount;
      totalExpense += entry.amount;
    }
    
    const row = document.createElement("tr");
    row.innerHTML = `
      <td data-preview-number>${index + 1}</td>
      <td>${VaultCloud.escape(entry.date)}</td>
      <td>${VaultCloud.escape(entry.account)}</td>
      <td>
        ${VaultCloud.escape(entry.desc)}
        ${isRecurring ? '<span class="recurring-badge">®</span>' : ''}
        ${
          entry.transactionType === "linked-transaction"
            ? (entry.transferredFrom === currentLedgerKey
                ? '<span class="highlight">to Ledger: ' + VaultCloud.escape(entry.transferredTo) + '</span>'
                : '<span class="highlight">from Ledger: ' + VaultCloud.escape(entry.transferredFrom) + '</span>')
            : ''
        }
      </td>
      <td>
        ${
          entry.type === "opening"
            ? "-"
            : entry.type === "expense"
            ? "Debit"
            : "Credit"
        }
      </td>
      <td class="${entry.type === "expense" ? "expense-label" : ""}">
        ${entry.type === "expense" ? "-" + entry.amount.toFixed(2) : "-"}
      </td>
      <td class="${entry.type === "income" ? "income-label" : ""}">
        ${entry.type === "income" ? "+" + entry.amount.toFixed(2) : "-"}
      </td>
      <td>${balance.toFixed(2)}</td>
      <td class="actions">
        
      </td>
    `;
    VaultPreview.actionCell(row, entry.type === "opening" ? [] : [
      { label: "View details", icon: "fa-eye", run: VaultPreview.transactionActions(currentLedgerKey, entry)[0].run },
      VaultPreview.printAction(currentLedgerKey, entry),
      { label: "Edit", icon: "fa-pen", run: () => editEntry(entry.id) },
      { label: "Delete", icon: "fa-trash", danger: true, run: () => deleteEntry(entry.id, entry.desc) }
    ]);
    VaultCloud.attachTransactionId(row, entry);
    table.appendChild(row);
  });
  
  preview.capture();
  // ===== SUMMARY UI =====
  openingBalanceSpan.textContent = openingBalance.toFixed(2);
  totalIncomeSpan.textContent = totalIncome.toFixed(2);
  totalExpenseSpan.textContent = totalExpense.toFixed(2);
  finalBalanceSpan.textContent = balance.toFixed(2);
  
  balanceDiv.textContent = `Balance : ${currencySymbol}${balance.toFixed(2)}`;
  
  updateWealthLight(totalIncome, totalExpense);
  showLowBalancePlan(balance);
  refreshReports();
  renderBudgetPlan();
}

function getRecurringIndices(data) {
  const ledgerKeyMap = {};
  
  // Build a map of keys from the full ledger (desc + amount)
  ledger.forEach(entry => {
    const key = `${entry.desc.toLowerCase()}-${entry.amount}`;
    if (!ledgerKeyMap[key]) ledgerKeyMap[key] = 0;
    ledgerKeyMap[key]++;
  });
  
  // Now mark indices in the current display data if the key appears more than once
  const recurring = new Set();
  data.forEach((entry, index) => {
    const key = `${entry.desc.toLowerCase()}-${entry.amount}`;
    if (ledgerKeyMap[key] > 1) {
      recurring.add(index);
    }
  });
  
  return recurring;
}

function setDeafults() {
  const account = document.getElementById("account");
  const saved = VaultCloud.storage.getItem("lastSelectedAccount") || "";
  account.value = saved && VaultMasters.isActive(saved) ? saved : "";
}

// Sort function triggered from indicators
function sortTableColumn(colKey) {
  // base data should always come from your current ledger/filters
  sortedLedger = [...ledger]; // or [...filteredLedger] if you use filtering
  
  // toggle direction if same column clicked
  if (sortState.col === colKey) {
    sortState.dir = sortState.dir === "asc" ? "desc" : "asc";
  } else {
    sortState.col = colKey;
    sortState.dir = "asc";
  }
  
  // perform sorting
  // perform sorting
  sortedLedger.sort((a, b) => {
    let valA = a[colKey];
    let valB = b[colKey];
    
    // Amount and Closing Balance should always be numeric
    if (colKey === "amount" || colKey === "closingBalance") {
      valA = parseFloat(String(valA).replace(/[+,]/g, ""));
      valB = parseFloat(String(valB).replace(/[+,]/g, ""));
    }
    
    // Date
    else if (colKey === "date") {
      valA = new Date(valA);
      valB = new Date(valB);
    }
    
    // Default: compare as string (case-insensitive)
    else {
      valA = String(valA).toLowerCase();
      valB = String(valB).toLowerCase();
    }
    
    if (valA < valB) return sortState.dir === "asc" ? -1 : 1;
    if (valA > valB) return sortState.dir === "asc" ? 1 : -1;
    return 0;
  });
  // update indicators
  document.querySelectorAll(".sort-indicator").forEach(el => {
    el.textContent = "⇅";
  });
  const activeIndicator = document.querySelector(`.sort-indicator[data-col="${colKey}"]`);
  if (activeIndicator) {
    activeIndicator.textContent = sortState.dir === "asc" ? "▲" : "▼";
  }
  
  // render using your existing renderTable
  renderTable(sortedLedger);
}
document.querySelectorAll(".sort-indicator").forEach(indicator => {
  indicator.addEventListener("click", () => {
    sortTableColumn(indicator.dataset.col);
  });
});
document.getElementById("entryForm").addEventListener("submit", async function(e) {
  e.preventDefault();
  const account = document.getElementById("account").value;
  const date = document.getElementById("date").value;
  const description = document.getElementById("desc").value.trim();
  const amount = parseFloat(document.getElementById("amount").value);
  const type = document.getElementById("type").value;
  const existing = editingId !== null ? ledger.find(tx => tx.id === editingId) : null;
  if (editingId !== null && !existing) {
    return VaultDialog.notice({ title: "Transaction unavailable", message: "The entry you were editing is no longer available. Clear the form and try again." });
  }
  if (!account || (!VaultMasters.isActive(account) && existing?.account !== account)) {
    return VaultDialog.notice({ title: "Select an active account", message: "Choose an account from Masters before posting a new transaction." });
  }
  saveLastState();
  
  if (editingId !== null) {
    const idx = ledger.findIndex(tx => tx.id === editingId);
    if (idx !== -1) {
      if (ledger[idx].transactionType === "linked-transaction") {
        // Let linkedModify handle both ledgers
        const correctEntry = {
          ...ledger[idx],
          date,
          account,
          desc: description,
          amount,
          updatedAt: new Date().toISOString()
        };
        // Update both ledgers properly
        linkedModify(editingId, correctEntry, 'edit');
      } else {
        // Normal update
        ledger[idx] = {
          ...ledger[idx],
          date,
          account,
          desc: description,
          amount,
          type,
          updatedAt: new Date().toISOString()
        };
      }
    }
    editingId = null;
  } else {
    const id = await generateTransactionId(date, description, amount);
    const entry = { id, date, desc: description, account, amount, type, createdAt: new Date().toISOString() };
    ledger.push(entry);
  }
  document.getElementById("type").disabled = false
  saveToLocalStorage();
  e.target.reset();
  buildAccountSelector();
  setDeafults();
  renderTable();
  renderCharts(ledger);
  clearFilters();
  
  transactions.push(1);
  hasUnsavedChanges = true;
});

function clearEntry() {
  editingId = null;
  buildAccountSelector();
  document.getElementById("type").disabled = false;
  const account = document.getElementById("account");
  const date = document.getElementById("date");
  const description = document.getElementById("desc");
  const amount = document.getElementById("amount");
  const type = document.getElementById("type");
  
  account.value = "";
  date.value = "";
  description.value = "";
  amount.value = "";
  type.value = "income";
  setToday();
  
}

function linkedModify(id, entry, action) {
  let fromLedger = JSON.parse(VaultCloud.storage.getItem(entry.transferredFrom) || "[]");
  let toLedger = JSON.parse(VaultCloud.storage.getItem(entry.transferredTo) || "[]");
  
  if (action === 'edit') {
    // Force expense in fromLedger
    const fromIdx = fromLedger.findIndex(tx => tx.id === id);
    if (fromIdx !== -1) {
      fromLedger[fromIdx] = { ...entry, createdAt: fromLedger[fromIdx].createdAt, type: "expense", transactionName: "transfer-out" };
    } else {
      fromLedger.push({ ...entry, type: "expense" });
    }
    
    // Force income in toLedger
    const linkedIdx = toLedger.findIndex(tx => tx.id === id);
    if (linkedIdx !== -1) {
      toLedger[linkedIdx] = { ...entry, createdAt: toLedger[linkedIdx].createdAt, type: "income", transactionName: "transfer-in" };
    } else {
      toLedger.push({ ...entry, type: "income" });
    }
    
  } else if (action === 'delete') {
    fromLedger = fromLedger.filter(tx => tx.id !== id);
    toLedger = toLedger.filter(tx => tx.id !== id);
  }
  
  // Save both back
  VaultCloud.storage.setItem(entry.transferredFrom, JSON.stringify(fromLedger));
  VaultCloud.storage.setItem(entry.transferredTo, JSON.stringify(toLedger));
  transactions.push(1);
  hasUnsavedChanges = true;
  // Refresh in-memory ledger
  if (currentLedgerKey === entry.transferredFrom) {
    ledger = fromLedger;
  } else if (currentLedgerKey === entry.transferredTo) {
    ledger = toLedger;
  }
}

function formatDateForInput(dateString) {
  // Split by "-" → [DD, MM, YYYY]
  let [day, month, year] = dateString.split("-");
  return `${day.padStart(2,"0")}-${month.padStart(2,"0")}-${year}`;
}

function editEntry(id) {
  // Find entry in ledger by ID
  const entry = ledger.find(tx => tx.id === id);
  if (!entry) {
    console.error("Entry not found for ID:", id);
    return;
  }
  clearFilters();
  
  // Fill form with entry values
  document.getElementById("date").value = entry.date;
  document.getElementById("desc").value = entry.desc;
  buildAccountSelector(entry.account);
  document.getElementById("amount").value = entry.amount;
  document.getElementById("type").value = entry.type.toLowerCase();
  
  document.getElementById("type").disabled = Boolean(entry.transactionType);
  // Store ID instead of index
  editingId = id;
  focusInput();
  
  // Save state
  saveToLocalStorage();
  saveLastState();
  renderCharts(ledger);
  transactions.push(1);
  hasUnsavedChanges = true;
}

async function deleteEntry(id, desc) {
  const sourceLedger = currentLedgerKey;
  const entry = ledger.find(tx => tx.id === id);
  if (!entry) {
    await VaultDialog.notice({ title: "Transaction unavailable", message: "This transaction no longer exists in the selected ledger." });
    return;
  }
  const linked = entry.transactionType === "linked-transaction";
  const transactionId = VaultCloud.transactionId(entry);
  const confirmed = await VaultDialog.confirm({
    title: linked ? "Delete linked transfer?" : "Delete transaction?",
    message: linked
      ? "This transfer has two linked entries. Deleting it removes both entries and updates both ledger balances."
      : "This transaction will be removed and the ledger balance will be recalculated.",
    detail: [
      transactionId || "Transaction",
      entry.desc || desc || "No description",
      linked ? `${entry.transferredFrom} → ${entry.transferredTo}` : sourceLedger
    ].join("\n"),
    confirmLabel: linked ? "Delete both entries" : "Delete transaction",
    variant: "danger",
    icon: "fa-trash"
  });
  if (!confirmed) return;
  if (sourceLedger !== currentLedgerKey || ledger.find(tx => tx.id === id) !== entry) {
    await VaultDialog.notice({ title: "Transaction changed", message: "The selected transaction has changed. Please reopen it and try again." });
    return;
  }
  saveLastState();
  if (linked) {
    linkedModify(id, entry, 'delete');
  } else {
    const idx = ledger.findIndex(tx => tx.id === id);
    ledger.splice(idx, 1);
    saveToLocalStorage();
  }
  renderTable();
  applyFilters();
  renderCharts(ledger);
  transactions.push(1);
  hasUnsavedChanges = true;
}

// Import and download routines retired. Existing ledger and report calculations are unchanged.

function setToday() {
  const dateInput = document.getElementById('date');
  const today = new Date().toISOString().split('T')[0];
  dateInput.value = today;
  return today;
  
}

function handleDateRangeChange() {
  const range = document.getElementById("dateRange").value;
  const startInput = document.getElementById("startDate");
  const endInput = document.getElementById("endDate");
  const customFields = document.getElementById("customDateFields");
  
  const today = new Date();
  let from = "",
    to = "";
  
  // Helpers
  const fmt = d => d.toISOString().split("T")[0]; // YYYY-MM-DD for input[type=date]
  const startOfMonth = d => new Date(d.getFullYear(), d.getMonth(), 1);
  const endOfMonth = d => new Date(d.getFullYear(), d.getMonth() + 1, 0);
  const startOfQuarter = d => new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3, 1);
  const endOfQuarter = d => new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3 + 3, 0);
  const startOfHalfYear = d => d.getMonth() < 6 ? new Date(d.getFullYear(), 0, 1) : new Date(d.getFullYear(), 6, 1);
  const endOfHalfYear = d => d.getMonth() < 6 ? new Date(d.getFullYear(), 5, 30) : new Date(d.getFullYear(), 11, 31);
  const startOfFY = d => (d.getMonth() < 3 ? new Date(d.getFullYear() - 1, 3, 1) : new Date(d.getFullYear(), 3, 1)); // FY Apr–Mar
  const endOfFY = d => (d.getMonth() < 3 ? new Date(d.getFullYear(), 2, 31) : new Date(d.getFullYear() + 1, 2, 31));
  
  switch (range) {
    case "today":
      from = to = today;
      break;
    case "yesterday":
      from = new Date(today); // clone today
      from.setDate(today.getDate() - 1);
      to = new Date(from); // copy "from" so both match
      break;
    case "thisWeek":
      from = new Date(today);
      from.setDate(today.getDate() - today.getDay());
      to = new Date();
      break;
    case "prevWeek":
      from = new Date(today);
      from.setDate(today.getDate() - today.getDay() - 7);
      to = new Date(from);
      to.setDate(from.getDate() + 6);
      break;
    case "thisMonth":
      from = startOfMonth(today);
      to = endOfMonth(today);
      break;
    case "prevMonth":
      from = startOfMonth(new Date(today.getFullYear(), today.getMonth() - 1, 1));
      to = endOfMonth(new Date(today.getFullYear(), today.getMonth() - 1, 1));
      break;
    case "thisQuarter":
      from = startOfQuarter(today);
      to = endOfQuarter(today);
      break;
    case "prevQuarter":
      let prevQ = new Date(today.getFullYear(), today.getMonth() - 3, 1);
      from = startOfQuarter(prevQ);
      to = endOfQuarter(prevQ);
      break;
    case "thisHalfYear":
      from = startOfHalfYear(today);
      to = endOfHalfYear(today);
      break;
    case "prevHalfYear":
      let prevHY = today.getMonth() < 6 ? new Date(today.getFullYear() - 1, 6, 1) : new Date(today.getFullYear(), 0, 1);
      from = startOfHalfYear(prevHY);
      to = endOfHalfYear(prevHY);
      break;
    case "thisFY":
      from = startOfFY(today);
      to = endOfFY(today);
      break;
    case "prevFY":
      let prevFY = new Date(today.getFullYear() - 1, today.getMonth(), today.getDate());
      from = startOfFY(prevFY);
      to = endOfFY(prevFY);
      break;
    case "thisCY":
      from = new Date(today.getFullYear(), 0, 1);
      to = new Date(today.getFullYear(), 11, 31);
      break;
    case "prevCY":
      from = new Date(today.getFullYear() - 1, 0, 1);
      to = new Date(today.getFullYear() - 1, 11, 31);
      break;
    case "tillDate":
      if (ledger.length > 0) {
        // Sort by date to find min and max
        const sorted = [...ledger].sort((a, b) => new Date(a.date) - new Date(b.date));
        from = new Date(sorted[0].date); // first entry date
        to = new Date(sorted[sorted.length - 1].date); // last entry date
      } else {
        from = to = today; // fallback if ledger is empty
      }
      break;
    case "custom":
    default:
      customFields.style.display = "block";
      return; // Don't overwrite manual input
  }
  
  // Hide custom date fields when not needed
  customFields.style.display = "none";
  
  // Set values to inputs
  startInput.value = fmt(from);
  endInput.value = fmt(to);
  
  // Apply filter immediately
  applyFilters();
}

function applyFilters() {
  isUsingFilter = true;
  
  const desc = document.getElementById('searchDesc').value.toLowerCase();
  const type = document.getElementById('filterType').value;
  const startDate = document.getElementById('startDate').value;
  const endDate = document.getElementById('endDate').value;
  const minAmount = parseFloat(document.getElementById('minAmount').value);
  const maxAmount = parseFloat(document.getElementById('maxAmount').value);
  const selectedAccount = document.getElementById('filter-accounts').value;
  
  const filtered = ledger.filter(entry => {
    const matchesDesc = desc ? String(entry.desc || '').toLowerCase().includes(desc) || VaultCloud.transactionId(entry).toLowerCase().includes(desc) : true;
    const matchesType = type ? entry.type === type : true;
    const matchesStart = startDate ? entry.date >= startDate : true;
    const matchesEnd = endDate ? entry.date <= endDate : true;
    const matchesMinAmount = !isNaN(minAmount) ? entry.amount >= minAmount : true;
    const matchesMaxAmount = !isNaN(maxAmount) ? entry.amount <= maxAmount : true;
    const matchesAccount = selectedAccount ? entry.account === selectedAccount : true;
    
    return (
      matchesDesc &&
      matchesType &&
      matchesStart &&
      matchesEnd &&
      matchesMinAmount &&
      matchesMaxAmount &&
      matchesAccount
    );
  });
  
  globalFilterData = filtered;
  renderTable(filtered);
  renderCharts(filtered);
  renderReports(filtered);
  renderAdvancedReports(filtered);
  updateSpecialInsights(filtered);
}

function clearFilters() {
  isUsingFilter = false;
  document.getElementById('searchDesc').value = '';
  document.getElementById('filterType').value = '';
  document.getElementById('startDate').value = '';
  document.getElementById('endDate').value = '';
  document.getElementById('minAmount').value = '';
  document.getElementById('maxAmount').value = '';
  document.getElementById('filter-accounts').value = '';
  
  const dateRange = document.getElementById("dateRange");
  dateRange.value = getSetting("defaultFilter", "thisMonth");
  handleDateRangeChange();
  refreshReports();
}

function saveToLocalStorage() {
  VaultCloud.storage.setItem(currentLedgerKey, JSON.stringify(ledger));

  
  const account = document.getElementById("account").value;
  VaultCloud.storage.setItem("lastSelectedAccount", account);
}

function historySnapshot() {
  const names = JSON.parse(VaultCloud.storage.getItem("ledgers") || "[]");
  return names.map(name => [name, name === currentLedgerKey ? JSON.stringify(ledger) : VaultCloud.storage.getItem(name)]);
}
function restoreHistory(snapshot) {
  for (const [name, data] of snapshot) VaultCloud.storage.setItem(name, data);
  ledger = JSON.parse(VaultCloud.storage.getItem(currentLedgerKey) || "[]");
  renderTable();
  applyFilters();
}
function saveLastState() {
  lastState = historySnapshot();
  redoState = null;
}
function undoChange() {
  if (!lastState) return VaultDialog.notice({title:"Nothing to undo",message:"Make a transaction change before using Undo."});
  redoState = historySnapshot();
  const previous = lastState;
  lastState = null;
  restoreHistory(previous);
}
function redoChange() {
  if (!redoState) return VaultDialog.notice({title:"Nothing to redo",message:"There is no undone change to restore."});
  lastState = historySnapshot();
  const next = redoState;
  redoState = null;
  restoreHistory(next);
}

let pieChart, barChart, lineChart;

function renderCharts(data = ledger) {
  if (typeof Chart === "undefined") return;
  Chart.defaults.color = "#aaa69c";
  Chart.defaults.borderColor = "#302d28";
  Chart.defaults.font.family = "DM Sans, system-ui, sans-serif";
  const ctxPie = document.getElementById("pieChart").getContext("2d");
  const ctxBar = document.getElementById("barChart").getContext("2d");
  const ctxLine = document.getElementById("lineChart").getContext("2d");
  
  let totalIncome = 0;
  let totalExpense = 0;
  let balance = 0;
  let monthlyTotals = {};
  let balanceOverTime = [];
  
  const sortedData = [...data].sort((a, b) => new Date(a.date) - new Date(b.date));
  
  sortedData.forEach(entry => {
    const month = new Date(entry.date).toISOString().slice(0, 7); // YYYY-MM
    if (!monthlyTotals[month]) monthlyTotals[month] = { income: 0, expense: 0 };
    
    if (entry.type === "income") {
      totalIncome += entry.amount;
      monthlyTotals[month].income += entry.amount;
      balance += entry.amount;
    } else {
      totalExpense += entry.amount;
      monthlyTotals[month].expense += entry.amount;
      balance -= entry.amount;
    }
    
    balanceOverTime.push({ date: entry.date, balance });
  });
  
  // Destroy old charts if exist
  pieChart?.destroy();
  barChart?.destroy();
  lineChart?.destroy();
  
  pieChart = new Chart(ctxPie, {
    type: "pie",
    data: {
      labels: ["Income", "Expense"],
      datasets: [{
        data: [totalIncome, totalExpense],
        backgroundColor: ["#62c58a", "#ff8177"]
      }]
    },
    options: {
      responsive: true,
      plugins: { title: { display: true, text: "Income vs Expense" } }
    }
  });
  
  barChart = new Chart(ctxBar, {
    type: "bar",
    data: {
      labels: Object.keys(monthlyTotals),
      datasets: [
      {
        label: "Income",
        data: Object.values(monthlyTotals).map(m => m.income),
        backgroundColor: "#62c58a"
      },
      {
        label: "Expense",
        data: Object.values(monthlyTotals).map(m => m.expense),
        backgroundColor: "#ff8177"
      }]
    },
    options: {
      responsive: true,
      plugins: { title: { display: true, text: "Monthly Totals" } },
      scales: {
        y: { beginAtZero: true }
      }
    }
  });
  
  lineChart = new Chart(ctxLine, {
    type: "line",
    data: {
      labels: balanceOverTime.map(item => item.date),
      datasets: [{
        label: "Balance Over Time",
        data: balanceOverTime.map(item => item.balance),
        borderColor: "#83b7e9",
        fill: false
      }]
    },
    options: {
      responsive: true,
      plugins: { title: { display: true, text: "Balance Trend" } },
      scales: {
        y: { beginAtZero: true }
      }
    }
  });
  const pie = document.getElementById("pieChart-container");
  const bar = document.getElementById("barChart-container");
  const line = document.getElementById("lineChart-container");
  
  if (pie) {
    pie.style.display = getSetting("chartShowPie", true) ? "block" : "none";
  }
  
  if (bar) {
    bar.style.display = getSetting("chartShowBar", true) ? "block" : "none";
  }
  
  if (line) {
    line.style.display = getSetting("chartShowLine", true) ? "block" : "none";
  }
}

function renderBudgetPlan() {
  const planCard = document.getElementById("budgetPlan");
  // Get settings
  const monthlyBudget = parseFloat(getSetting("monthlyBudget", 0)) || 0;
  const preferredLedgers = settings?.budgetPreferredLedgers?.selected || [];
  // Hide if invalid
  if (monthlyBudget <= 0) {
    planCard.classList.add("hidden");
    return;
  }
  
  // Check if current ledger is in preferred list
  if (!preferredLedgers.includes(currentLedgerKey)) {
    planCard.classList.add("hidden");
    return;
  }
  
  // Calculate this month’s expenses
  const now = new Date();
  const thisMonth = now.getMonth();
  const thisYear = now.getFullYear();
  
  let totalExpenses = 0;
  if (Array.isArray(ledger)) {
    ledger.forEach(tx => {
      const txDate = new Date(tx.date);
      if (
        tx.type === "expense" &&
        txDate.getMonth() === thisMonth &&
        txDate.getFullYear() === thisYear
      ) {
        totalExpenses += parseFloat(tx.amount) || 0;
      }
    });
  }
  // Update HTML
  document.getElementById("budgetExpenses").textContent = currencySymbol + totalExpenses.toFixed(2);
  document.getElementById("budgetLimit").textContent = currencySymbol + monthlyBudget.toFixed(2);
  document.getElementById("budgetRemaining").textContent = currencySymbol + (monthlyBudget - totalExpenses).toFixed(2);
  const remaining = (monthlyBudget - totalExpenses).toFixed(2);
  const remainingEl = document.getElementById("budgetRemaining");
  
  // Budget status responses
  const goodResponses = [
    "✅ Great! You're on track with your budget.",
    "💰 Spending is under control this month.",
    "🎯 Perfect! You’re within your planned budget.",
    "👏 Excellent, your finances are balanced."
  ];
  const badResponses = [
    "⚠️ Uh-oh! You’ve exceeded your budget.",
    "❌ Careful! Spending has crossed the limit.",
    "🚨 Budget breached — time to cut expenses.",
    "😬 Too much spent, watch your finances closely!"
  ];
  
  const statusEl = document.getElementById("budgetStatus");
  if (remaining >= 0) {
    remainingEl.classList.remove("danger");
    statusEl.textContent = goodResponses[Math.floor(Math.random() * goodResponses.length)];
    statusEl.className = "";
  } else {
    remainingEl.classList.add("danger");
    statusEl.textContent = badResponses[Math.floor(Math.random() * badResponses.length)];
    statusEl.className = "danger";
  }
  
  planCard.classList.remove("hidden");
  
}

document.getElementById("filename").addEventListener("input", function() {
  fileName = this.value; // Update global var
});

function updateLedgerSelect() {
  clearFilters();
  const select = document.getElementById("ledgerSelect");
  let ledgers = JSON.parse(VaultCloud.storage.getItem("ledgers") || "[]");
  
  // ✅ Remove duplicates
  ledgers = [...new Set(ledgers)].sort((a, b) => a.localeCompare(b));
  
  // ✅ Save cleaned list
  VaultCloud.storage.setItem("ledgers", JSON.stringify(ledgers));
  
  // ✅ Clear existing options
  select.innerHTML = "";
  
  // ✅ Re-populate options
  ledgers.forEach(name => {
    const option = document.createElement("option");
    option.value = name;
    option.textContent = name;
    if (name === currentLedgerKey) option.selected = true;
    select.appendChild(option);
  });
  
  // ✅ Update global var + UI
  fileName = currentLedgerKey;
  document.getElementById("filename").value = currentLedgerKey;
}

let creatingLedger = false;
async function createNewLedger() {
  if (!VaultCloud.ready || creatingLedger) return;
  creatingLedger = true;
  try {
  const ledgerName = await VaultDialog.input({
    title: "Create new ledger",
    message: "Give this ledger a name to organize its transactions and balance separately.",
    detail: "A zero-value Capital opening balance is created automatically.",
    confirmLabel: "Create ledger", icon: "fa-folder-plus",
    input: { label: "Ledger name", placeholder: "e.g. Business Bank", maxLength: 80, validate(name) {
      if (!VaultCloud.validName(name)) return "Choose a valid ledger name (1–80 characters; no reserved names).";
      const names = JSON.parse(VaultCloud.storage.getItem("ledgers") || "[]");
      if (names.includes(name)) return "A ledger with that name already exists.";
      return "";
    }}
  });
  if (ledgerName === null) return;
  let ledgers = [...new Set(JSON.parse(VaultCloud.storage.getItem("ledgers") || "[]"))];
  if (ledgers.includes(ledgerName) || !VaultCloud.validName(ledgerName)) return;
  if (editingId !== null) clearEntry();
  clearFilters();

  const newLedger = [{
    id: await generateTransactionId(getCurrentDate(), "Opening Balance", 0),
    createdAt: new Date().toISOString(),
    account: 'Capital',
    date: getCurrentDate(),
    desc: "Opening Balance",
    type: "income",
    amount: 0
  }];
  
  ledgers.push(ledgerName);
  VaultCloud.storage.setItem("ledgers", JSON.stringify(ledgers));
  VaultCloud.storage.setItem(ledgerName, JSON.stringify(newLedger));
  
  currentLedgerKey = ledgerName;
  fileName = ledgerName;
  document.getElementById("filename").value = fileName;
  
  VaultCloud.storage.setItem("currentLedgerKey", currentLedgerKey);
  ledger = newLedger;
  lastState = redoState = null;
  
  updateLedgerSelect();
  renderTable();
  renderCharts(ledger);
  } finally { creatingLedger = false; }
}
// 📥 Change selected ledger
document.getElementById("ledgerSelect").addEventListener("change", function(e) {
  const selected = e.target.value;
  if (!selected) return;
  if (editingId !== null) clearEntry();
  
  const data = JSON.parse(VaultCloud.storage.getItem(selected) || "[]");
  currentLedgerKey = selected;
  VaultCloud.storage.setItem("currentLedgerKey", currentLedgerKey);
  ledger = data;
  lastState = redoState = null;
  document.getElementById("filename").value = currentLedgerKey;
  
  renderTable();
  applyFilters();
  renderCharts(ledger);
});

function applySettings() {
  // Export settings were retired; report calculations remain unchanged.
  
  const range = document.getElementById("dateRange");
  range.value = getSetting('defaultFilter', "thisMonth");
  
  currencySymbol = getSetting('currencySymbol', "₹");
  
}
// ▶️ Init on load
// 🧠 Bind + New Ledger button
document.getElementById("newLedgerBtn").addEventListener("click", createNewLedger);

// 🕒 Helper: get today's date in yyyy-mm-dd
function getCurrentDate() {
  return new Date().toISOString().split("T")[0];
}

document.getElementById("filename").addEventListener("change", function() {
  const newName = this.value.trim();
  if (!VaultCloud.validName(newName)) { this.value = currentLedgerKey; return VaultDialog.notice({title:"Invalid ledger name",message:"Choose a valid ledger name (1–80 characters; no reserved names)."}); }
  if (newName === currentLedgerKey) return; // No change
  
  let ledgers = JSON.parse(VaultCloud.storage.getItem("ledgers") || "[]");
  if (ledgers.includes(newName)) {
    VaultDialog.notice({title:"Ledger already exists",message:"Choose a different name for this ledger."});
    this.value = currentLedgerKey;
    return;
  }
  
  // Rename in VaultCloud.storage
  const data = VaultCloud.storage.getItem(currentLedgerKey);
  VaultCloud.storage.setItem(newName, data);
  VaultCloud.storage.removeItem(currentLedgerKey);
  
  // Update ledger list
  ledgers = ledgers.map(name => name === currentLedgerKey ? newName : name);
  VaultCloud.storage.setItem("ledgers", JSON.stringify(ledgers));
  
  // Keep linked transfer references and budget preferences consistent after a rename.
  for (const name of ledgers) {
    const entries = JSON.parse(VaultCloud.storage.getItem(name) || "[]");
    for (const entry of entries) {
      if (entry.transferredFrom === currentLedgerKey) entry.transferredFrom = newName;
      if (entry.transferredTo === currentLedgerKey) entry.transferredTo = newName;
    }
    VaultCloud.storage.setItem(name, JSON.stringify(entries));
  }
  if (settings.budgetPreferredLedgers?.selected) {
    settings.budgetPreferredLedgers.selected = settings.budgetPreferredLedgers.selected.map(name => name === currentLedgerKey ? newName : name);
    VaultCloud.storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }
  lastState = redoState = null;
  ledger = JSON.parse(VaultCloud.storage.getItem(newName) || "[]");
  // Update key trackers
  currentLedgerKey = newName;
  fileName = newName;
  VaultCloud.storage.setItem("currentLedgerKey", newName);
  
  // Update UI
  updateLedgerSelect();
});

function deleteLedger(ledgerName) {
  // Remove from VaultCloud.storage
  VaultCloud.storage.removeItem(ledgerName);
  
  // Remove from ledger list
  let ledgers = JSON.parse(VaultCloud.storage.getItem("ledgers") || "[]");
  ledgers = ledgers.filter(key => key !== ledgerName);
  VaultCloud.storage.setItem("ledgers", JSON.stringify(ledgers));
  
  // Reset variables and UI
  ledger = [];
  currentLedgerKey = "";
  fileName = "";
  
  const ledgerSelect = document.getElementById("ledgerSelect");
  
  // If no ledgers left, create new untitled
  if (ledgers.length === 0) {
    const untitledKey = "Untitled";
    VaultCloud.storage.setItem("ledgers", JSON.stringify([untitledKey]));
    VaultCloud.storage.setItem(untitledKey, JSON.stringify([]));
    
    fileName = untitledKey;
    currentLedgerKey = untitledKey;
    ledger = [];
    VaultCloud.storage.setItem("currentLedgerKey", currentLedgerKey);
    renderTable();
    renderCharts();
  } else {
    // Load first remaining ledger
    currentLedgerKey = ledgers[0];
    fileName = currentLedgerKey.replace("ledger_", "");
    ledger = JSON.parse(VaultCloud.storage.getItem(currentLedgerKey)) || [];
    VaultCloud.storage.setItem("currentLedgerKey", currentLedgerKey);
    renderTable();
    renderCharts();
  }
  
  VaultCloud.storage.setItem("currentLedgerKey", currentLedgerKey);
  lastState = redoState = null;
  // ✅ Update UI elements
  ledgerSelect.value = currentLedgerKey; // ← set selected <option>
  updateLedgerSelect();
  document.getElementById("filename").value = fileName; // ← update filename input
  transactions.push(1);
  hasUnsavedChanges = true;
}
document.getElementById("deleteLedgerBtn").addEventListener("click", async () => {
  const name = currentLedgerKey;
  if (!name) return VaultDialog.notice({ title: "No ledger selected", message: "Select a ledger before deleting it." });
  const hasLinked = ledger.some(tx => tx.transactionType === "linked-transaction");
  if (hasLinked && !getSetting('allowDeleteLedger', false)) {
    return VaultDialog.notice({ title: "Ledger contains linked transfers", message: "Delete the linked transfers before deleting this ledger." });
  }
  const confirmed = await VaultDialog.confirm({
    title: "Delete ledger?",
    message: "This will remove the selected ledger and its transactions.",
    detail: name + (hasLinked ? "\nThis ledger contains linked transfers." : ""),
    confirmLabel: "Delete ledger",
    variant: "danger",
    icon: "fa-trash"
  });
  if (confirmed && currentLedgerKey === name) deleteLedger(name);
});




function generateReports(data) {
  let dailyTotals = {};
  let monthlyTotals = {};
  let yearlyTotals = {};
  let incomes = [];
  let expenses = [];
  
  data.forEach(txn => {
    let dateObj = new Date(txn.date);
    let dayKey = txn.date;
    let monthKey = `${dateObj.getFullYear()}-${String(dateObj.getMonth()+1).padStart(2,'0')}`;
    let yearKey = dateObj.getFullYear();
    
    // Group totals
    if (txn.type === "income") {
      incomes.push(txn.amount);
      dailyTotals[dayKey] = (dailyTotals[dayKey] || { income: 0, expense: 0 });
      dailyTotals[dayKey].income += txn.amount;
      
      monthlyTotals[monthKey] = (monthlyTotals[monthKey] || { income: 0, expense: 0 });
      monthlyTotals[monthKey].income += txn.amount;
      
      yearlyTotals[yearKey] = (yearlyTotals[yearKey] || { income: 0, expense: 0 });
      yearlyTotals[yearKey].income += txn.amount;
    } else {
      expenses.push(txn.amount);
      dailyTotals[dayKey] = (dailyTotals[dayKey] || { income: 0, expense: 0 });
      dailyTotals[dayKey].expense += txn.amount;
      
      monthlyTotals[monthKey] = (monthlyTotals[monthKey] || { income: 0, expense: 0 });
      monthlyTotals[monthKey].expense += txn.amount;
      
      yearlyTotals[yearKey] = (yearlyTotals[yearKey] || { income: 0, expense: 0 });
      yearlyTotals[yearKey].expense += txn.amount;
    }
  });
  
  // Averages
  const avgDailyIncome = (Object.values(dailyTotals).reduce((sum, day) => sum + day.income, 0) / Object.keys(dailyTotals).length) || 0;
  const avgDailyExpense = (Object.values(dailyTotals).reduce((sum, day) => sum + day.expense, 0) / Object.keys(dailyTotals).length) || 0;
  
  const avgMonthlyIncome = (Object.values(monthlyTotals).reduce((sum, m) => sum + m.income, 0) / Object.keys(monthlyTotals).length) || 0;
  const avgMonthlyExpense = (Object.values(monthlyTotals).reduce((sum, m) => sum + m.expense, 0) / Object.keys(monthlyTotals).length) || 0;
  
  const avgYearlyIncome = (Object.values(yearlyTotals).reduce((sum, y) => sum + y.income, 0) / Object.keys(yearlyTotals).length) || 0;
  const avgYearlyExpense = (Object.values(yearlyTotals).reduce((sum, y) => sum + y.expense, 0) / Object.keys(yearlyTotals).length) || 0;
  
  // Min/Max
  const highestIncome = incomes.length ? Math.max(...incomes) : 0;
  const lowestIncome = incomes.length ? Math.min(...incomes) : 0;
  const highestExpense = expenses.length ? Math.max(...expenses) : 0;
  const lowestExpense = expenses.length ? Math.min(...expenses) : 0;
  
  return {
    avgDailyIncome,
    avgDailyExpense,
    avgMonthlyIncome,
    avgMonthlyExpense,
    avgYearlyIncome,
    avgYearlyExpense,
    highestIncome,
    lowestIncome,
    highestExpense,
    lowestExpense
  };
}

function renderReports(data = ledger) {
  const reports = generateReports(data);
  const reportsDiv = document.getElementById("reportsOutput");
  reportsDiv.innerHTML = `
    <p class="line"><strong>Daily Avg:</strong> Income ${VaultCloud.escape(currencySymbol)} ${reports.avgDailyIncome.toFixed(2)}, Expense ${VaultCloud.escape(currencySymbol)} ${reports.avgDailyExpense.toFixed(2)}</p>
    <p class="line"><strong>Monthly Avg:</strong> Income ${VaultCloud.escape(currencySymbol)} ${reports.avgMonthlyIncome.toFixed(2)}, Expense ${VaultCloud.escape(currencySymbol)} ${reports.avgMonthlyExpense.toFixed(2)}</p>
    <p class="line"><strong>Yearly Avg:</strong> Income ${VaultCloud.escape(currencySymbol)} ${reports.avgYearlyIncome.toFixed(2)}, Expense ${VaultCloud.escape(currencySymbol)} ${reports.avgYearlyExpense.toFixed(2)}</p>
    <p class="line"><strong>Highest:</strong> Income ${VaultCloud.escape(currencySymbol)} ${reports.highestIncome}, Expense ${VaultCloud.escape(currencySymbol)} ${reports.highestExpense}</p>
    <p class="line"><strong>Lowest:</strong> Income ${VaultCloud.escape(currencySymbol)} ${reports.lowestIncome}, Expense ${VaultCloud.escape(currencySymbol)} ${reports.lowestExpense}</p>
  `;
}

function generateAdvancedReports(data = ledger) {
  // Separate income & expense transactions
  const incomes = data.filter(txn => txn.type === "income");
  const expenses = data.filter(txn => txn.type === "expense");
  
  // Top 5 incomes & expenses (with all details)
  const topIncomes = [...incomes].sort((a, b) => b.amount - a.amount).slice(0, 5);
  const topExpenses = [...expenses].sort((a, b) => b.amount - a.amount).slice(0, 5);
  
  // Frequent transactions (by account only)
  const accountCount = {};
  data.forEach(txn => {
    let account = txn.account?.trim() || "No Account";
    accountCount[account] = (accountCount[account] || 0) + 1;
  });
  const frequentTransactions = Object.entries(accountCount)
    .filter(([account, count]) => count > 1)
    .sort((a, b) => b[1] - a[1]);
  
  // Recurring transactions (same account + amount + type)
  const recurringMap = {};
  data.forEach(txn => {
    let account = txn.account?.trim() || "No Account";
    const key = JSON.stringify({ account, amount: txn.amount, type: txn.type });
    if (!recurringMap[key]) {
      recurringMap[key] = { ...txn, count: 0 };
    }
    recurringMap[key].count++;
  });
  
  const recurringTransactions = Object.values(recurringMap).filter(r => r.count > 1);
  
  return { topIncomes, topExpenses, frequentTransactions, recurringTransactions };
}

function renderAdvancedReports(data = ledger) {
  const { topIncomes, topExpenses, frequentTransactions, recurringTransactions } = generateAdvancedReports(data);
  
  // Top incomes
  document.getElementById("topIncomesList").innerHTML = topIncomes.length ?
    topIncomes
    .map(
      txn =>
      `<li>${VaultCloud.escape(txn.account)} | ${VaultCloud.escape(txn.desc)} – ${VaultCloud.escape(currencySymbol)} ${txn.amount} on ${VaultCloud.escape(txn.date)}</li>`
    )
    .join("") :
    "<li>No transactions found</li>";
  
  // Top expenses
  document.getElementById("topExpensesList").innerHTML = topExpenses.length ?
    topExpenses
    .map(
      txn =>
      `<li>${VaultCloud.escape(txn.account)} | ${VaultCloud.escape(txn.desc)} – ${VaultCloud.escape(currencySymbol)} ${txn.amount} on ${VaultCloud.escape(txn.date)}</li>`
    )
    .join("") :
    "<li>No transactions found</li>";
  
  // Frequent accounts
  document.getElementById("frequentList").innerHTML = frequentTransactions.length ?
    frequentTransactions
    .map(([account, count]) => `<li>${VaultCloud.escape(account)} – ${count} transactions</li>`)
    .join("") :
    "<li>No transactions found</li>";
  
  // Recurring
  document.getElementById("recurringList").innerHTML = recurringTransactions.length ?
    recurringTransactions
    .map(
      txn =>
      `<li>${VaultCloud.escape(txn.date)} | ${VaultCloud.escape(txn.account)} | ${VaultCloud.escape(txn.desc)} – ${VaultCloud.escape(currencySymbol)} ${txn.amount} (${txn.count} times)</li>`
    )
    .join("") :
    "<li>No transactions found</li>";
}

function generateUpcomingExpectations(data) {
  const now = new Date();
  const currentMonth = now.getMonth();
  const lastMonth = (currentMonth - 1 + 12) % 12;
  const currentYear = now.getFullYear();
  const lastMonthYear = lastMonth === 11 ? currentYear - 1 : currentYear;
  
  // Filter last month's transactions
  const lastMonthData = data.filter(txn => {
    const txnDate = new Date(txn.date);
    return txnDate.getMonth() === lastMonth && txnDate.getFullYear() === lastMonthYear;
  });
  
  // Group last month's transactions by desc + amount + type
  const recurringMap = {};
  lastMonthData.forEach(txn => {
    let desc = txn.desc?.trim() || "No Description";
    const key = JSON.stringify({ desc, amount: txn.amount, type: txn.type });
    recurringMap[key] = (recurringMap[key] || 0) + 1;
  });
  
  // Get current month's transactions
  const currentMonthData = data.filter(txn => {
    const txnDate = new Date(txn.date);
    return txnDate.getMonth() === currentMonth && txnDate.getFullYear() === currentYear;
  });
  const currentMonthKeys = new Set(
    currentMonthData.map(txn => JSON.stringify({ desc: txn.desc?.trim() || "No Description", amount: txn.amount, type: txn.type }))
  );
  
  // Expected transactions for this month (not yet recorded)
  const expectedTransactions = Object.entries(recurringMap)
    .filter(([key, count]) => count >= 1 && !currentMonthKeys.has(key))
    .map(([key]) => JSON.parse(key));
  
  return expectedTransactions;
}

function renderUpcomingExpectations(data = ledger) {
  const upcoming = generateUpcomingExpectations(data);
  
  document.getElementById("upcomingList").innerHTML = upcoming.length ?
    upcoming.map(txn => `<li>${VaultCloud.escape(txn.desc)} – ${VaultCloud.escape(currencySymbol)} ${txn.amount} (${VaultCloud.escape(txn.type)})</li>`).join("") :
    "<li>No upcoming expected transactions found</li>";
}


// ===== Special Insights =====
function updateSpecialInsights(data = ledger) {
  if (!data.length) {
    document.getElementById("highestIncome").innerHTML = "<strong>Highest Income:</strong> No data found";
    document.getElementById("highestExpense").innerHTML = "<strong>Highest Expense:</strong> No data found";
    document.getElementById("zeroDays").innerHTML = "<strong>Zero Spent Days:</strong> No data found";
    document.getElementById("incomeRatio").innerHTML = "<strong>Income Ratio:</strong> No data found";
    return;
  }
  
  // Highest Income
  let highestIncome = data.filter(t => t.type === "income").sort((a, b) => b.amount - a.amount)[0];
  document.getElementById("highestIncome").innerHTML =
    highestIncome ?
    `<strong>Highest Income:</strong> ${VaultCloud.escape(currencySymbol)} ${highestIncome.amount} (${VaultCloud.escape(highestIncome.desc)} on ${VaultCloud.escape(highestIncome.date)})` :
    "<strong>Highest Income:</strong> No data found";
  
  // Highest Expense
  let highestExpense = data.filter(t => t.type === "expense").sort((a, b) => b.amount - a.amount)[0];
  document.getElementById("highestExpense").innerHTML =
    highestExpense ?
    `<strong>Highest Expense:</strong> ${VaultCloud.escape(currencySymbol)} ${highestExpense.amount} (${VaultCloud.escape(highestExpense.desc)} on ${VaultCloud.escape(highestExpense.date)})` :
    "<strong>Highest Expense:</strong> No data found";
  
  // Zero Spent Days (list format)
  let expenseDates = new Set(data.filter(t => t.type === "expense").map(t => t.date));
  let allDates = new Set(data.map(t => t.date));
  let zeroSpentDays = [...allDates].filter(d => !expenseDates.has(d));
  
  if (zeroSpentDays.length) {
    document.getElementById("zeroDays").innerHTML =
      `<strong>Zero Spent Days:</strong><ul>${zeroSpentDays.map(date => `<li>${VaultCloud.escape(date)}</li>`).join("")}</ul>`;
  } else {
    document.getElementById("zeroDays").innerHTML = "<strong>Zero Spent Days:</strong> No data found";
  }
  
  // Income Ratio (Expense / Income * 100)
  let totalIncome = data.filter(t => t.type === "income").reduce((sum, t) => sum + t.amount, 0);
  let totalExpense = data.filter(t => t.type === "expense").reduce((sum, t) => sum + t.amount, 0);
  let ratio = totalIncome ? ((totalExpense / totalIncome) * 100).toFixed(1) : null;
  document.getElementById("incomeRatio").innerHTML =
    ratio !== null ?
    `<strong>Income Ratio:</strong> ${ratio}%` :
    "<strong>Income Ratio:</strong> No income data";
}

// Auto-update on changes
function refreshReports() {
  setToday();
  saveToLocalStorage();
  renderCharts();
  renderReports();
  renderAdvancedReports();
  updateSpecialInsights();
  buildFilterAccounts();
}

// Auto-download retired; snapshots are saved to NDC MongoDB.


function updateTxnCount() {

}


function scrollToTop(top = 0) {
  window.scrollTo({ top: top, behavior: 'smooth' });
}

function focusInput() {
  document.getElementById("desc").focus()
}
// Show button only when scrolled down
window.addEventListener('scroll', () => {
  const btn = document.getElementById('scrollTopBtn');
  if (window.scrollY > 200) {
    btn.classList.remove("hide");
    btn.classList.add("show");
  } else {
    btn.classList.remove("show");
    btn.classList.add("hide");
  }
});

// === Wealth Light Update ===
function updateWealthLight(income, expenses) {
  const light = document.getElementById("wealthLight");
  const title = document.getElementById("wealthTitle");
  if (!light) return;
  
  if (income >= expenses) {
    light.className = "wealth-light green";
    title.textContent = "Good financial health";
  } else if (income >= expenses * 0.7) {
    light.className = "wealth-light yellow";
    title.textContent = "Warning: More expenses than income";
  } else {
    light.className = "wealth-light red";
    title.textContent = "Danger: Too many expenses!";
  }
}

// === Smart Plan for Low Balance ===
function showLowBalancePlan(balance) {
  const alertDiv = document.getElementById("planSection");
  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth();
  const lowAmount = getSetting("planLimit", 500);
  const planLimit = document.getElementById("planLimit");
  if (planLimit) planLimit.textContent = lowAmount;
  // Get remaining days in this month
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const remainingDays = daysInMonth - today.getDate() + 1; // include today
  if (balance < 0) {
    alertDiv.style.display = "block";
    alertDiv.innerHTML = `
      <h2><i class="fa-solid fa-warning"></i> Low Balance Alert</h2>
      <p>Your balance is low</p>
      <p>Suggested expense plan for this Month:</p>
      <ul>
        <li>Total Remaining Days: ${remainingDays}</li>
        <li>Daily Allowance: 00</li>
      </ul>
      <p><b>Total Planned = No expenses per day until some income is received.</b></p>
    `;
    return;
  }
  if (balance < lowAmount && remainingDays > 0) {
    const perDay = Math.floor(balance / remainingDays);
    
    alertDiv.innerHTML = `
      <h2><i class="fa-solid fa-warning"></i> Low Balance Alert</h2>
      <p>Your balance is below ${VaultCloud.escape(currencySymbol + lowAmount)}.</p>
      <p>Suggested expense plan for this Month (equal split):</p>
      <ul>
        <li>Total Remaining Days: ${remainingDays}</li>
        <li>Daily Allowance: ~${VaultCloud.escape(currencySymbol + perDay)} per day</li>
      </ul>
      <p><b>Total Planned ${perDay + " x " + remainingDays}  = ${VaultCloud.escape(currencySymbol)} ${perDay * remainingDays}</b></p>
    `;
    alertDiv.style.display = "block";
  } else {
    alertDiv.style.display = "none";
  }
  alertDiv.style.display = getSetting('alertSection', true) ? 'block' : 'none';
}



document.addEventListener("vault-ready", async function() {
  Object.assign(settings, loadSettingsValues());
  applySettings();
  buildAccountSelector();
  
  let savedLedgers = JSON.parse(VaultCloud.storage.getItem("ledgers") || "[]");
  
  // Remove duplicates
  savedLedgers = [...new Set(savedLedgers)];
  
  // Save cleaned version
  VaultCloud.storage.setItem("ledgers", JSON.stringify(savedLedgers));
  
  // If no ledgers, create only one "Untitled"
  if (savedLedgers.length === 0) {
    const defaultLedger = [{
      id: await generateTransactionId(getCurrentDate(), "Opening Balance", 0),
      createdAt: new Date().toISOString(),
      date: getCurrentDate(),
      account: 'Capital',
      desc: "Opening Balance",
      type: "income",
      amount: 0
    }];
    const defaultName = "Untitled";
    savedLedgers.push(defaultName);
    VaultCloud.storage.setItem("ledgers", JSON.stringify(savedLedgers));
    VaultCloud.storage.setItem(defaultName, JSON.stringify(defaultLedger));
    VaultCloud.storage.setItem("currentLedgerKey", defaultName);
  }
  
  // Load the current ledger
  currentLedgerKey = VaultCloud.storage.getItem("currentLedgerKey") || "Untitled";
  let reportTarget = null;
  try {
    reportTarget = JSON.parse(sessionStorage.getItem("vault-report-target") || "null");
    sessionStorage.removeItem("vault-report-target");
    if (reportTarget?.ledgerKey) {
      let found = false;
      for (const name of savedLedgers) {
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(name));
        const key = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
        if (key === reportTarget.ledgerKey) { currentLedgerKey = name; found = true; break; }
      }
      if (found) VaultCloud.storage.setItem("currentLedgerKey", currentLedgerKey);
      else { reportTarget = null; void VaultDialog.notice({ title: "Ledger unavailable", message: "This ledger no longer exists." }); }
    }
  } catch { reportTarget = null; }
  ledger = JSON.parse(VaultCloud.storage.getItem(currentLedgerKey) || "[]");
  
  fileName = currentLedgerKey;
  document.getElementById("filename").value = fileName;
  document.getElementById("exportLedgerTransactions").addEventListener("click", () => VaultCloud.exportTransactions(document.getElementById("ledgerTransactionTable"), currentLedgerKey + "-transactions"));
  
  setToday();
  setDeafults()
  updateLedgerSelect();
  renderTable();
  renderCharts(ledger);
  buildFilterAccounts()
  handleDateRangeChange()
  if (reportTarget?.id) {
    const targetEntry = ledger.find(tx => tx.id === reportTarget.id);
    if (!targetEntry) void VaultDialog.notice({ title: "Transaction unavailable", message: "This transaction no longer exists in the selected ledger." });
    else if (reportTarget.action === "delete") deleteEntry(targetEntry.id, targetEntry.desc);
    else editEntry(targetEntry.id);
  }
});
