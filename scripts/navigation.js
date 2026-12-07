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
      const routes = [["index.html","fa-solid fa-house","Ledger"],["Routes/accounts.html","fa-solid fa-address-book","Accounts"],["Routes/masters.html","fa-solid fa-sitemap","Masters"],["Routes/transfer.html","fa-solid fa-right-left","Transfers"],["Routes/reports.html","fa-solid fa-chart-column","Reports"],["Routes/advreports.html","fa-solid fa-chart-line","Advanced reports"],["Routes/settings.html","fa-solid fa-gear","Settings"],["Routes/docs.html","fa-solid fa-book-open","Help"]];
      const current = location.pathname.replace(/\/$/, "/index.html");
      list.replaceChildren(...routes.map(([path, iconClass, label]) => {
        const li = document.createElement("li");
        const link = document.createElement("a");
        link.href = new URL(path, root).href;
        if (new URL(link.href).pathname === current) {
          link.classList.add("active");
          link.setAttribute("aria-current", "page");
        }
        const icon = document.createElement("i");
        icon.className = iconClass;
        icon.setAttribute("aria-hidden", "true");
        const span = document.createElement("span");
        span.textContent = label;
        link.append(icon, span);
        li.append(link);
        return li;
      }));
    }
    const setOpen = open => {
      nav.classList.toggle("is-open", open);
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
      const icon = toggle.querySelector("i");
      if (icon) icon.className = open ? "fa-solid fa-xmark" : "fa-solid fa-bars";
    };
    toggle.addEventListener("click", () => setOpen(!nav.classList.contains("is-open")));
    nav.querySelectorAll("a").forEach(link => link.addEventListener("click", () => setOpen(false)));
    document.addEventListener("click", event => { if (!shell.contains(event.target)) setOpen(false); });
    document.addEventListener("keydown", event => { if (event.key === "Escape" && nav.classList.contains("is-open")) { setOpen(false); toggle.focus(); } });
    window.matchMedia("(max-width:700px)").addEventListener("change", () => setOpen(false));
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initializeNavigation, { once:true });
  else initializeNavigation();
})();
