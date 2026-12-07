"use strict";
// Shared responsive navigation. Preserve native links and cloud-save interception.
(function () {
  function initializeNavigation() {
    const toggle = document.getElementById("hamburger");
    const nav = document.getElementById("vaultNavigation");
    const shell = document.querySelector(".vault-shell");
    if (!toggle || !nav || !shell) return;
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
