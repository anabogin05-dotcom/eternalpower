const express = require("express");
const multer = require("multer");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const ADMIN_EMAIL = "anabogin05@gmail.com";
const DB_FILE = path.join(__dirname, "db.json");
const UPLOADS = path.join(__dirname, "uploads");
if (!fs.existsSync(UPLOADS)) fs.mkdirSync(UPLOADS);

function loadDB() {
  try { return JSON.parse(fs.readFileSync(DB_FILE, "utf8")); }
  catch { return { users: [], games: [] }; }
}
function saveDB(db) { fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2)); }

const hash = (s) => crypto.createHash("sha256").update(s).digest("hex");

const storage = multer.diskStorage({
  destination: UPLOADS,
  filename: (req, file, cb) => cb(null, Date.now() + "-" + crypto.randomBytes(4).toString("hex") + path.extname(file.originalname))
});
const upload = multer({ storage, limits: { fileSize: 2 * 1024 * 1024 * 1024 } });

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

function authUser(req) {
  const token = req.headers["x-token"];
  if (!token) return null;
  return loadDB().users.find(u => u.token === token) || null;
}

app.post("/api/register", (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: "Заполните все поля" });
  const db = loadDB();
  if (db.users.some(u => u.email === email))
    return res.status(400).json({ error: "Такой email уже зарегистрирован" });
  const user = {
    email: email.trim().toLowerCase(),
    passHash: hash(password),
    token: crypto.randomBytes(24).toString("hex")
  };
  db.users.push(user);
  saveDB(db);
  res.json({ token: user.token, email: user.email, isAdmin: user.email === ADMIN_EMAIL });
});

app.post("/api/login", (req, res) => {
  const { email, password } = req.body || {};
  const db = loadDB();
  const user = db.users.find(u => u.email === (email || "").trim().toLowerCase() && u.passHash === hash(password || ""));
  if (!user) return res.status(401).json({ error: "Неверный email или пароль" });
  user.token = crypto.randomBytes(24).toString("hex");
  saveDB(db);
  res.json({ token: user.token, email: user.email, isAdmin: user.email === ADMIN_EMAIL });
});

app.get("/api/me", (req, res) => {
  const user = authUser(req);
  if (!user) return res.json({ user: null });
  res.json({ user: { email: user.email, isAdmin: user.email === ADMIN_EMAIL } });
});

app.post("/api/logout", (req, res) => {
  const user = authUser(req);
  if (user) { const db = loadDB(); user.token = null; saveDB(db); }
  res.json({ ok: true });
});

app.get("/api/games", (req, res) => {
  const q = (req.query.q || "").trim().toLowerCase();
  let games = loadDB().games;
  if (q) games = games.filter(g =>
    g.name.toLowerCase().includes(q) ||
    g.tags.some(t => t.toLowerCase().includes(q))
  );
  res.json(games);
});

app.post("/api/games", upload.single("apk"), (req, res) => {
  const user = authUser(req);
  if (!user) return res.status(401).json({ error: "Войдите в аккаунт" });
  if (user.email !== ADMIN_EMAIL) return res.status(403).json({ error: "Публиковать может только администратор" });
  const { name, description, requirements, tags } = req.body || {};
  if (!name || !req.file) return res.status(400).json({ error: "Нужны название и APK-файл" });
  const db = loadDB();
  const game = {
    id: crypto.randomBytes(8).toString("hex"),
    name: name.trim(),
    description: (description || "").trim(),
    requirements: (requirements || "").trim(),
    tags: (tags || "").split(",").map(t => t.trim()).filter(Boolean),
    file: req.file.filename,
    fileName: req.file.originalname,
    size: req.file.size,
    downloads: 0,
    createdAt: Date.now()
  };
  db.games.unshift(game);
  saveDB(db);
  res.json(game);
});

app.delete("/api/games/:id", (req, res) => {
  const user = authUser(req);
  if (!user || user.email !== ADMIN_EMAIL) return res.status(403).json({ error: "Только администратор" });
  const db = loadDB();
  const g = db.games.find(x => x.id === req.params.id);
  if (!g) return res.status(404).json({ error: "Игра не найдена" });
  try { fs.unlinkSync(path.join(UPLOADS, g.file)); } catch {}
  db.games = db.games.filter(x => x.id !== req.params.id);
  saveDB(db);
  res.json({ ok: true });
});

app.get("/download/:id", (req, res) => {
  const db = loadDB();
  const g = db.games.find(x => x.id === req.params.id);
  if (!g) return res.status(404).send("Не найдено");
  g.downloads++;
  saveDB(db);
  res.download(path.join(UPLOADS, g.file), g.fileName);
});

app.listen(3000, () => console.log("Eternal Power запущен: http://localhost:3000"));
