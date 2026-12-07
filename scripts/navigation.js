"use strict";
// Shared navigation only; the finance calculations are owned by their original page scripts.
(function () {
  document.addEventListener("DOMContentLoaded", () => {
    const hamburger = document.getElementById("hamburger");
    const links = document.getElementById("navLinks");
    hamburger?.addEventListener("click", () => {
      links?.classList.toggle("active");
      hamburger.setAttribute("aria-expanded", String(links?.classList.contains("active")));
    });
    const path = location.pathname.split("/").pop() || "index.html";
    links?.querySelectorAll("a").forEach(anchor => {
      if (anchor.getAttribute("href")?.split("/").pop() === path) anchor.classList.add("active");
    });
  });
})();