// ==========================================================================
// Shapers Hub BH — UI Feedback (Loading Overlay, Toasts, Confirm Modal)
// ==========================================================================

let loadingCount = 0;

function ensureLoadingOverlay() {
  let overlay = document.getElementById("sh-loading-overlay");
  if (overlay) return overlay;

  overlay = document.createElement("div");
  overlay.id = "sh-loading-overlay";
  overlay.className = "sh-loading-overlay";
  overlay.setAttribute("role", "status");
  overlay.setAttribute("aria-live", "polite");
  overlay.innerHTML = `
    <div class="sh-loading-card">
      <div class="sh-loader-ring-wrap" aria-hidden="true">
        <svg class="sh-loader-svg" viewBox="0 0 84 84">
          <circle class="sh-loader-track" cx="42" cy="42" r="36"></circle>
          <circle class="sh-loader-arc" cx="42" cy="42" r="36"></circle>
        </svg>
        <div class="sh-loader-badge">GS</div>
      </div>
      <p class="sh-loading-text" id="sh-loading-text">Carregando...</p>
    </div>
  `;
  document.body.appendChild(overlay);
  return overlay;
}

export function showLoading(message = "Carregando...") {
  const overlay = ensureLoadingOverlay();
  const textEl = document.getElementById("sh-loading-text");
  if (textEl) textEl.textContent = message;
  loadingCount++;
  overlay.classList.add("is-visible");
}

export function hideLoading(force = false) {
  loadingCount = force ? 0 : Math.max(0, loadingCount - 1);
  if (loadingCount > 0) return;

  const overlay = document.getElementById("sh-loading-overlay");
  if (overlay) {
    overlay.classList.remove("is-visible");
  }
}

export async function withLoading(message, asyncFn) {
  showLoading(message);
  try {
    return await asyncFn();
  } finally {
    hideLoading();
  }
}

// ==========================================================================
// Toast Notifications
// ==========================================================================

const TOAST_ICONS = {
  success: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`,
  error: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m15 9-6 6M9 9l6 6"/></svg>`,
  warning: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>`,
};

function ensureToastContainer() {
  let container = document.getElementById("sh-toast-container");
  if (container) return container;

  container = document.createElement("div");
  container.id = "sh-toast-container";
  container.className = "sh-toast-container";
  container.setAttribute("aria-live", "polite");
  document.body.appendChild(container);
  return container;
}

export function showToast(message, type = "success", duration = 3600) {
  const safeType = TOAST_ICONS[type] ? type : "success";
  const container = ensureToastContainer();

  const toast = document.createElement("div");
  toast.className = `sh-toast sh-toast--${safeType}`;
  toast.style.setProperty("--toast-duration", `${duration}ms`);
  toast.setAttribute("role", safeType === "error" ? "alert" : "status");

  const iconWrap = document.createElement("div");
  iconWrap.className = "sh-toast-icon";
  iconWrap.innerHTML = TOAST_ICONS[safeType];

  const body = document.createElement("div");
  body.className = "sh-toast-body";
  const msgEl = document.createElement("p");
  msgEl.className = "sh-toast-message";
  msgEl.textContent = message;
  body.appendChild(msgEl);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "sh-toast-close";
  closeBtn.setAttribute("aria-label", "Fechar notificação");
  closeBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M18 6 6 18M6 6l12 12"/></svg>`;

  const progress = document.createElement("div");
  progress.className = "sh-toast-progress";

  toast.append(iconWrap, body, closeBtn, progress);
  container.appendChild(toast);

  // Trigger CSS entrance transition
  requestAnimationFrame(() => {
    toast.classList.add("is-visible");
  });

  let removed = false;
  const dismiss = () => {
    if (removed) return;
    removed = true;
    toast.classList.remove("is-visible");
    toast.classList.add("is-leaving");
    setTimeout(() => toast.remove(), 260);
  };

  const timer = setTimeout(dismiss, duration);
  closeBtn.addEventListener("click", () => {
    clearTimeout(timer);
    dismiss();
  });
}

// ==========================================================================
// Custom Confirmation Modal (Promise<boolean>)
// ==========================================================================

export function confirmAction(
  title,
  description = "",
  {
    confirmText = "Excluir",
    cancelText = "Cancelar",
    destructive = true,
  } = {},
) {
  return new Promise((resolve) => {
    const existing = document.getElementById("sh-confirm-overlay");
    if (existing) existing.remove();

    const overlay = document.createElement("div");
    overlay.id = "sh-confirm-overlay";
    overlay.className = "sh-confirm-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-labelledby", "sh-confirm-title");

    overlay.innerHTML = `
      <div class="sh-confirm-card">
        <div class="sh-confirm-icon ${destructive ? "" : "is-primary"}">
          ${
            destructive
              ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>`
              : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg>`
          }
        </div>
        <h3 class="sh-confirm-title" id="sh-confirm-title"></h3>
        <p class="sh-confirm-desc" id="sh-confirm-desc"></p>
        <div class="sh-confirm-actions">
          <button type="button" class="sh-confirm-btn sh-confirm-btn--cancel" id="sh-confirm-cancel"></button>
          <button type="button" class="sh-confirm-btn ${destructive ? "sh-confirm-btn--danger" : "sh-confirm-btn--primary"}" id="sh-confirm-ok"></button>
        </div>
      </div>
    `;

    overlay.querySelector("#sh-confirm-title").textContent = title;
    const descEl = overlay.querySelector("#sh-confirm-desc");
    if (description) {
      descEl.textContent = description;
    } else {
      descEl.style.display = "none";
    }
    const cancelBtn = overlay.querySelector("#sh-confirm-cancel");
    const okBtn = overlay.querySelector("#sh-confirm-ok");
    cancelBtn.textContent = cancelText;
    okBtn.textContent = confirmText;

    document.body.appendChild(overlay);
    requestAnimationFrame(() => {
      overlay.classList.add("is-visible");
      okBtn.focus();
    });

    let settled = false;
    const close = (result) => {
      if (settled) return;
      settled = true;
      document.removeEventListener("keydown", onKeyDown);
      overlay.classList.remove("is-visible");
      setTimeout(() => overlay.remove(), 220);
      resolve(result);
    };

    const onKeyDown = (e) => {
      if (e.key === "Escape") close(false);
    };

    document.addEventListener("keydown", onKeyDown);
    cancelBtn.addEventListener("click", () => close(false));
    okBtn.addEventListener("click", () => close(true));
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) close(false);
    });
  });
}
