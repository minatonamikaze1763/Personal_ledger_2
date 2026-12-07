"use strict";
/* Vault Ledger: authenticated, server-authoritative storage. Browser storage is only read for one-time migration. */
(function () {
  const API = "https://server.nextdimensioncustoms.in/api/vault-ledger";
  const AUTH_KEY = "ndc_vault_session";
  const LEGACY_KEYS = ["ledgers", "currentLedgerKey", "vaultSettings", "lastSelectedAccount"];
  const token = () => sessionStorage.getItem(AUTH_KEY) || "";
  let ready = false, revision = 0, flushing = null, pending = false, suspended = false, lastError = "", writeTimer = 0;
  const state = Object.create(null);
  const oldValue = key => { try { return window.localStorage.getItem(key); } catch { return null; } };
  const validName = key => typeof key === "string" && !!key.trim() && key.length <= 80 && !LEGACY_KEYS.includes(key) && !["__proto__", "constructor", "prototype", "lastSavedTxnCount"].includes(key);
  function parse(value, fallback) { try { return JSON.parse(value) ?? fallback; } catch { return fallback; } }
  const legacySnapshot = () => {
    const rawNames = parse(oldValue("ledgers"), []);
    const names = Array.isArray(rawNames) ? [...new Set(rawNames.filter(validName))] : [];
    const data = Object.create(null);
    names.filter(n => typeof n === "string").forEach(n => { data[n] = parse(oldValue(n), []); });
    return { ledgers: names, data, currentLedgerKey: names.includes(oldValue("currentLedgerKey")) ? oldValue("currentLedgerKey") : names[0] || "", settings: parse(oldValue("vaultSettings"), {}), lastSelectedAccount: oldValue("lastSelectedAccount") || "" };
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
    const data = Object.create(null);
    names.forEach(name => { data[name] = parse(state[name], []); });
    return { ledgers: names, data, currentLedgerKey: names.includes(state.currentLedgerKey) ? state.currentLedgerKey : names[0] || "", settings: parse(state.vaultSettings, {}), lastSelectedAccount: state.lastSelectedAccount || "", revision };
  }
  function schedule() {
    if (!ready || suspended) return;
    pending = true;
    banner("Saving to NDC Cloud…");
    clearTimeout(writeTimer);
    writeTimer = setTimeout(() => { if (!flushing) void flush(); }, 180);
  }
  function flush() {
    clearTimeout(writeTimer);
    if (flushing) return flushing;
    if (!pending) return Promise.resolve(true);
    flushing = (async () => {
      while (pending) {
        pending = false;
        try {
          const result = await api("/state", "PUT", snapshot());
          revision = result.revision;
          lastError = "";
          banner("Saved securely to NDC Cloud");
          const retry = document.getElementById("vault-retry");
          if (retry) retry.hidden = true;
        } catch (err) {
          pending = true;
          lastError = err.message;
          banner("Save failed: " + err.message + " — your changes remain unsaved.", true);
          let retry = document.getElementById("vault-retry");
          if (!retry) {
            retry = document.createElement("button");
            retry.id = "vault-retry";
            retry.textContent = "Retry save";
            document.body.prepend(retry);
            retry.onclick = () => void flush();
          }
          retry.hidden = false;
          return false;
        }
      }
      return true;
    })().finally(() => { flushing = null; });
    return flushing;
  }
  // Explicit memory-only adapter. No financial data is written to browser storage.
  const storage = {
    getItem(key) { return ready && Object.hasOwn(state, String(key)) ? state[String(key)] : null; },
    setItem(key, value) {
      if (!ready) throw new Error("Vault data is not loaded. Sign in first.");
      key = String(key); value = String(value);
      if (state[key] === value) return;
      state[key] = value; schedule();
    },
    removeItem(key) {
      if (!ready) throw new Error("Vault data is not loaded. Sign in first.");
      if (Object.hasOwn(state, key)) { delete state[key]; schedule(); }
    }
  };
  window.addEventListener("beforeunload", event => {
    if (pending || flushing) { event.preventDefault(); event.returnValue = ""; }
  });
  document.addEventListener("click", async event => {
    const link = event.target.closest("a[href]");
    if (!link || !ready || (!pending && !flushing) || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || link.target === "_blank" || link.origin !== location.origin) return;
    event.preventDefault();
    if (await flush()) location.assign(link.href);
  });
  // Keep the historical browser data available only for an explicit authenticated import.
  // Never expose previously stored ledgers to the new account automatically.
  function authUI() {
    const overlay = document.createElement("div");
    overlay.id = "vault-auth-overlay";
    overlay.innerHTML = `<div class="vault-auth-card"><div class="vault-auth-eyebrow">NEXT DIMENSION CUSTOMS</div><h1>Vault <span>Ledger</span></h1><p>Sign in to manage your finances securely.</p><form id="vault-auth-form"><label>Username<input required id="vault-username" autocomplete="username" minlength="3" maxlength="32" placeholder="Enter username"></label><label>Password<input required type="password" id="vault-password" autocomplete="current-password" minlength="12" placeholder="Enter password"></label><div id="vault-auth-error" role="alert"></div><button class="primary-button" id="vault-login-button" type="submit">Sign in</button><button class="vault-switch" type="button" id="vault-register-button">Create an account</button></form></div>`;
    document.body.appendChild(overlay);
    for (const child of document.body.children) if (child !== overlay) child.inert = true;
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
        else { const result = await api("/login", "POST", { username, password }); sessionStorage.setItem(AUTH_KEY, result.token); await load(); overlay.remove(); for (const child of document.body.children) child.inert = false; document.documentElement.classList.remove("vault-loading"); document.dispatchEvent(new Event("vault-ready")); }
      } catch (err) { sessionStorage.removeItem(AUTH_KEY); overlay.querySelector("#vault-auth-error").textContent = err.message; }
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
  window.VaultCloud = { storage, validName, escape(value) { return String(value ?? "").replace(/[&<>"\x27]/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","\x27":"&#39;"})[ch]); }, get ready() { return ready; }, flush, async logout() { if (!await flush()) return; try { await api("/logout", "POST"); } catch (error) { banner("Sign-out failed: " + error.message, true); return; } sessionStorage.removeItem(AUTH_KEY); location.reload(); } };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize, { once: true }); else void initialize();
})();