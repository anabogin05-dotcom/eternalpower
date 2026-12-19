const API = "/api";
let me = null;
let allGames = [];

const $ = (id) => document.getElementById(id);

// --- Хранилище токена ---
const getToken = () => localStorage.getItem("ep_token");
const setToken = (t) => t ? localStorage.setItem("ep_token", t) : localStorage.removeItem("ep_token");

async function api(path, opts = {}) {
  const headers = opts.headers || {};
  if (getToken()) headers["x-token"] = getToken();
  const res = await fetch(API + path, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Ошибка сервера");
  return data;
}

// --- Рендер каталога ---
function formatSize(bytes) {
  if (bytes > 1024 * 1024 * 1024) return (bytes / 1024 / 1024 / 1024).toFixed(2) + " ГБ";
  if (bytes > 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + " МБ";
  return Math.max(1, Math.round(bytes / 1024)) + " КБ";
}

function renderGames(list) {
  const grid = $("games-grid");
  grid.innerHTML = "";
  $("empty").classList.toggle("hidden", list.length > 0);
  $("games-count").textContent = list.length ? `игр: ${list.length}` : "";
  list.forEach(g => {
    const card = document.createElement("div");
    card.className = "game-card";
    const letter = g.name.charAt(0).toUpperCase();
    card.innerHTML = `
      <div class="game-top">
        <div class="game-icon">${letter}</div>
        <div>
          <div class="game-name"></div>
          <div class="game-meta">${formatSize(g.size)} · скачали ${g.downloads} раз</div>
        </div>
      </div>
      <div class="game-desc"></div>
      ${g.requirements ? `<div class="game-req"></div>` : ""}
      <div class="tags"></div>
      <div class="game-actions">
        <a class="btn-download" href="/download/${g.id}">⬇ Скачать APK</a>
        ${me && me.isAdmin ? `<button class="btn-del" data-id="${g.id}" title="Удалить">✕</button>` : ""}
      </div>`;
    card.querySelector(".game-name").textContent = g.name;
    card.querySelector(".game-desc").textContent = g.description || "";
    if (g.requirements) card.querySelector(".game-req").textContent = "⚙ " + g.requirements;
    const tags = card.querySelector(".tags");
    (g.tags || []).forEach(t => {
      const s = document.createElement("span");
      s.className = "tag"; s.textContent = t;
      s.onclick = () => { $("search").value = t; doSearch(); };
      tags.appendChild(s);
    });
    const del = card.querySelector(".btn-del");
    if (del) del.onclick = () => deleteGame(g.id, g.name);
    grid.appendChild(card);
  });
}

async function loadGames() {
  allGames = await api("/games");
  renderGames(allGames);
}

function doSearch() {
  const q = $("search").value.trim().toLowerCase();
  if (!q) return renderGames(allGames);
  renderGames(allGames.filter(g =>
    g.name.toLowerCase().includes(q) ||
    (g.tags || []).some(t => t.toLowerCase().includes(q))
  ));
}

// --- Авторизация ---
function setAuthUI() {
  const logged = !!me;
  $("login-btn").classList.toggle("hidden", logged);
  $("logout-btn").classList.toggle("hidden", !logged);
  $("user-box").classList.toggle("hidden", !logged);
  $("publish-btn").classList.toggle("hidden", !logged || !me.isAdmin);
  if (logged) $("user-box").textContent = me.email;
}

async function refreshMe() {
  try {
    const d = await api("/me");
    me = d.user;
  } catch { me = null; }
  setAuthUI();
}

// --- Модалки ---
function openModal(id) { $(id).classList.remove("hidden"); }
function closeModal(id) { $(id).classList.add("hidden"); }
document.querySelectorAll("[data-close]").forEach(b =>
  b.onclick = () => b.closest(".modal").classList.add("hidden"));
document.querySelectorAll(".modal").forEach(m =>
  m.onclick = (e) => { if (e.target === m) m.classList.add("hidden"); });

document.querySelectorAll(".tab").forEach(t => t.onclick = () => {
  document.querySelectorAll(".tab").forEach(x => x.classList.remove("active"));
  t.classList.add("active");
  $("login-form").classList.toggle("hidden", t.dataset.tab !== "login");
  $("register-form").classList.toggle("hidden", t.dataset.tab !== "register");
});

$("login-btn").onclick = () => openModal("auth-modal");
$("logout-btn").onclick = async () => {
  try { await api("/logout", { method: "POST" }); } catch {}
  setToken(null); me = null; setAuthUI(); loadGames();
};

$("login-form").onsubmit = async (e) => {
  e.preventDefault();
  $("login-error").textContent = "";
  try {
    const d = await api("/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: $("login-email").value, password: $("login-pass").value })
    });
    setToken(d.token);
    me = { email: d.email, isAdmin: d.isAdmin };
    setAuthUI();
    closeModal("auth-modal");
    if (!d.isAdmin) toast("Вход выполнен. Публикация доступна только владельцу портала.");
    loadGames();
  } catch (err) { $("login-error").textContent = err.message; }
};

$("register-form").onsubmit = async (e) => {
  e.preventDefault();
  $("reg-error").textContent = "";
  try {
    const d = await api("/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: $("reg-email").value, password: $("reg-pass").value })
    });
    setToken(d.token);
    me = { email: d.email, isAdmin: d.isAdmin };
    setAuthUI();
    closeModal("auth-modal");
    loadGames();
  } catch (err) { $("reg-error").textContent = err.message; }
};

// --- Публикация ---
$("publish-btn").onclick = () => openModal("publish-modal");

$("p-apk").onchange = () => {
  const f = $("p-apk").files[0];
  $("file-name-label").textContent = f ? f.name : "Выбрать APK-файл";
};

$("publish-form").onsubmit = async (e) => {
  e.preventDefault();
  $("p-error").textContent = "";
  const fd = new FormData();
  fd.append("name", $("p-name").value);
  fd.append("description", $("p-desc").value);
  fd.append("requirements", $("p-req").value);
  fd.append("tags", $("p-tags").value);
  fd.append("apk", $("p-apk").files[0]);
  try {
    await api("/games", { method: "POST", body: fd });
    closeModal("publish-modal");
    $("publish-form").reset();
    $("file-name-label").textContent = "Выбрать APK-файл";
    toast("Публикация размещена в каталоге ⚡");
    loadGames();
  } catch (err) { $("p-error").textContent = err.message; }
};

async function deleteGame(id, name) {
  if (!confirm(`Удалить «${name}» и её файл?`)) return;
  try {
    await api(`/games/${id}`, { method: "DELETE" });
    toast("Публикация удалена");
    loadGames();
  } catch (err) { toast(err.message); }
}

// --- Тост ---
let toastTimer;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hidden"), 3500);
}

// --- Поиск ---
$("search").oninput = doSearch;

// --- Старт ---
refreshMe().then(loadGames);
