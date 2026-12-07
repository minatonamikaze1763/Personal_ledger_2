/* Client-side A4 transaction receipt. Uses the locally bundled NDC PDF engine. */
(function () {
  "use strict";
  const vendorUrl = new URL("../vendor/jspdf.umd.min.js?v=4c2d0de3bbf6", document.currentScript.src).href;
  const receiptTimeZone = "Asia/Kolkata";
  const missing = "Not recorded";
  const value = input => typeof input === "string" && input.trim() ? input.trim() : "";
  let enginePromise, opening = false, active = null;

  function formatTimestamp(input) {
    const text = value(input);
    // A date without a time cannot establish an actual historical timestamp.
    if (!text || !/T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/i.test(text)) return missing;
    const date = new Date(text);
    if (Number.isNaN(date.getTime())) return missing;
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: receiptTimeZone, day: "2-digit", month: "short", year: "numeric",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false
    }).format(date) + " IST (UTC+05:30)";
  }
  function formatDate(input) {
    const text = value(input);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return text || missing;
    const date = new Date(text + "T00:00:00Z");
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0,10) !== text) return text;
    return new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "2-digit", month: "short", year: "numeric" }).format(date);
  }
  function buildReceipt({ ledger, transaction, settings = {}, transactionId, linkedId = "", printedAt }) {
    const profile = settings.profile?.value || {};
    const organization = profile.type === "organization";
    const business = organization ? (profile.organization || {}) : {};
    const issuer = organization ? value(business.tradeName) || value(business.legalName) || value(profile.name) : value(profile.name);
    const identity = [];
    const add = (label, raw) => { if (value(raw)) identity.push([label, value(raw)]); };
    if (organization) {
      add("Legal business name", business.legalName);
      add("Trade / brand name", business.tradeName);
      add("Business constitution", business.entityType);
      add("GSTIN / tax registration", business.gstin);
      add("Business registration no.", business.registrationNumber);
      add("Business phone", business.businessPhone);
      add("Business email", business.businessEmail);
      add("Registered address", business.registeredAddress);
      add("Authorized contact", profile.name);
      add("Designation", profile.designation);
      add("Contact phone", profile.phone);
      add("Contact email", profile.email);
      if (!value(business.registeredAddress)) add("Contact address", profile.address);
    } else {
      add("Full name", profile.name);
      add("Designation", profile.designation);
      add("Phone", profile.phone);
      add("Email", profile.email);
      add("Address", profile.address);
    }
    if (!identity.length) identity.push(["Profile", "No profile details configured"]);
    const linked = transaction.transactionType === "linked-transaction";
    const type = String(transaction.type || "").toLowerCase();
    const direction = type === "income" ? "Credit" : type === "expense" ? "Debit" : value(transaction.type) || missing;
    const symbol = value(settings.currencySymbol?.value) || "₹";
    // Prefer unambiguous ISO currency labels in printable amounts (especially INR).
    const currency = ({ "₹":"INR", "€":"EUR", "£":"GBP", "₩":"KRW", "₽":"RUB", "₺":"TRY", "₱":"PHP", "฿":"THB", "₦":"NGN", "₫":"VND", "₴":"UAH", "₡":"CRC", "₲":"PYG", "₵":"GHS", "₸":"KZT", "₪":"ILS" })[symbol] || symbol;
    const numericAmount = Number(transaction.amount);
    const amount = Number.isFinite(numericAmount) ? currency + " " + new Intl.NumberFormat("en-IN", {minimumFractionDigits: 2, maximumFractionDigits: 2}).format(numericAmount) : missing;
    const entries = [
      ["Transaction ID", transactionId],
      ["Internal record reference", value(transaction.id) || missing],
      ["Transaction date", formatDate(transaction.date)],
      ["Ledger", ledger],
      ["Account", value(transaction.account) || missing],
      ["Type", direction],
      ["Amount", amount],
      ["Description", value(transaction.desc) || "No description"]
    ];
    if (linked) entries.push(
      ["Transfer from", value(transaction.transferredFrom) || missing],
      ["Transfer to", value(transaction.transferredTo) || missing],
      ["Linked transaction ID", linkedId || missing]
    );
    const times = [
      ["Created at (device-recorded)", formatTimestamp(transaction.createdAt)],
      ["Last edited (device-recorded)", formatTimestamp(transaction.updatedAt)],
      ["Print / PDF generated at", formatTimestamp(printedAt)]
    ];
    return {
      issuer: issuer || "Profile not configured",
      profileType: organization ? "Organization" : value(profile.name) ? "Individual" : "Not configured",
      identity, entries, times, transactionId, direction, amount
    };
  }

  function loadEngine() {
    if (window.jspdf?.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
    if (enginePromise) return enginePromise;
    enginePromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = vendorUrl;
      script.onload = () => window.jspdf?.jsPDF ? resolve(window.jspdf.jsPDF) : reject(new Error("PDF engine unavailable."));
      script.onerror = () => reject(new Error("The PDF engine could not be loaded."));
      document.head.append(script);
    }).catch(error => { enginePromise = null; throw error; });
    return enginePromise;
  }

  function createPdf(Pdf, model) {
    const pdf = new Pdf({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
    pdf.setProperties({ title: "Transaction receipt " + model.transactionId, author: "Vault Ledger", subject: "Ledger transaction receipt" });
    const left = 16, right = 194, bottom = 270, contentWidth = right - left;
    let y = 0;
    const ink = "#171714", muted = "#595750", line = "#d9d6cc", gold = "#b58a16";
    const mmPerPt = 25.4 / 72;
    // Standard PDF fonts preserve searchable Latin text; rasterize only lines containing
    // Unicode characters so native script/currency glyphs render without character loss.
    const isAscii = text => /^[\x20-\x7e]*$/.test(text);
    let measureCanvas;
    function nativeMeasure(text, size, bold) {
      measureCanvas ||= document.createElement("canvas");
      const ctx = measureCanvas.getContext("2d");
      if (!ctx) throw new Error("Text rendering unavailable.");
      const px = size * 96 / 72 * 3;
      ctx.font = (bold ? "600 " : "400 ") + px + "px Arial, sans-serif";
      return { ctx, px, width: ctx.measureText(text).width, font: ctx.font };
    }
    function measure(text, size, bold) {
      if (isAscii(text)) {
        pdf.setFont("helvetica", bold ? "bold" : "normal");
        pdf.setFontSize(size);
        return pdf.getTextWidth(text);
      }
      return nativeMeasure(text, size, bold).width / 3 * 25.4 / 96;
    }
    function textAt(text, x, top, size = 10, bold = false, color = ink) {
      text = String(text);
      if (!text) return;
      if (isAscii(text)) {
        pdf.setFont("helvetica", bold ? "bold" : "normal");
        pdf.setFontSize(size);
        pdf.setTextColor(color);
        pdf.text(text, x, top + size * mmPerPt * .83);
        return;
      }
      const { ctx, px, width, font } = nativeMeasure(text, size, bold);
      const canvas = measureCanvas;
      canvas.width = Math.ceil(width + 8);
      canvas.height = Math.ceil(px * 1.6 + 6);
      ctx.font = font; ctx.fillStyle = color; ctx.textBaseline = "top";
      ctx.fillText(text, 2, 1);
      pdf.addImage(canvas.toDataURL("image/png"), "PNG", x, top - .2, canvas.width / 3 * 25.4 / 96, canvas.height / 3 * 25.4 / 96);
    }
    function wrap(raw, width, size, bold = false) {
      if (String(raw || "").length > 40000) throw new Error("The transaction text is too long for a printable receipt.");
      const output = [];
      for (const paragraph of String(raw || "").split(/\r?\n/)) {
        const words = paragraph.split(/\s+/).filter(Boolean);
        let current = "";
        for (let word of words) {
          const candidate = current ? current + " " + word : word;
          if (measure(candidate, size, bold) <= width) { current = candidate; continue; }
          if (current) { output.push(current); current = ""; }
          if (measure(word, size, bold) <= width) { current = word; continue; }
          // Safely break very long identifiers, retaining all characters.
          const segments = typeof Intl.Segmenter === "function" ? Array.from(new Intl.Segmenter(undefined, {granularity:"grapheme"}).segment(word), part => part.segment) : Array.from(word);
          for (const segment of segments) {
            if (current && measure(current + segment, size, bold) > width) { output.push(current); current = ""; }
            current += segment;
          }
        }
        output.push(current);
      }
      return output.length ? output : [""];
    }
    function pageHeader(continuation = false) {
      pdf.setFillColor("#11110f");
      pdf.rect(0, 0, 210, 28, "F");
      pdf.setFillColor("#d9a91d"); pdf.rect(left, 8, 2, 12, "F");
      textAt("VAULT LEDGER", left + 6, 7, 15, true, "#ffffff");
      textAt("NEXT DIMENSION CUSTOMS", left + 6, 16.5, 8, false, "#e0dcd0");
      textAt(continuation ? "RECEIPT - CONTINUED" : "TRANSACTION RECEIPT", 130, 8, 10, true, "#f0cb55");
      textAt(model.transactionId, 130, 15.5, 10, false, "#ffffff");
      y = 37;
    }
    function ensure(height) {
      if (y + height > bottom) {
        if (pdf.getNumberOfPages() >= 50) throw new Error("The receipt is too long to generate safely.");
        pdf.addPage(); pageHeader(true);
      }
    }
    function section(title) {
      ensure(17);
      pdf.setFillColor("#f2f1ed"); pdf.rect(left, y, contentWidth, 8, "F");
      textAt(title, left + 3, y + 2, 10, true);
      y += 10;
    }
    function field(label, raw) {
      const labelWidth = 59, textX = left + labelWidth, max = right - textX - 2;
      const emphasis = label === "Amount" || label === "Transaction ID";
      const lines = wrap(raw, max, 10, emphasis);
      const labels = wrap(label, labelWidth - 4, 9);
      const count = Math.max(lines.length, labels.length);
      for (let i = 0; i < count; i++) {
        ensure(6);
        if (labels[i]) textAt(labels[i], left + 2, y + .5, 9, true, muted);
        if (lines[i]) textAt(lines[i], textX, y + .4, 10, emphasis);
        y += 5.2;
      }
      ensure(1);
      pdf.setDrawColor(line); pdf.setLineWidth(.2); pdf.line(left, y, right, y); y += 1;
    }
    pageHeader();
    for (const text of wrap(model.issuer, contentWidth, 16, true)) {
      ensure(8); textAt(text, left, y, 16, true); y += 8;
    }
    textAt(model.profileType.toUpperCase() + " PROFILE", left, y, 9, true, gold); y += 7;
    section("PROFILE DETAILS"); model.identity.forEach(([label, raw]) => field(label, raw));
    y += 3;
    section("TRANSACTION DETAILS"); model.entries.forEach(([label, raw]) => field(label, raw));
    y += 3;
    section("TIMESTAMPS"); model.times.forEach(([label, raw]) => field(label, raw));
    y += 3;
    ensure(12);
    for (const text of wrap("Computer-generated ledger record. Not a tax invoice or independent proof of payment. Profile details reflect the saved profile at the time of printing.", contentWidth, 8)) {
      ensure(5); textAt(text, left, y, 8, false, muted); y += 4.5;
    }
    const total = pdf.getNumberOfPages();
    for (let page = 1; page <= total; page++) {
      pdf.setPage(page);
      pdf.setDrawColor(line); pdf.line(left, 280, right, 280);
      textAt("Vault Ledger | " + model.transactionId, left, 283, 8, false, muted);
      textAt("Page " + page + " of " + total, 170, 283, 8, false, muted);
    }
    return pdf;
  }

  function showPreview(blob, transactionId) {
    const url = URL.createObjectURL(blob);
    const dialog = document.createElement("dialog");
    dialog.className = "vault-receipt-dialog";
    dialog.setAttribute("aria-labelledby", "vault-receipt-title");
    const header = document.createElement("div"); header.className = "receipt-preview-header";
    const heading = document.createElement("div");
    const title = document.createElement("h2"); title.id = "vault-receipt-title"; title.textContent = "Transaction receipt";
    const caption = document.createElement("p"); caption.textContent = transactionId + " · PDF print preview";
    heading.append(title, caption);
    const actions = document.createElement("div"); actions.className = "receipt-preview-actions";
    function link(label, icon, download) {
      const anchor = document.createElement("a"); anchor.className = "receipt-preview-link" + (download ? " receipt-download" : "");
      anchor.href = url;
      if (download) anchor.download = "Vault-Ledger-" + transactionId + ".pdf";
      else { anchor.target = "_blank"; anchor.rel = "noopener noreferrer"; }
      const glyph = document.createElement("i"); glyph.className = "fa-solid " + icon; glyph.setAttribute("aria-hidden", "true");
      anchor.append(glyph, document.createTextNode(label));
      return anchor;
    }
    const close = document.createElement("button"); close.type = "button"; close.textContent = "Close";
    close.addEventListener("click", () => dialog.close());
    actions.append(link("Open / print PDF", "fa-print", false), link("Download PDF", "fa-download", true), close);
    header.append(heading, actions);
    const frame = document.createElement("iframe");
    frame.className = "receipt-preview-frame"; frame.title = "Transaction receipt PDF preview";
    frame.src = url + "#toolbar=1&view=FitH";
    const hint = document.createElement("p"); hint.className = "receipt-preview-hint";
    hint.textContent = "Use the PDF viewer’s print button. If the preview is unavailable on your device, open or download the PDF.";
    dialog.append(header, frame, hint);
    dialog.addEventListener("close", () => {
      dialog.remove(); active = null;
      // Allow a just-opened PDF tab or download to finish loading before revocation.
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }, {once:true});
    document.body.append(dialog); active = dialog;
    try { dialog.showModal(); close.focus(); }
    catch (error) { dialog.remove(); active = null; URL.revokeObjectURL(url); throw error; }
  }

  async function open(ledger, original) {
    if (opening || active || !VaultCloud.ready) return;
    opening = true;
    try {
      if (!await VaultCloud.flush()) throw new Error("Save your pending changes before printing.");
      const records = JSON.parse(VaultCloud.storage.getItem(ledger) || "[]");
      const transaction = records.find(row => row.id === original.id && (original.transactionType !== "linked-transaction" || row.type === original.type));
      if (!transaction) throw new Error("This transaction is no longer available.");
      const transactionId = VaultCloud.transactionId(transaction);
      if (!/^TRAN\d{7}$/.test(transactionId)) throw new Error("The transaction ID has not been confirmed. Please sync and try again.");
      let linkedId = "";
      if (transaction.transactionType === "linked-transaction") {
        const other = transaction.type === "expense" ? transaction.transferredTo : transaction.transferredFrom;
        const otherEntries = JSON.parse(VaultCloud.storage.getItem(other) || "[]");
        const opposite = otherEntries.find(row => row.id === transaction.id && row.type !== transaction.type && row.transactionType === "linked-transaction");
        if (opposite) linkedId = VaultCloud.transactionId(opposite);
      }
      const settings = JSON.parse(VaultCloud.storage.getItem("vaultSettings") || "{}");
      const Pdf = await loadEngine();
      const model = buildReceipt({ ledger, transaction, settings, transactionId, linkedId, printedAt: new Date().toISOString() });
      const pdf = createPdf(Pdf, model);
      showPreview(pdf.output("blob"), transactionId);
    } catch (error) {
      await VaultDialog.notice({ title: "Receipt unavailable", message: error.message || "Unable to generate this receipt. Please try again." });
    } finally { opening = false; }
  }

  window.VaultReceipt = { open, buildReceipt, createPdf };
})();
