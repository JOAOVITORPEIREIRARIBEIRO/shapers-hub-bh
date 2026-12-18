import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithPopup,
  updateProfile,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  collection,
  getDocs,
  query,
  orderBy,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { showLoading, hideLoading, showToast } from "./ui-feedback.js";

// Configuração do seu projeto Shapers Hub BH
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

// Inicializa Firebase, Auth e Firestore
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const googleProvider = new GoogleAuthProvider();

document.addEventListener("DOMContentLoaded", () => {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  const tabButtons = document.querySelectorAll(".tab-btn");
  const loginForm = document.getElementById("login-form");
  const registerForm = document.getElementById("register-form");
  const googleButtons = document.querySelectorAll(".btn-google");

  // 0. Sincroniza as frentes/comunidades reais do Firestore no formulário de cadastro
  async function carregarFrentesNoCadastro() {
    const firstCheckbox = document.querySelector('input[name="frentes"]');
    if (!firstCheckbox) return;

    const container = firstCheckbox.closest("div");
    if (!container) return;

    try {
      const q = query(collection(db, "frentes"), orderBy("createdAt", "asc"));
      const snap = await getDocs(q);
      const nomes = [
        "Geral/Todos",
        ...snap.docs.map((d) => d.data().name).filter(Boolean),
      ];

      container.innerHTML = nomes
        .map(
          (nome, idx) => `
          <label class="frente-option">
            <input type="checkbox" name="frentes" value="${escapeHtml(nome)}" ${idx === 0 ? "checked" : ""} />
            <span>${escapeHtml(nome)}</span>
          </label>`,
        )
        .join("");
    } catch (err) {
      if (err?.code !== "permission-denied") {
        console.error("Erro ao carregar frentes no cadastro:", err);
      }
    }
  }

  carregarFrentesNoCadastro();

  // 1. Alternar entre as abas "Entrar" e "Cadastrar"
  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;

      tabButtons.forEach((b) => {
        b.classList.remove("active");
        b.setAttribute("aria-selected", "false");
      });

      btn.classList.add("active");
      btn.setAttribute("aria-selected", "true");

      if (target === "login") {
        loginForm.classList.add("active");
        registerForm.classList.remove("active");
      } else {
        registerForm.classList.add("active");
        loginForm.classList.remove("active");
      }
    });
  });

  // 2. Login com E-mail e Senha
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const email = document.getElementById("login-email").value.trim();
    const password = document.getElementById("login-password").value.trim();
    const submitBtn = loginForm.querySelector(".btn-primary");

    if (!email || !password) {
      showToast(
        "Por favor, preencha seu e-mail e senha para entrar.",
        "warning",
      );
      return;
    }

    try {
      submitBtn.disabled = true;
      submitBtn.textContent = "Entrando...";
      showLoading("Entrando no Hub...");

      const userCredential = await signInWithEmailAndPassword(
        auth,
        email,
        password,
      );
      const user = userCredential.user;

      // Busca as frentes do usuário no Firestore
      const userDoc = await getDoc(doc(db, "shapers", user.uid));
      const userData = userDoc.exists() ? userDoc.data() : {};

      localStorage.setItem(
        "shaperUser",
        JSON.stringify({
          uid: user.uid,
          name: userData.name || user.displayName || email.split("@")[0],
          email: user.email,
          frentes: userData.frentes || ["Geral/Todos"],
        }),
      );

      window.location.href = "home.html";
    } catch (error) {
      console.error(error);
      hideLoading(true);
      showToast(traduzirErroFirebase(error.code), "error");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Entrar no Hub";
    }
  });

  // 3. Cadastro com E-mail, Senha e Frentes
  registerForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const name = document.getElementById("reg-name").value.trim();
    const email = document.getElementById("reg-email").value.trim();
    const password = document.getElementById("reg-password").value.trim();
    const selectedFrentes = Array.from(
      document.querySelectorAll('input[name="frentes"]:checked'),
    ).map((el) => el.value);
    const submitBtn = registerForm.querySelector(".btn-primary");

    if (!name || !email || !password) {
      showToast("Por favor, preencha nome, e-mail e senha.", "warning");
      return;
    }

    if (selectedFrentes.length === 0) {
      showToast(
        "Selecione pelo menos uma Frente / Comunidade para continuar.",
        "warning",
      );
      return;
    }

    try {
      submitBtn.disabled = true;
      submitBtn.textContent = "Criando conta...";
      showLoading("Criando sua conta...");

      // Cria o usuário no Firebase Auth
      const userCredential = await createUserWithEmailAndPassword(
        auth,
        email,
        password,
      );
      const user = userCredential.user;

      // Atualiza o nome no perfil do Auth
      await updateProfile(user, { displayName: name });

      // Salva nome e frentes na coleção "shapers" no Firestore
      await setDoc(doc(db, "shapers", user.uid), {
        uid: user.uid,
        name,
        email,
        frentes: selectedFrentes,
        createdAt: serverTimestamp(),
      });

      localStorage.setItem(
        "shaperUser",
        JSON.stringify({
          uid: user.uid,
          name,
          email,
          frentes: selectedFrentes,
        }),
      );

      window.location.href = "home.html";
    } catch (error) {
      console.error(error);
      hideLoading(true);
      showToast(traduzirErroFirebase(error.code), "error");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Criar minha conta de Shaper";
    }
  });

  // 4. Login com Google (Popup protegido contra duplo clique)
  let googleLoginInProgress = false;

  googleButtons.forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (googleLoginInProgress) return;
      googleLoginInProgress = true;
      btn.disabled = true;

      try {
        showLoading("Conectando com Google...");
        const result = await signInWithPopup(auth, googleProvider);
        const user = result.user;

        const userRef = doc(db, "shapers", user.uid);
        const userSnap = await getDoc(userRef);

        let frentes = ["Geral/Todos"];

        if (!userSnap.exists()) {
          await setDoc(userRef, {
            uid: user.uid,
            name: user.displayName || "Shaper BH",
            email: user.email,
            photoURL: user.photoURL || "",
            frentes,
            createdAt: serverTimestamp(),
          });
        } else {
          frentes = userSnap.data().frentes || frentes;
        }

        localStorage.setItem(
          "shaperUser",
          JSON.stringify({
            uid: user.uid,
            name: user.displayName || "Shaper BH",
            email: user.email,
            photoURL: user.photoURL || "",
            frentes,
          }),
        );

        window.location.href = "home.html";
      } catch (error) {
        hideLoading(true);
        if (
          error.code !== "auth/cancelled-popup-request" &&
          error.code !== "auth/popup-closed-by-user"
        ) {
          console.error(error);
          showToast(traduzirErroFirebase(error.code), "error");
        }
      } finally {
        googleLoginInProgress = false;
        btn.disabled = false;
      }
    });
  });

  // Tradução simples dos erros mais comuns do Firebase
  function traduzirErroFirebase(code) {
    switch (code) {
      case "auth/email-already-in-use":
        return "Este e-mail já está cadastrado. Tente entrar na aba 'Entrar'.";
      case "auth/invalid-email":
        return "O formato do e-mail é inválido.";
      case "auth/weak-password":
        return "A senha precisa ter pelo menos 6 caracteres.";
      case "auth/invalid-credential":
      case "auth/user-not-found":
      case "auth/wrong-password":
        return "E-mail ou senha incorretos.";
      case "auth/popup-closed-by-user":
        return "Janela de login do Google fechada antes de concluir.";
      default:
        return `Erro ao autenticar (${code}). Verifique o console do navegador.`;
    }
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }
});
