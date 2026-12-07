/* Shared branded, accessible confirmation dialogs. No browser confirm/alert fallback. */
(function () {
  "use strict";
  let active = false;

  function show({ title, message, detail = "", confirmLabel = "Confirm", cancelLabel = "Cancel", variant = "primary", icon = "", notice = false }) {
    if (active) return Promise.resolve(false);
    active = true;
    return new Promise(resolve => {
      const previousFocus = document.activeElement;
      const dialog = document.createElement("dialog");
      dialog.className = "vault-confirm-dialog";
      dialog.setAttribute("aria-labelledby", "vault-dialog-title");
      dialog.setAttribute("aria-describedby", detail ? "vault-dialog-message vault-dialog-detail" : "vault-dialog-message");
      const emblem = document.createElement("div");
      emblem.className = "vault-dialog-emblem" + (variant === "danger" ? " is-danger" : "");
      emblem.setAttribute("aria-hidden", "true");
      const glyph = document.createElement("i");
      glyph.className = "fa-solid " + (icon || (variant === "danger" ? "fa-triangle-exclamation" : "fa-circle-question"));
      emblem.append(glyph);
      const heading = document.createElement("h2");
      heading.id = "vault-dialog-title";
      heading.textContent = title;
      const body = document.createElement("p");
      body.id = "vault-dialog-message";
      body.textContent = message;
      dialog.append(emblem, heading, body);
      if (detail) {
        const note = document.createElement("p");
        note.id = "vault-dialog-detail";
        note.className = "vault-dialog-detail";
        note.textContent = detail;
        dialog.append(note);
      }
      const actions = document.createElement("div");
      actions.className = "vault-dialog-actions";
      const makeButton = (label, className) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = label;
        if (className) button.className = className;
        return button;
      };
      const cancel = makeButton(cancelLabel, "vault-dialog-cancel");
      const approve = makeButton(confirmLabel, variant === "danger" ? "danger-button" : "primary");
      if (!notice) actions.append(cancel);
      actions.append(approve);
      dialog.append(actions);
      let accepted = false, settled = false;
      function finish() {
        if (settled) return;
        settled = true;
        active = false;
        dialog.remove();
        if (previousFocus?.isConnected) previousFocus.focus();
        resolve(accepted);
      }
      cancel.addEventListener("click", () => dialog.close());
      approve.addEventListener("click", () => { accepted = true; dialog.close(); });
      dialog.addEventListener("cancel", event => { event.preventDefault(); dialog.close(); });
      dialog.addEventListener("close", finish, { once: true });
      document.body.append(dialog);
      try {
        dialog.showModal();
        (notice ? approve : cancel).focus();
      } catch { finish(); }
    });
  }

  window.VaultDialog = {
    confirm(options) { return show(options); },
    notice(options) { return show({ ...options, confirmLabel: "OK", notice: true }); }
  };
})();
