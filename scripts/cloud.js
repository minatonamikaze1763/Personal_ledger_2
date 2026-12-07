"use strict";
/* Vault Ledger: authenticated, server-authoritative storage. Browser storage is only read for one-time migration. */
(function () {
  const API = "https://server.nextdimensioncustoms.in/api/vault-ledger";
  const AUTH_KEY = "ndc_vault_session";
  const LEGACY_KEYS = ["ledgers", "currentLedgerKey", "vaultSettings", "lastSelectedAccount"];
  const token = () => sessionStorage.getItem(AUTH_KEY) || "";
  let ready = false, revision = 0, flushing = false, pending = false, suspended = false, lastError = "", writeTimer = 0;
  const state = Object.create(null);
  const nativeStorage = window.localStorage;
  const originalGet = Storage.prototype.getItem;
  const originalSet = Storage.prototype.setItem;
  const originalRemove = Storage.prototype.removeItem;


  const oldValue = key => originalGet.call(nativeStorage, key);
  const legacyNames = parse(oldValue("ledgers"), []);
  const isDataKey = key => key in state || LEGACY_KEYS.includes(key) || (Array.isArray(legacyNames) && legacyNames.includes(key)) || key.startsWith("fileName_") || key === "lastSavedTxnCount";
  function parse(value, fallback) { try { return JSON.parse(value); } catch { return fallback; } }
  const legacySnapshot = () => {
    const names = parse(oldValue("ledgers"), []);
    const data = {};
    names.filter(n => typeof n === "string").forEach(n => { data[n] = parse(oldValue(n), []); });
    return { ledgers: names, data, currentLedgerKey: oldValue("currentLedgerKey") || names[0] || "", settings: parse(oldValue("vaultSettings"), {}), lastSelectedAccount: oldValue("lastSelectedAccount") || "" };
  };
  async function api(path, method = "GET", body) {
    const response = await fetch(API + path, { method, headers: { "Content-Type": "application/json", ...(token() ? { Authorization: "Bearer " + token() } : {}) }, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store" });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "Request failed (" + response.status + ")");
    return result;
  }
  function banner(message, error = false) {
    let el = document.getElementById("vault-status");
    if (!el) { el = document.createElement("div"); el.id = "vault-status"; document.body.prepend(el); }
    el.textContent = message;
    el.className = error ? "vault-status error" : "vault-status";
  }
  function view(snapshot) {
    suspended = true;
    Object.keys(state).forEach(key => delete state[key]);
    state.ledgers = JSON.stringify(snapshot.ledgers || []);
    for (const name of snapshot.ledgers || []) state[name] = JSON.stringify((snapshot.data || {})[name] || []);
    state.currentLedgerKey = snapshot.currentLedgerKey || (snapshot.ledgers || [])[0] || "";
    state.vaultSettings = JSON.stringify(snapshot.settings || {});
    state.lastSelectedAccount = snapshot.lastSelectedAccount || "";
    suspended = false;
    revision = snapshot.revision || 0;
    ready = true;
  }
  function snapshot() {
    const names = parse(state.ledgers, []);
    const data = {};
    names.forEach(name => { data[name] = parse(state[name], []); });
    return { ledgers: names, data, currentLedgerKey: state.currentLedgerKey || names[0] || "", settings: parse(state.vaultSettings, {}), lastSelectedAccount: state.lastSelectedAccount || "", revision };
  }
  function schedule() {
    if (!ready || suspended) return;
    pending = true;
    clearTimeout(writeTimer);
    writeTimer = setTimeout(() => { if (!flushing) void flush(); }, 180);
  }
  async function flush() {
    if (flushing) return;
    clearTimeout(writeTimer);
    flushing = true;
    while (pending) {
      pending = false;
      const data = snapshot();
      try {
        const result = await api("/state", "PUT", data);
        revision = result.revision;
        lastError = "";
        banner("Saved securely to NDC Cloud");
        const retry = document.getElementById("vault-retry");
        if (retry) retry.hidden = true;
      } catch (err) {
        pending = false;
        lastError = err.message;
        banner("Save failed: " + err.message + " — changes are not stored. Reload only after resolving this.", true);
        document.querySelectorAll("button, input, select").forEach(e => { if (e.id !== "vault-retry" && !e.closest("#vault-auth-overlay")) e.disabled = true; });
        let retry = document.getElementById("vault-retry");
        if (!retry) { retry = document.createElement("button"); retry.id = "vault-retry"; retry.textContent = "Retry save"; document.body.prepend(retry); retry.onclick = () => { pending = true; lastError = ""; document.querySelectorAll("button, input, select").forEach(e => { if (!e.closest("#vault-auth-overlay")) e.disabled = false; }); void flush(); }; }
        retry.hidden = false;
        break;
      }
    }
    flushing = false;
    if (pending && !lastError) { clearTimeout(writeTimer); writeTimer = setTimeout(() => void flush(), 180); }
  }
  // Preserve synchronous ledger calculations while routing changes to the authenticated API.
  Storage.prototype.getItem = function (key) {
    if (this === nativeStorage && isDataKey(String(key))) return ready && Object.prototype.hasOwnProperty.call(state, String(key)) ? state[String(key)] : null;
    return originalGet.call(this, key);
  };
  Storage.prototype.setItem = function (key, value) {
    if (this === nativeStorage && isDataKey(String(key))) { if (!ready) throw new Error("Vault data is not loaded. Sign in first."); state[String(key)] = String(value); schedule(); return; }
    return originalSet.call(this, key, value);
  };
  Storage.prototype.removeItem = function (key) {
    if (this === nativeStorage && isDataKey(String(key))) { if (!ready) throw new Error("Vault data is not loaded. Sign in first."); delete state[String(key)]; schedule(); return; }
    return originalRemove.call(this, key);
  };
  // Keep the historical browser data available only for an explicit authenticated import.
  // Never expose previously stored ledgers to the new account automatically.
  function authUI() {
    const overlay = document.createElement("div");
    overlay.id = "vault-auth-overlay";
    overlay.innerHTML = `<div class="vault-auth-card"><div class="vault-auth-eyebrow">NEXT DIMENSION CUSTOMS</div><h1>Vault <span>Ledger</span></h1><p>Sign in to manage your finances securely.</p><form id="vault-auth-form"><label>Username<input required id="vault-username" autocomplete="username" minlength="3" maxlength="32" placeholder="Enter username"></label><label>Password<input required type="password" id="vault-password" autocomplete="current-password" minlength="12" placeholder="Enter password"></label><div id="vault-auth-error" role="alert"></div><button class="primary-button" id="vault-login-button" type="submit">Sign in</button><button class="vault-switch" type="button" id="vault-register-button">Create an account</button></form></div>`;
    document.body.appendChild(overlay);
    let registering = false;
    overlay.querySelector("#vault-register-button").onclick = () => { registering = !registering; overlay.querySelector("#vault-login-button").textContent = registering ? "Create account" : "Sign in"; overlay.querySelector("#vault-register-button").textContent = registering ? "Already have an account? Sign in" : "Create an account"; };
    overlay.querySelector("#vault-auth-form").onsubmit = async event => {
      event.preventDefault();
      const username = overlay.querySelector("#vault-username").value.trim();
      const password = overlay.querySelector("#vault-password").value;
      const button = overlay.querySelector("#vault-login-button");
      button.disabled = true;
      try {
        if (registering) { await api("/register", "POST", { username, password }); registering = false; overlay.querySelector("#vault-login-button").textContent = "Sign in"; overlay.querySelector("#vault-register-button").textContent = "Create an account"; overlay.querySelector("#vault-auth-error").textContent = "Account created. Sign in now."; }
        else { const result = await api("/login", "POST", { username, password }); sessionStorage.setItem(AUTH_KEY, result.token); overlay.remove(); await load(); document.dispatchEvent(new Event("vault-ready")); document.documentElement.classList.remove("vault-loading"); }
      } catch (err) { overlay.querySelector("#vault-auth-error").textContent = err.message; }
      finally { button.disabled = false; }
    };
  }
  async function load() {
    const result = await api("/state");
    const old = legacySnapshot();
    const oldHasData = old.ledgers.some(name => (old.data[name] || []).length);
    if (result.revision === 0 && oldHasData) {
      const approve = confirm("Existing browser ledgers were found. Import them securely into this account? They will not be deleted from this device.");
      if (approve) {
        try { const saved = await api("/state", "PUT", { ...old, revision: 0 }); view({ ...old, revision: saved.revision }); }
        catch (err) { throw new Error("Legacy import failed: " + err.message); }
      } else { view(result); }
    } else { view(result); }
    banner("Connected to NDC Cloud");
  }
  async function initialize() {
    document.documentElement.classList.add("vault-loading");
    try { if (!token()) throw new Error("Sign in required"); await load(); document.documentElement.classList.remove("vault-loading"); document.dispatchEvent(new Event("vault-ready")); }
    catch (error) { sessionStorage.removeItem(AUTH_KEY); document.documentElement.classList.remove("vault-loading"); authUI(); if (error.message !== "Sign in required") banner(error.message, true); }
  }
  window.VaultCloud = { api, initialize, get ready() { return ready; }, flush, async logout() { try { await api("/logout", "POST"); } finally { sessionStorage.removeItem(AUTH_KEY); location.reload(); } } };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize, { once: true }); else void initialize();
})();