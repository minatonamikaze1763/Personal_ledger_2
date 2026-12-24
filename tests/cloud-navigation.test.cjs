"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const source = fs.readFileSync(require.resolve("../scripts/cloud.js"), "utf8");
const start = source.indexOf("  const storage = {");
const end = source.indexOf('  window.addEventListener("beforeunload"', start);
assert.ok(start !== -1 && end > start);
const adapterCode = source.slice(start, end);
function harness(isOwner) {
  let saves = 0;
  const state = Object.assign(Object.create(null), {
    ledgers: '["Current Account","Personal"]',
    currentLedgerKey: "Current Account", lastSelectedAccount: "Cash",
    "Current Account": "[]", Personal: "[]", vaultSettings: "{}"
  });
  const ctx = {
    ready: true, access: { isOwner }, state,
    LEGACY_KEYS: ["ledgers","currentLedgerKey","vaultSettings","lastSelectedAccount"],
    parse(value, fallback) { try { return JSON.parse(value) ?? fallback; } catch { return fallback; } },
    normalizeEntries: entries => entries,
    schedule() { saves++; }
  };
  vm.createContext(ctx);
  vm.runInContext(adapterCode + "\nglobalThis.adapter = storage;", ctx);
  return { adapter: ctx.adapter, get saves() { return saves; } };
}
for (const owner of [true, false]) {
  test((owner ? "owner" : "sub-user") + " ledger navigation never saves", () => {
    const h = harness(owner);
    assert.equal(h.saves, 0, "login is read-only");
    h.adapter.setItem("currentLedgerKey", "Personal");
    h.adapter.setItem("lastSelectedAccount", "Bank");
    assert.equal(h.adapter.getItem("currentLedgerKey"), "Personal");
    assert.equal(h.saves, 0, "switching must not call /state");
    h.adapter.removeItem("lastSelectedAccount");
    assert.equal(h.saves, 0);
    h.adapter.setItem("Personal", "[]");
    assert.equal(h.saves, 0, "unchanged data must not save");
    h.adapter.setItem("Personal", JSON.stringify([{id:"x1",amount:0.15,type:"income"}]));
    assert.equal(h.saves, 1, "new transaction still saves");
    h.adapter.setItem("vaultSettings", '{"currencySymbol":{"value":"₹"}}');
    assert.equal(h.saves, 2, "settings edits still save");
    h.adapter.removeItem("Personal");
    assert.equal(h.saves, 3, "ledger deletion still saves");
  });
}
