import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signOut,
  updateProfile,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  collection,
  addDoc,
  deleteDoc,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  arrayUnion,
  arrayRemove,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  showLoading,
  hideLoading,
  withLoading,
  showToast,
  confirmAction,
} from "./ui-feedback.js";

const firebaseConfig = {
  // nosemgrep: generic.secrets.security.detected-generic-api-key.detected-generic-api-key
  apiKey: "AIzaSyBpAP0oi350eFK5erxNbWnZubCnX41YH6E",
  authDomain: "shapers-hub-bh-42ff1.firebaseapp.com",
  projectId: "shapers-hub-bh-42ff1",
  storageBucket: "shapers-hub-bh-42ff1.firebasestorage.app",
  messagingSenderId: "117193821879",
  appId: "1:117193821879:web:a74c46e71bc56feb3f8732",
  measurementId: "G-F375Y8YKM8",
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const ADMIN_EMAILS = [
  "ribeiro.joaovit123@gmail.com",
  "daniel.salgado.m.007@gmail.com",
];
const isAdminEmail = (email) =>
  ADMIN_EMAILS.includes(String(email || "").trim().toLowerCase());

let currentUser = null;
let currentProfile = {};
let isAdmin = false;
let allTasks = [];
let allFrentes = [];
let allNotifications = [];
let allShapers = [];
let selectedNotifIds = new Set();
let adminMembersFilter = "Todas";
let activeFrente = "Todas";
let activeStatus = null; // null | "pending" | "urgent" | "done"
let currentView = "inicio";
let selectedTaskId = null;
let editingTaskId = null;
let pendingPhotoDataUrl = "";

// Helper seguro para pegar elementos sem travar o script
const $ = (id) => document.getElementById(id);
const on = (id, event, handler) => {
  const el = $(id);
  if (el) el.addEventListener(event, handler);
};

// Views (telas completas, sem modais)
const mainHeader = $("main-header");
const views = {
  inicio: $("view-inicio"),
  detalhes: $("view-detalhes"),
  frentes: $("view-frentes"),
  alertas: $("view-alertas"),
  perfil: $("view-perfil"),
  "nova-tarefa": $("view-nova-tarefa"),
  "nova-frente": $("view-nova-frente"),
};

// Elementos comuns
const userGreeting = $("user-greeting");
const userAvatar = $("user-avatar");
const bellBadge = $("bell-badge");
const sidebarAlertBadge = $("sidebar-alert-badge");
const fabAdd = $("fab-add");
const btnNewTaskDesktop = $("btn-new-task-desktop") || $("btn-new-desktop");
const btnOpenNewFrente = $("btn-open-new-frente") || $("btn-open-frente-modal");

// Cards de resumo (Pendentes, Urgentes, Concluídas)
const statPendingCard = $("count-pending")?.closest(".stat-card");
const statUrgentCard = $("count-urgent")?.closest(".stat-card");
const statDoneCard = $("count-done")?.closest(".stat-card");

function bindStatCardFilters() {
  const map = [
    { el: statPendingCard, status: "pending" },
    { el: statUrgentCard, status: "urgent" },
    { el: statDoneCard, status: "done" },
  ];

  map.forEach(({ el, status }) => {
    if (!el) return;
    el.addEventListener("click", () => {
      activeStatus = activeStatus === status ? null : status;
      updateStatCardsUI();
      renderMural();
    });
  });
}
// Rolar os chips de filtro horizontalmente com a rodinha do mouse
const filterChipsWrap = $("filter-chips");
if (filterChipsWrap) {
  filterChipsWrap.addEventListener(
    "wheel",
    (e) => {
      if (filterChipsWrap.scrollWidth > filterChipsWrap.clientWidth) {
        e.preventDefault();
        filterChipsWrap.scrollLeft += e.deltaY;
      }
    },
    { passive: false },
  );
}

function updateStatCardsUI() {
  statPendingCard?.classList.toggle(
    "active-filter",
    activeStatus === "pending",
  );
  statUrgentCard?.classList.toggle("active-filter", activeStatus === "urgent");
  statDoneCard?.classList.toggle("active-filter", activeStatus === "done");
}

bindStatCardFilters();

// 1. Autenticação e carregamento inicial
const initialLoadState = {
  frentes: false,
  mural: false,
  notificacoes: false,
  done: false,
};

function markInitialLoaded(key) {
  if (initialLoadState.done) return;
  initialLoadState[key] = true;
  if (
    initialLoadState.frentes &&
    initialLoadState.mural &&
    initialLoadState.notificacoes
  ) {
    initialLoadState.done = true;
    hideLoading(true);
  }
}

showLoading("Carregando...");

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    window.location.href = "index.html";
    return;
  }

  currentUser = user;
  isAdmin = isAdminEmail(user.email);

  try {
    const userSnap = await getDoc(doc(db, "shapers", user.uid));
    currentProfile = userSnap.exists() ? userSnap.data() : {};
  } catch (err) {
    console.error("Erro ao buscar perfil no Firestore:", err);
    currentProfile = {};
  }

  if (isAdmin) {
    fabAdd?.classList.remove("hidden");
    btnNewTaskDesktop?.classList.remove("hidden");
    btnOpenNewFrente?.classList.remove("hidden");
    $("profile-role-badge")?.classList.remove("hidden");
    $("admin-members-panel")?.classList.remove("hidden");
    listenToShapers();
  }

  applyProfileToUI();
  listenToFrentes();
  listenToMural();
  listenToNotifications();
});

function applyProfileToUI() {
  const fullName =
    currentProfile.name ||
    currentUser.displayName ||
    currentUser.email.split("@")[0];
  const firstName = fullName.split(" ")[0];
  const photo = currentProfile.photoURL || currentUser.photoURL || "";

  if (userGreeting) userGreeting.textContent = `Olá, ${firstName}! 👋`;
  if (userAvatar) setAvatar(userAvatar, photo, fullName);

  const previewAvatar = $("profile-avatar-preview");
  if (previewAvatar) setAvatar(previewAvatar, photo, fullName);

  const nameInput = $("profile-name-input");
  const emailInput = $("profile-email-input");
  const phoneInput = $("profile-phone-input");

  if (nameInput) nameInput.value = fullName;
  if (emailInput) emailInput.value = currentUser.email || "";
  if (phoneInput) phoneInput.value = currentProfile.phone || "";
}

function setAvatar(el, photo, name) {
  if (!el) return;
  const safePhoto = isSafeImageSrc(photo);
  if (safePhoto) {
    const img = document.createElement("img");
    img.src = safePhoto;
    img.alt = String(name || "Avatar");
    el.replaceChildren(img);
  } else {
    el.textContent = getInitials(name);
  }
}

// 2. Navegação sem modais sobrepostos
function showView(viewName) {
  currentView = viewName;

  Object.entries(views).forEach(([key, el]) => {
    if (el) el.classList.toggle("hidden", key !== viewName);
  });

  if (mainHeader) {
    mainHeader.classList.toggle("hidden", viewName !== "inicio");
  }

  document.querySelectorAll(".nav-item, .bottom-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === viewName);
  });

  if (fabAdd) {
    if (isAdmin && (viewName === "inicio" || viewName === "frentes")) {
      fabAdd.classList.remove("hidden");
    } else {
      fabAdd.classList.add("hidden");
    }
  }

  window.scrollTo({ top: 0, behavior: "instant" });
}

document.querySelectorAll(".nav-item, .bottom-item").forEach((btn) => {
  btn.addEventListener("click", () => showView(btn.dataset.view));
});

on("btn-bell", "click", () => showView("alertas"));
on("user-avatar", "click", () => showView("perfil"));

function openNewTaskForm() {
  editingTaskId = null;
  const form = $("task-form");
  if (form) form.reset();
  const btn = $("btn-save-task");
  if (btn) btn.textContent = "Publicar no Mural";
  const heading = views["nova-tarefa"]?.querySelector("h2, h1");
  if (heading) heading.textContent = "Novo aviso / tarefa";
  showView("nova-tarefa");
}

function openEditTaskForm(taskId) {
  const task = allTasks.find((t) => t.id === taskId);
  if (!task || !isAdmin) return;

  editingTaskId = task.id;
  if ($("task-title")) $("task-title").value = task.title || "";
  if ($("task-desc")) $("task-desc").value = task.description || "";
  if ($("task-frente")) $("task-frente").value = task.frente || "Geral";
  if ($("task-priority")) $("task-priority").value = task.priority || "Normal";
  if ($("task-deadline")) {
    const rawDeadline = task.deadline || "";
    $("task-deadline").value = /^\d{4}-\d{2}-\d{2}$/.test(rawDeadline)
      ? `${rawDeadline}T23:59`
      : rawDeadline;
  }
  if ($("task-link")) $("task-link").value = task.link || "";

  const btn = $("btn-save-task");
  if (btn) btn.textContent = "Salvar alterações";
  const heading = views["nova-tarefa"]?.querySelector("h2, h1");
  if (heading) heading.textContent = "Editar aviso / tarefa";

  showView("nova-tarefa");
}

if (fabAdd) {
  fabAdd.addEventListener("click", () => {
    if (currentView === "frentes") showView("nova-frente");
    else openNewTaskForm();
  });
}

if (btnNewTaskDesktop) {
  btnNewTaskDesktop.addEventListener("click", openNewTaskForm);
}

if (btnOpenNewFrente) {
  btnOpenNewFrente.addEventListener("click", () => showView("nova-frente"));
}

on("btn-cancel-nova-tarefa", "click", () => {
  editingTaskId = null;
  showView("inicio");
});
on("btn-cancel-nova-frente", "click", () => showView("frentes"));
on("btn-back-from-details", "click", () => showView("inicio"));

// 3. Escutar Frentes / Comunidades
function listenToFrentes() {
  const q = query(collection(db, "frentes"), orderBy("createdAt", "asc"));
  onSnapshot(
    q,
    (snapshot) => {
      allFrentes = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      renderFrenteControls();
      renderFrentesGrid();
      renderAlertToggles();
      renderProfileFrentesChecks();
      markInitialLoaded("frentes");
    },
    (err) => {
      console.error("Erro ao escutar frentes:", err);
      markInitialLoaded("frentes");
    },
  );
}

function renderFrenteControls() {
  const filterChips = $("filter-chips");
  const taskFrenteSelect = $("task-frente");
  const uniqueFrentes = Array.from(
    new Set(
      allFrentes
        .map((f) => f.name)
        .filter((n) => n && n !== "Todas" && n !== "Geral/Todos"),
    ),
  );
  const names = ["Todas", ...uniqueFrentes];

  if (!names.includes(activeFrente)) activeFrente = "Todas";

  if (filterChips) {
    filterChips.innerHTML = names
      .map(
        (n) =>
          `<button class="chip ${activeFrente === n ? "active" : ""}" data-frente="${escapeHtml(n)}">${escapeHtml(n)}</button>`,
      )
      .join("");

    filterChips.querySelectorAll(".chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        activeFrente = chip.dataset.frente;
        if (activeFrente === "Todas") {
          activeStatus = null;
          updateStatCardsUI();
        }
        renderFrenteControls();
        renderMural();
      });
    });
  }

  if (taskFrenteSelect) {
    const prev = taskFrenteSelect.value;
    const options = ["Geral", ...allFrentes.map((f) => f.name)];
    taskFrenteSelect.innerHTML = options
      .map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`)
      .join("");
    if (options.includes(prev)) taskFrenteSelect.value = prev;
  }

  if (isAdmin) {
    renderAdminMembersFilterOptions();
    renderAdminMembersPanel();
  }
}

function renderFrentesGrid() {
  const grid = $("frentes-grid");
  if (!grid) return;

  if (allFrentes.length === 0) {
    grid.innerHTML = `
      <div class="empty-state">
        <p>Nenhuma frente cadastrada ainda.</p>
        <span>${isAdmin ? 'Clique em "+ Nova frente" para adicionar as comunidades reais do Hub.' : "As frentes aparecerão aqui em breve."}</span>
      </div>`;
    return;
  }

  grid.innerHTML = allFrentes
    .map((f) => {
      const count = allTasks.filter((t) => t.frente === f.name).length;
      return `
        <article class="frente-card">
          <div class="frente-card-top">
            <span class="tag-frente">${escapeHtml(f.name)}</span>
            ${isAdmin ? `<button class="btn-delete-icon" data-id="${f.id}" title="Excluir">&times;</button>` : ""}
          </div>
          <h3>${escapeHtml(f.name)}</h3>
          <p>${escapeHtml(f.description || "Sem descrição informada.")}</p>
          <div class="frente-card-footer">
            <span class="frente-count">${count} ${count === 1 ? "aviso" : "avisos"}</span>
            <button class="btn-view-frente" data-frente="${escapeHtml(f.name)}">Ver no mural</button>
          </div>
        </article>`;
    })
    .join("");

  grid.querySelectorAll(".btn-view-frente").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeFrente = btn.dataset.frente;
      renderFrenteControls();
      renderMural();
      showView("inicio");
    });
  });

  if (isAdmin) {
    grid.querySelectorAll(".btn-delete-icon").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const ok = await confirmAction(
          "Remover frente?",
          "Deseja remover esta frente do Hub? Os avisos já publicados não serão apagados.",
          { confirmText: "Excluir", destructive: true },
        );
        if (!ok) return;

        try {
          await withLoading("Excluindo frente...", async () => {
            await deleteDoc(doc(db, "frentes", btn.dataset.id));
          });
          showToast("Frente removida do Hub.", "success");
        } catch (err) {
          console.error("Erro ao excluir frente:", err);
          showToast("Erro ao remover frente.", "error");
        }
      });
    });
  }
}

// 4. Escutar Mural em tempo real
let muralInitialized = false;
let pendingTaskIdFromUrl = new URLSearchParams(window.location.search).get(
  "task",
);

function hasTaskContentChanged(oldTask, newTask) {
  if (!oldTask) return false;
  return (
    (oldTask.title || "") !== (newTask.title || "") ||
    (oldTask.description || "") !== (newTask.description || "") ||
    (oldTask.frente || "") !== (newTask.frente || "") ||
    (oldTask.priority || "") !== (newTask.priority || "") ||
    (oldTask.deadline || "") !== (newTask.deadline || "") ||
    (oldTask.link || "") !== (newTask.link || "")
  );
}

function listenToMural() {
  const q = query(collection(db, "mural"), orderBy("createdAt", "desc"));
  onSnapshot(
    q,
    (snapshot) => {
      const isFirstSnapshot = !muralInitialized;
      if (muralInitialized) {
        snapshot.docChanges().forEach((change) => {
          if (change.type === "added") {
            notifyNewMuralTask(change.doc.data(), change.doc.id);
          } else if (change.type === "modified") {
            const oldTask = allTasks.find((t) => t.id === change.doc.id);
            const newTask = change.doc.data();
            if (hasTaskContentChanged(oldTask, newTask)) {
              notifyNewMuralTask(newTask, change.doc.id, { isUpdate: true });
            }
          }
        });
      } else {
        muralInitialized = true;
      }

      allTasks = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      renderMural();
      renderFrentesGrid();
      checkUpcomingDeadlines();
      if (isFirstSnapshot && pendingTaskIdFromUrl) {
        const targetId = pendingTaskIdFromUrl;
        pendingTaskIdFromUrl = null;
        history.replaceState(null, "", window.location.pathname);
        openTaskDetails(targetId);
      } else if (currentView === "detalhes" && selectedTaskId) {
        openTaskDetails(selectedTaskId);
      }
      markInitialLoaded("mural");
    },
    (err) => {
      console.error("Erro ao escutar mural:", err);
      markInitialLoaded("mural");
    },
  );
}

function renderMural() {
  const uid = currentUser?.uid;
  let pending = 0;
  let urgent = 0;
  let done = 0;

  allTasks.forEach((t) => {
    const doneBy = Array.isArray(t.doneBy) ? t.doneBy : [];
    if (doneBy.includes(uid)) {
      done++;
    } else {
      pending++;
      if (t.priority === "Urgente") urgent++;
    }
  });

  if ($("count-pending")) $("count-pending").textContent = pending;
  if ($("count-urgent")) $("count-urgent").textContent = urgent;
  if ($("count-done")) $("count-done").textContent = done;

  const feed = $("mural-feed");
  if (!feed) return;

  const filtered = allTasks.filter((t) => {
    const matchFrente = activeFrente === "Todas" || t.frente === activeFrente;
    if (!matchFrente) return false;

    if (!activeStatus) return true;
    const doneBy = Array.isArray(t.doneBy) ? t.doneBy : [];
    const isDone = doneBy.includes(uid);
    const isUrgent = t.priority === "Urgente";

    if (activeStatus === "done") return isDone;
    if (activeStatus === "pending") return !isDone;
    if (activeStatus === "urgent") return !isDone && isUrgent;
    return true;
  });

  if (filtered.length === 0) {
    feed.innerHTML = `
      <div class="empty-state">
        <p>Nenhum aviso ou tarefa encontrado para este filtro.</p>
        <span>${isAdmin ? 'Clique em "+ Novo aviso / tarefa" ou clique em outro filtro acima.' : "Os avisos do Hub aparecerão aqui em tempo real."}</span>
      </div>`;
    return;
  }

  feed.innerHTML = filtered
    .map((task) => {
      const doneBy = Array.isArray(task.doneBy) ? task.doneBy : [];
      const isDone = doneBy.includes(uid);
      const isExpired = !isDone && isTaskExpired(task);
      const isUrgent = task.priority === "Urgente";
      const safeLink = task.link ? normalizeUrl(task.link) : "";

      const adminActions = isAdmin
        ? `
          <div class="admin-task-actions" style="display:flex;gap:8px;margin-top:10px;padding-top:10px;border-top:1px solid #eef2f7;">
            <button type="button" class="btn-edit-task" data-edit-id="${task.id}" style="flex:1;padding:7px 10px;border-radius:8px;border:none;background:#eef3fa;color:#2D539B;font-weight:600;cursor:pointer;">
              ✏️ Editar
            </button>
            <button type="button" class="btn-delete-task" data-delete-id="${task.id}" style="flex:1;padding:7px 10px;border-radius:8px;border:none;background:#fdf2ea;color:#9B511C;font-weight:600;cursor:pointer;">
              🗑️ Excluir
            </button>
          </div>`
        : "";

      const priorityLabel = isExpired
        ? "⏰ Prazo encerrado"
        : isUrgent
          ? "• Urgente"
          : "Normal";
      const priorityClass = isExpired ? "expirada" : isUrgent ? "urgente" : "";

      return `
        <article class="task-card ${isDone ? "is-done" : ""} ${isExpired ? "is-expired" : ""}" data-id="${task.id}">
          <div class="task-top">
            <span class="tag-frente ${task.frente === "Geral" ? "geral" : ""}">${escapeHtml(task.frente || "Geral")}</span>
            <span class="tag-priority ${priorityClass}">${priorityLabel}</span>
          </div>

          <h3>${escapeHtml(task.title)}</h3>
          <p class="task-desc">${escapeHtml(task.description)}</p>

          ${
            safeLink
              ? `<a class="task-link-pill" href="${escapeHtml(safeLink)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">
                  <span class="link-icon-box">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
                  </span>
                  <span class="link-text-wrap">
                    <strong>Link anexado</strong>
                    <span>Toque para acessar</span>
                  </span>
                </a>`
              : ""
          }

          <div class="task-meta">
            <span>📅 ${escapeHtml(formatDateBR(task.deadline))}</span>
            <span>Por ${escapeHtml(task.author || "Admin")}</span>
          </div>

          <button class="btn-ack ${isDone ? "done" : ""}" data-ack-id="${task.id}" data-done="${isDone}" ${isExpired ? "disabled" : ""}>
            ${isDone ? "✓ Ciente / Concluído" : isExpired ? "⏰ Prazo encerrado" : "Marcar como Ciente / Concluído"}
          </button>

          ${adminActions}
        </article>`;
    })
    .join("");

  feed.querySelectorAll(".task-card").forEach((card) => {
    card.addEventListener("click", () => openTaskDetails(card.dataset.id));
  });

  feed.querySelectorAll(".btn-ack").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      await toggleTaskDone(btn.dataset.ackId, btn.dataset.done === "true");
    });
  });

  feed.querySelectorAll(".btn-edit-task").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openEditTaskForm(btn.dataset.editId);
    });
  });

  feed.querySelectorAll(".btn-delete-task").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      await deleteTaskWithConfirmation(btn.dataset.deleteId);
    });
  });
}

async function deleteTaskWithConfirmation(
  taskId,
  { redirectHome = false } = {},
) {
  const ok = await confirmAction(
    "Excluir aviso?",
    "Essa ação não pode ser desfeita.",
    { confirmText: "Excluir", destructive: true },
  );
  if (!ok) return;

  try {
    await withLoading("Excluindo aviso...", async () => {
      await deleteDoc(doc(db, "mural", taskId));
    });
    if (redirectHome) {
      selectedTaskId = null;
      showView("inicio");
    }
    showToast("Aviso excluído do mural.", "success");
  } catch (err) {
    console.error("Erro ao excluir aviso:", err);
    showToast("Erro ao excluir aviso.", "error");
  }
}

async function toggleTaskDone(taskId, alreadyDone) {
  const task = allTasks.find((t) => t.id === taskId);
  if (!alreadyDone && task && isTaskExpired(task)) {
    showToast("O prazo desta atividade já foi encerrado.", "warning");
    return;
  }

  const uid = currentUser.uid;
  const displayName =
    currentProfile.name ||
    currentUser.displayName ||
    currentUser.email.split("@")[0];
  const ref = doc(db, "mural", taskId);

  try {
    await withLoading(
      alreadyDone ? "Atualizando leitura..." : "Confirmando leitura...",
      async () => {
        await updateDoc(ref, {
          doneBy: alreadyDone ? arrayRemove(uid) : arrayUnion(uid),
          doneNames: alreadyDone
            ? arrayRemove(displayName)
            : arrayUnion(displayName),
        });
      },
    );
    showToast(
      alreadyDone ? "Confirmação de leitura removida." : "Leitura confirmada!",
      "success",
    );
  } catch (err) {
    console.error("Erro ao atualizar leitura:", err);
    showToast("Erro ao atualizar confirmação de leitura.", "error");
  }
}

// 5. Detalhes da Tarefa
function openTaskDetails(taskId) {
  const task = allTasks.find((t) => t.id === taskId);
  const body = $("details-body");
  if (!task || !body) return;

  selectedTaskId = taskId;
  const uid = currentUser.uid;
  const doneBy = Array.isArray(task.doneBy) ? task.doneBy : [];
  const doneNames = Array.isArray(task.doneNames) ? task.doneNames : [];
  const isDone = doneBy.includes(uid);
  const isExpired = !isDone && isTaskExpired(task);
  const isUrgent = task.priority === "Urgente";
  const safeLink = task.link ? normalizeUrl(task.link) : "";

  const btnDeleteTop = $("btn-delete-from-details");
  if (btnDeleteTop) {
    btnDeleteTop.classList.toggle("hidden", !isAdmin);
    btnDeleteTop.onclick = async () => {
      await deleteTaskWithConfirmation(task.id, { redirectHome: true });
    };
  }

  const priorityLabel = isExpired
    ? "⏰ Prazo encerrado"
    : isUrgent
      ? "• Urgente"
      : "Normal";
  const priorityClass = isExpired ? "expirada" : isUrgent ? "urgente" : "";

  body.innerHTML = `
    <div class="details-badges">
      <span class="tag-frente ${task.frente === "Geral" ? "geral" : ""}">${escapeHtml(task.frente || "Geral")}</span>
      <span class="tag-priority ${priorityClass}">${priorityLabel}</span>
    </div>

    <h1 class="details-title">${escapeHtml(task.title)}</h1>

    <div class="task-meta">
      <span>📅 ${escapeHtml(formatDateBR(task.deadline))}</span>
      <span>Por ${escapeHtml(task.author || "Admin")}</span>
    </div>

    <div class="details-box">
      <h4>Sobre este aviso</h4>
      <p>${escapeHtml(task.description)}</p>
    </div>

    ${
      safeLink
        ? `<div>
            <span class="micro-label">LINKS E ANEXOS</span>
            <a class="task-link-pill" href="${escapeHtml(safeLink)}" target="_blank" rel="noopener noreferrer">
              <span class="link-icon-box">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
              </span>
              <span class="link-text-wrap">
                <strong>${escapeHtml(safeLink)}</strong>
                <span>Toque para acessar</span>
              </span>
            </a>
          </div>`
        : ""
    }

    <div class="details-box">
      <h4>Quem já confirmou (${doneBy.length})</h4>
      ${
        doneNames.length > 0
          ? `<div class="confirmed-list">${doneNames
              .map(
                (n) => `<span class="confirmed-pill">✓ ${escapeHtml(n)}</span>`,
              )
              .join("")}</div>`
          : `<p style="font-size:0.86rem;color:#6b7280;">Ninguém confirmou leitura ainda.</p>`
      }
    </div>

    <button class="btn-navy-full ${isDone ? "is-done" : ""}" id="btn-details-ack" ${isExpired ? "disabled" : ""}>
      ${isDone ? "✓ Leitura confirmada / Concluído" : isExpired ? "⏰ Prazo encerrado" : "Confirmar Leitura / Concluir"}
    </button>

    ${
      isAdmin
        ? `<button type="button" id="btn-details-edit" style="width:100%;margin-top:10px;padding:12px;border-radius:12px;border:none;background:#eff6ff;color:#1d4ed8;font-weight:700;cursor:pointer;">
            ✏️ Editar aviso / tarefa
          </button>`
        : ""
    }
  `;

  on("btn-details-ack", "click", () => toggleTaskDone(task.id, isDone));
  on("btn-details-edit", "click", () => openEditTaskForm(task.id));
  showView("detalhes");
}

// 6. Publicar ou Editar Aviso / Tarefa
on("task-form", "submit", async (e) => {
  e.preventDefault();
  if (!isAdmin) return;

  const btn = $("btn-save-task");
  const title = ($("task-title")?.value || "").trim();
  const description = ($("task-desc")?.value || "").trim();
  const frente = $("task-frente")?.value || "Geral";
  const priority = $("task-priority")?.value || "Normal";
  const deadline = $("task-deadline")?.value || "";
  const rawLink = ($("task-link")?.value || "").trim();
  const link = rawLink ? normalizeUrl(rawLink) : "";
  const shouldNotify = Boolean($("task-notify")?.checked);
  const authorName =
    (currentProfile.name || currentUser.displayName || "Admin").split(" ")[0] +
    " — Admin";

  if (!title || !description) return;
  if (rawLink && !link) {
    showToast(
      "Link inválido. Use apenas URLs com http:// ou https://.",
      "warning",
    );
    return;
  }

  const isEditing = Boolean(editingTaskId);

  try {
    if (btn) {
      btn.disabled = true;
      btn.textContent = isEditing ? "Salvando..." : "Publicando...";
    }
    showLoading(isEditing ? "Salvando alterações..." : "Publicando aviso...");

    if (isEditing) {
      await updateDoc(doc(db, "mural", editingTaskId), {
        title,
        description,
        frente,
        priority,
        deadline,
        link,
        updatedAt: serverTimestamp(),
      });
      editingTaskId = null;
    } else {
      const docRef = await addDoc(collection(db, "mural"), {
        title,
        description,
        frente,
        priority,
        deadline,
        link,
        author: authorName,
        createdBy: currentUser.email,
        doneBy: [],
        doneNames: [],
        createdAt: serverTimestamp(),
      });

      if (shouldNotify) {
        await addDoc(collection(db, "notificacoes"), {
          title: `Nova tarefa em ${frente}`,
          message: `${authorName.split(" ")[0]} publicou "${title}".`,
          frente,
          taskId: docRef.id,
          readBy: [],
          createdAt: serverTimestamp(),
        });
      }
    }

    e.target.reset();
    showView("inicio");
    showToast(
      isEditing
        ? "Aviso atualizado com sucesso!"
        : "Aviso publicado no mural!",
      "success",
    );
  } catch (err) {
    console.error(err);
    showToast("Erro ao salvar no mural.", "error");
  } finally {
    hideLoading();
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Publicar no Mural";
    }
  }
});

// 7. Criar Nova Frente / Comunidade
on("frente-form", "submit", async (e) => {
  e.preventDefault();
  if (!isAdmin) return;

  const btn = $("btn-save-frente");
  const name = ($("frente-name")?.value || "").trim();
  const description = ($("frente-desc")?.value || "").trim();

  if (!name) return;

  try {
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Salvando...";
    }
    showLoading("Salvando frente...");

    await addDoc(collection(db, "frentes"), {
      name,
      description,
      createdBy: currentUser.email,
      createdAt: serverTimestamp(),
    });

    e.target.reset();
    showView("frentes");
    showToast("Frente criada com sucesso!", "success");
  } catch (err) {
    console.error(err);
    showToast("Erro ao criar frente.", "error");
  } finally {
    hideLoading();
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Salvar Frente / Comunidade";
    }
  }
});

// 8. Notificações
function updateDeviceNotifUI() {
  const bar = $("device-notif-bar");
  const statusEl = $("device-notif-status");
  const btn = $("btn-enable-device-notif");
  if (!bar || !statusEl || !btn) return;

  if (typeof Notification === "undefined") {
    statusEl.textContent =
      "Seu navegador não suporta notificações no dispositivo.";
    btn.textContent = "Indisponível";
    btn.disabled = true;
    return;
  }

  const perm = Notification.permission;
  btn.classList.toggle("is-granted", perm === "granted");

  if (perm === "granted") {
    statusEl.textContent =
      "Ativadas! Você receberá alertas em tempo real neste dispositivo.";
    btn.textContent = "✓ Ativadas";
    btn.disabled = true;
  } else if (perm === "denied") {
    statusEl.textContent =
      "Bloqueadas no navegador. Libere nas configurações do site.";
    btn.textContent = "Bloqueadas";
    btn.disabled = true;
  } else {
    statusEl.textContent =
      "Receba alertas na hora quando um novo aviso for publicado.";
    btn.textContent = "Ativar";
    btn.disabled = false;
  }
}

function sendDeviceNotification(title, options, taskId) {
  const showFallbackNotification = () => {
    try {
      const notif = new Notification(title, options);
      notif.onclick = () => {
        window.focus();
        if (taskId) openTaskDetails(taskId);
        notif.close();
      };
    } catch (err) {
      console.error("Erro ao disparar notificação nativa (fallback):", err);
    }
  };

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.ready
      .then((reg) => {
        if (reg && typeof reg.showNotification === "function") {
          return reg.showNotification(title, options);
        }
        showFallbackNotification();
        return undefined;
      })
      .catch((err) => {
        console.warn("Falha no showNotification via SW, usando fallback:", err);
        showFallbackNotification();
      });
  } else {
    showFallbackNotification();
  }
}

function notifyNewMuralTask(task, taskId, { isUpdate = false } = {}) {
  if (
    typeof Notification === "undefined" ||
    Notification.permission !== "granted"
  ) {
    return;
  }
  const muted = Array.isArray(currentProfile.mutedFrentes)
    ? currentProfile.mutedFrentes
    : [];
  if (muted.includes(task.frente)) return;

  const title = isUpdate
    ? `Tarefa atualizada • ${task.frente || "Geral"}`
    : `Novo aviso • ${task.frente || "Geral"}`;
  const body = isUpdate
    ? `${task.title || "Tarefa"} — atualizado por ${task.author || "Admin"}`
    : `${task.title || "Nova tarefa"} — por ${task.author || "Admin"}`;
  const options = {
    body,
    icon: "./icon-192.png",
    badge: "./icon-192.png",
    tag: isUpdate ? `mural-update-${taskId}` : `mural-${taskId}`,
    vibrate: [150, 80, 150],
    data: { taskId, url: "./home.html" },
  };

  sendDeviceNotification(title, options, taskId);
}

const DEADLINE_NOTIF_STORAGE_KEY = "shaperDeadlineNotifs_v1";

function getSentDeadlineNotifs() {
  try {
    return JSON.parse(
      localStorage.getItem(DEADLINE_NOTIF_STORAGE_KEY) || "{}",
    );
  } catch {
    return {};
  }
}

function saveSentDeadlineNotifs(map) {
  try {
    localStorage.setItem(DEADLINE_NOTIF_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function checkUpcomingDeadlines() {
  if (
    !currentUser ||
    typeof Notification === "undefined" ||
    Notification.permission !== "granted"
  ) {
    return;
  }

  const uid = currentUser.uid;
  const muted = Array.isArray(currentProfile.mutedFrentes)
    ? currentProfile.mutedFrentes
    : [];
  const sentMap = getSentDeadlineNotifs();
  const now = Date.now();
  let changed = false;

  allTasks.forEach((task) => {
    const doneBy = Array.isArray(task.doneBy) ? task.doneBy : [];
    if (doneBy.includes(uid)) return;
    if (muted.includes(task.frente)) return;

    const deadlineDate = parseDeadlineLocal(task.deadline);
    if (!deadlineDate) return;

    const msLeft = deadlineDate.getTime() - now;
    if (msLeft <= 0) return;

    const oneHourMs = 60 * 60 * 1000;
    const twentyFourHoursMs = 24 * oneHourMs;

    let windowKey = "";
    if (msLeft <= oneHourMs) {
      windowKey = `${task.id}_1h`;
    } else if (msLeft <= twentyFourHoursMs) {
      windowKey = `${task.id}_24h`;
    } else {
      return;
    }

    if (sentMap[windowKey]) return;

    const title = `Prazo próximo • ${task.frente || "Geral"}`;
    const body = `A atividade ${task.title || "sem título"} está acabando o prazo, conclua!`;
    sendDeviceNotification(
      title,
      {
        body,
        icon: "./icon-192.png",
        badge: "./icon-192.png",
        tag: `deadline-${windowKey}`,
        vibrate: [200, 100, 200],
        data: { taskId: task.id, url: "./home.html" },
      },
      task.id,
    );

    sentMap[windowKey] = now;
    if (windowKey.endsWith("_1h")) {
      sentMap[`${task.id}_24h`] = now;
    }
    changed = true;
  });

  if (changed) {
    saveSentDeadlineNotifs(sentMap);
  }
}

setInterval(checkUpcomingDeadlines, 60 * 1000);

on("btn-enable-device-notif", "click", async () => {
  if (typeof Notification === "undefined") {
    showToast("Navegador sem suporte a notificações.", "warning");
    return;
  }
  try {
    const permission = await Notification.requestPermission();
    updateDeviceNotifUI();
    if (permission === "granted") {
      showToast("Notificações no dispositivo ativadas!", "success");
    } else if (permission === "denied") {
      showToast(
        "Permissão negada. Você pode reativar nas configurações do navegador.",
        "warning",
      );
    }
  } catch (err) {
    console.error("Erro ao solicitar permissão de notificação:", err);
    showToast("Não foi possível ativar as notificações.", "error");
  }
});

updateDeviceNotifUI();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch((err) => {
    console.warn("Falha ao registrar Service Worker:", err);
  });

  navigator.serviceWorker.addEventListener("message", (event) => {
    if (event.data?.type === "OPEN_TASK" && event.data.taskId) {
      openTaskDetails(event.data.taskId);
    }
  });
}

function listenToNotifications() {
  const q = query(collection(db, "notificacoes"), orderBy("createdAt", "desc"));
  onSnapshot(
    q,
    (snapshot) => {
      allNotifications = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      renderNotifications();
      markInitialLoaded("notificacoes");
    },
    (err) => {
      console.error("Erro ao escutar notificações:", err);
      markInitialLoaded("notificacoes");
    },
  );
}

function getVisibleNotifications() {
  const muted = Array.isArray(currentProfile.mutedFrentes)
    ? currentProfile.mutedFrentes
    : [];
  const dismissed = Array.isArray(currentProfile.dismissedNotifs)
    ? currentProfile.dismissedNotifs
    : [];
  return allNotifications.filter(
    (n) => !muted.includes(n.frente) && !dismissed.includes(n.id),
  );
}

function updateNotifSelectionUI(visibleList) {
  const bar = $("notif-selection-bar");
  const selectAllChk = $("notif-select-all");
  const deleteBtn = $("btn-delete-selected-notifs");
  if (!bar || !selectAllChk || !deleteBtn) return;

  const visibleIds = visibleList.map((n) => n.id);
  for (const id of Array.from(selectedNotifIds)) {
    if (!visibleIds.includes(id)) selectedNotifIds.delete(id);
  }

  bar.classList.toggle("hidden", visibleList.length === 0);

  const count = selectedNotifIds.size;
  selectAllChk.checked =
    visibleList.length > 0 && count === visibleList.length;
  selectAllChk.indeterminate = count > 0 && count < visibleList.length;

  deleteBtn.classList.toggle("hidden", count === 0);
  deleteBtn.textContent = `Excluir (${count})`;
}

function renderNotifications() {
  const uid = currentUser?.uid;
  const visible = getVisibleNotifications();
  const unreadCount = visible.filter(
    (n) => !(n.readBy || []).includes(uid),
  ).length;

  if (bellBadge) {
    bellBadge.textContent = unreadCount;
    bellBadge.classList.toggle("hidden", unreadCount === 0);
  }
  if (sidebarAlertBadge) {
    sidebarAlertBadge.textContent = unreadCount;
    sidebarAlertBadge.classList.toggle("hidden", unreadCount === 0);
  }

  updateNotifSelectionUI(visible);

  const list = $("notif-list");
  if (!list) return;

  if (visible.length === 0) {
    list.innerHTML = `<div class="empty-state"><p>Sem notificações no momento.</p></div>`;
    return;
  }

  list.innerHTML = visible
    .map((n) => {
      const isRead = (n.readBy || []).includes(uid);
      const isSelected = selectedNotifIds.has(n.id);
      return `
        <div class="notif-card ${isRead ? "read" : ""}" data-id="${escapeHtml(n.id)}" data-task="${escapeHtml(n.taskId || "")}">
          <div class="notif-card-check-wrap">
            <input
              type="checkbox"
              class="notif-select-check"
              data-select-id="${escapeHtml(n.id)}"
              aria-label="Selecionar alerta"
              ${isSelected ? "checked" : ""}
            />
          </div>
          <div class="notif-card-content">
            <div class="notif-card-top">
              <strong><span class="notif-dot"></span>${escapeHtml(n.title)}</strong>
              <span class="notif-time">${escapeHtml(n.frente || "Geral")}</span>
            </div>
            <p>${escapeHtml(n.message || "")}</p>
          </div>
        </div>`;
    })
    .join("");

  list.querySelectorAll(".notif-select-check").forEach((chk) => {
    chk.addEventListener("click", (e) => {
      e.stopPropagation();
    });
    chk.addEventListener("change", (e) => {
      const id = chk.dataset.selectId;
      if (e.target.checked) selectedNotifIds.add(id);
      else selectedNotifIds.delete(id);
      updateNotifSelectionUI(visible);
    });
  });

  list.querySelectorAll(".notif-card").forEach((card) => {
    card.addEventListener("click", async () => {
      try {
        const wasUnread = !card.classList.contains("read");
        if (wasUnread) {
          await withLoading("Marcando como lida...", async () => {
            await updateDoc(doc(db, "notificacoes", card.dataset.id), {
              readBy: arrayUnion(uid),
            });
          });
          showToast("Notificação marcada como lida.", "success");
        }
        if (card.dataset.task) openTaskDetails(card.dataset.task);
      } catch (err) {
        console.error("Erro ao marcar notificação:", err);
        showToast("Erro ao marcar notificação como lida.", "error");
      }
    });
  });
}

on("notif-select-all", "change", (e) => {
  const visible = getVisibleNotifications();
  if (e.target.checked) {
    visible.forEach((n) => selectedNotifIds.add(n.id));
  } else {
    selectedNotifIds.clear();
  }
  renderNotifications();
});

on("btn-delete-selected-notifs", "click", async () => {
  const ids = Array.from(selectedNotifIds);
  if (ids.length === 0) return;

  const ok = await confirmAction(
    `Excluir ${ids.length} ${ids.length === 1 ? "alerta" : "alertas"}?`,
    isAdmin
      ? "Os alertas selecionados serão removidos do Firestore."
      : "Os alertas selecionados serão removidos da sua lista.",
    { confirmText: "Excluir", destructive: true },
  );
  if (!ok) return;

  try {
    await withLoading("Excluindo alertas...", async () => {
      if (isAdmin) {
        await Promise.all(
          ids.map((id) => deleteDoc(doc(db, "notificacoes", id))),
        );
      } else {
        await setDoc(
          doc(db, "shapers", currentUser.uid),
          { dismissedNotifs: arrayUnion(...ids) },
          { merge: true },
        );
        currentProfile.dismissedNotifs = Array.from(
          new Set([...(currentProfile.dismissedNotifs || []), ...ids]),
        );
      }
    });
    selectedNotifIds.clear();
    renderNotifications();
    showToast("Alertas excluídos com sucesso!", "success");
  } catch (err) {
    console.error("Erro ao excluir alertas:", err);
    showToast("Erro ao excluir alertas selecionados.", "error");
  }
});

on("btn-clear-badge", "click", async () => {
  const uid = currentUser?.uid;
  if (!uid) return;
  const unread = getVisibleNotifications().filter(
    (n) => !(n.readBy || []).includes(uid),
  );
  if (unread.length === 0) {
    showToast("Todas as notificações já foram lidas.", "warning");
    return;
  }

  try {
    await withLoading("Marcando notificações como lidas...", async () => {
      await Promise.all(
        unread.map((n) =>
          updateDoc(doc(db, "notificacoes", n.id), { readBy: arrayUnion(uid) }),
        ),
      );
    });
    showToast("Notificações marcadas como lidas!", "success");
  } catch (err) {
    console.error("Erro ao limpar notificações:", err);
    showToast("Erro ao marcar notificações como lidas.", "error");
  }
});

function renderAlertToggles() {
  const wrap = $("frentes-toggle-list");
  if (!wrap) return;

  const muted = Array.isArray(currentProfile.mutedFrentes)
    ? currentProfile.mutedFrentes
    : [];
  const names = ["Geral", ...allFrentes.map((f) => f.name)];

  wrap.innerHTML = names
    .map(
      (name) => `
      <div class="toggle-row">
        <span>${escapeHtml(name)}</span>
        <label class="switch">
          <input type="checkbox" data-frente="${escapeHtml(name)}" ${muted.includes(name) ? "" : "checked"} />
          <span class="slider"></span>
        </label>
      </div>`,
    )
    .join("");

  wrap.querySelectorAll("input[type='checkbox']").forEach((chk) => {
    chk.addEventListener("change", async () => {
      const frente = chk.dataset.frente;
      const ref = doc(db, "shapers", currentUser.uid);
      if (chk.checked) {
        await setDoc(
          ref,
          { mutedFrentes: arrayRemove(frente) },
          { merge: true },
        );
        currentProfile.mutedFrentes = (
          currentProfile.mutedFrentes || []
        ).filter((f) => f !== frente);
      } else {
        await setDoc(
          ref,
          { mutedFrentes: arrayUnion(frente) },
          { merge: true },
        );
        currentProfile.mutedFrentes = [
          ...(currentProfile.mutedFrentes || []),
          frente,
        ];
      }
      renderNotifications();
    });
  });
}

// 9. Perfil editável (com compressão automática de foto para o Firestore)
function listenToShapers() {
  if (!isAdmin) return;
  const q = query(collection(db, "shapers"), orderBy("name", "asc"));
  onSnapshot(
    q,
    (snapshot) => {
      allShapers = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      renderAdminMembersFilterOptions();
      renderAdminMembersPanel();
    },
    (err) => {
      console.error("Erro ao carregar membros:", err);
    },
  );
}

function renderAdminMembersFilterOptions() {
  const select = $("admin-members-frente-filter");
  if (!select) return;

  const uniqueFrentes = Array.from(
    new Set(
      allFrentes
        .map((f) => f.name)
        .filter((n) => n && n !== "Todas" && n !== "Geral/Todos"),
    ),
  );
  const options = ["Todas", ...uniqueFrentes];
  if (!options.includes(adminMembersFilter)) adminMembersFilter = "Todas";

  select.innerHTML = options
    .map(
      (opt) =>
        `<option value="${escapeHtml(opt)}">${opt === "Todas" ? "Todas as frentes" : escapeHtml(opt)}</option>`,
    )
    .join("");
  select.value = adminMembersFilter;
}

on("admin-members-frente-filter", "change", (e) => {
  adminMembersFilter = e.target.value || "Todas";
  renderAdminMembersPanel();
});

function renderAdminMembersPanel() {
  const list = $("admin-members-list");
  if (!list || !isAdmin) return;

  const filtered = allShapers.filter((member) => {
    if (adminMembersFilter === "Todas") return true;
    const frentes = Array.isArray(member.frentes) ? member.frentes : [];
    return frentes.includes(adminMembersFilter);
  });

  if (filtered.length === 0) {
    list.innerHTML = `<div class="empty-state"><p>Nenhum membro encontrado para esta frente.</p></div>`;
    return;
  }

  list.innerHTML = filtered
    .map((member) => {
      const name = member.name || "Shaper BH";
      const email = member.email || "Sem e-mail";
      const isMemberAdmin = isAdminEmail(email);
      const frentes =
        Array.isArray(member.frentes) && member.frentes.length > 0
          ? member.frentes
          : ["Geral/Todos"];
      const safePhoto = isSafeImageSrc(member.photoURL || "");
      const avatarHtml = safePhoto
        ? `<img src="${escapeHtml(safePhoto)}" alt="${escapeHtml(name)}" />`
        : escapeHtml(getInitials(name));

      const chipsHtml = frentes
        .map((f) => {
          const isGeneral = f === "Geral/Todos" || f === "Geral";
          return `<span class="member-frente-chip ${isGeneral ? "is-general" : ""}">${escapeHtml(f)}</span>`;
        })
        .join("");

      return `
        <div class="admin-member-card">
          <div class="admin-member-top">
            <div class="admin-member-avatar">${avatarHtml}</div>
            <div class="admin-member-meta">
              <strong>${escapeHtml(name)}</strong>
              <span>${escapeHtml(email)}</span>
            </div>
            <span class="admin-member-role ${isMemberAdmin ? "is-admin" : ""}">
              ${isMemberAdmin ? "Admin" : "Shaper"}
            </span>
          </div>
          <div class="admin-member-frentes">${chipsHtml}</div>
        </div>`;
    })
    .join("");
}

function renderProfileFrentesChecks() {
  const wrap = $("profile-frentes-checks");
  if (!wrap) return;

  const myFrentes = Array.isArray(currentProfile.frentes)
    ? currentProfile.frentes
    : [];
  const options = ["Geral/Todos", ...allFrentes.map((f) => f.name)];

  wrap.innerHTML = options
    .map(
      (name) => `
      <label class="frente-check-pill">
        <input type="checkbox" name="profile-frente" value="${escapeHtml(name)}" ${myFrentes.includes(name) ? "checked" : ""} />
        <span>${escapeHtml(name)}</span>
      </label>`,
    )
    .join("");
}

function compressImageFile(file, maxSize = 320, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let { width, height } = img;

        if (width > height) {
          if (width > maxSize) {
            height = Math.round((height * maxSize) / width);
            width = maxSize;
          }
        } else if (height > maxSize) {
          width = Math.round((width * maxSize) / height);
          height = maxSize;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

on("profile-photo-file", "change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    await withLoading("Processando foto...", async () => {
      pendingPhotoDataUrl = await compressImageFile(file, 320, 0.78);
      setAvatar(
        $("profile-avatar-preview"),
        pendingPhotoDataUrl,
        currentProfile.name || "GS",
      );
    });
    showToast(
      "Foto carregada! Salve as alterações para atualizar seu perfil.",
      "success",
    );
  } catch (err) {
    console.error("Erro ao processar imagem:", err);
    showToast(
      "Não foi possível carregar essa imagem. Tente outro arquivo.",
      "error",
    );
  }
});

on("profile-form", "submit", async (e) => {
  e.preventDefault();
  const btn = $("btn-save-profile");
  const name = ($("profile-name-input")?.value || "").trim();
  const phone = ($("profile-phone-input")?.value || "").trim();
  const selectedFrentes = Array.from(
    document.querySelectorAll('input[name="profile-frente"]:checked'),
  ).map((el) => el.value);

  const photoURL = pendingPhotoDataUrl || currentProfile.photoURL || "";

  try {
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Salvando...";
    }
    showLoading("Salvando alterações...");

    await setDoc(
      doc(db, "shapers", currentUser.uid),
      {
        uid: currentUser.uid,
        name,
        email: currentUser.email,
        phone,
        photoURL,
        frentes: selectedFrentes.length ? selectedFrentes : ["Geral/Todos"],
      },
      { merge: true },
    );

    await updateProfile(currentUser, {
      displayName: name,
      photoURL: photoURL.startsWith("http") ? photoURL : currentUser.photoURL,
    });

    currentProfile = {
      ...currentProfile,
      name,
      phone,
      photoURL,
      frentes: selectedFrentes.length ? selectedFrentes : ["Geral/Todos"],
    };
    pendingPhotoDataUrl = "";
    applyProfileToUI();
    showToast("Perfil atualizado com sucesso!", "success");
  } catch (err) {
    console.error(err);
    showToast("Erro ao atualizar perfil.", "error");
  } finally {
    hideLoading();
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Salvar alterações";
    }
  }
});

// 10. Logout
async function handleLogout() {
  showLoading("Saindo da conta...");
  try {
    await signOut(auth);
    localStorage.removeItem("shaperUser");
    window.location.href = "index.html";
  } catch (err) {
    console.error("Erro ao sair:", err);
    hideLoading(true);
    showToast("Erro ao sair da conta.", "error");
  }
}
on("btn-logout-desktop", "click", handleLogout);
on("btn-logout-profile", "click", handleLogout);

// Helpers
function getInitials(name) {
  const parts = String(name).trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function isSafeImageSrc(src) {
  const value = String(src || "").trim();
  if (!value) return "";
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[a-z0-9+/=]+$/i.test(value)) {
    return value;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
  } catch {
    return "";
  }
  return "";
}

function normalizeUrl(url) {
  const raw = String(url || "").trim();
  if (!raw) return "";

  // Bloqueia explicitamente esquemas perigosos (ex: javascript:, data:, vbscript:)
  if (/^(javascript|data|vbscript|file|blob):/i.test(raw)) {
    return "";
  }

  const candidate = /^https?:\/\//i.test(raw)
    ? raw
    : /^[a-z][a-z0-9+.-]*:/i.test(raw)
      ? ""
      : `https://${raw}`;

  if (!candidate) return "";

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
  } catch {
    return "";
  }
  return "";
}

function parseDeadlineLocal(dateStr) {
  if (!dateStr) return null;
  const raw = String(dateStr).trim();

  const dateTimeMatch = raw.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/,
  );
  if (dateTimeMatch) {
    const [, y, m, d, hh, mm, ss = "0"] = dateTimeMatch;
    return new Date(
      Number(y),
      Number(m) - 1,
      Number(d),
      Number(hh),
      Number(mm),
      Number(ss),
      0,
    );
  }

  const dateOnlyMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnlyMatch) {
    const [, y, m, d] = dateOnlyMatch;
    return new Date(Number(y), Number(m) - 1, Number(d), 23, 59, 59, 999);
  }

  return null;
}

function isTaskExpired(task) {
  const deadlineDate = parseDeadlineLocal(task?.deadline);
  if (!deadlineDate) return false;
  return Date.now() > deadlineDate.getTime();
}

function formatDateBR(dateStr) {
  if (!dateStr) return "Sem prazo";
  const raw = String(dateStr).trim();
  const dtMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (dtMatch) {
    const [, y, m, d, hh, mm] = dtMatch;
    return `Até ${d}/${m}/${y} às ${hh}:${mm}`;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split("-");
    return `Até ${d}/${m}/${y}`;
  }
  return raw;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
