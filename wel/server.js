const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 3000;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || "";
const TZ = "America/Fortaleza";
const HORARIOS = ["09:00", "10:00", "11:00", "12:00", "14:00", "15:00", "16:00", "17:00"];
const DB_FILE = path.join(__dirname, "data", "agendamentos.json");

fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
let db = fs.existsSync(DB_FILE) ? JSON.parse(fs.readFileSync(DB_FILE, "utf8")) : [];

function salvar() {
  const tmp = DB_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

function agora() {
  const d = new Date();
  return {
    data: d.toLocaleDateString("en-CA", { timeZone: TZ }),
    hora: d.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }),
  };
}

const dataValida = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(new Date(d + "T12:00:00Z"));
const diaAbre = (d) => {
  const w = new Date(d + "T12:00:00Z").getUTCDay();
  return w >= 2 && w <= 6; // terça a sábado
};

function ocupados(data) {
  const lista = db.filter((a) => a.data === data).map((a) => a.hora);
  const hoje = agora();
  if (data === hoje.data) HORARIOS.forEach((h) => h <= hoje.hora && lista.push(h));
  return [...new Set(lista)];
}

async function avisarBarbeiros(a) {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_ID;
  const nums = (process.env.BARBER_NUMBERS || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!token || !phoneId || !nums.length) {
    console.log("WhatsApp não configurado. Novo agendamento:", a);
    return;
  }
  const [y, m, d] = a.data.split("-");
  const dataBr = `${d}/${m}/${y}`;
  const texto =
    `Novo agendamento\n${a.nome}\n${a.servico}\n${dataBr} às ${a.hora}\n` +
    `WhatsApp do cliente: https://wa.me/${a.telefone}`;
  for (const to of nums) {
    const body = process.env.WHATSAPP_TEMPLATE
      ? {
          messaging_product: "whatsapp", to, type: "template",
          template: {
            name: process.env.WHATSAPP_TEMPLATE, language: { code: "pt_BR" },
            components: [{ type: "body", parameters: [a.nome, a.servico, dataBr, a.hora, a.telefone].map((t) => ({ type: "text", text: String(t) })) }],
          },
        }
      : { messaging_product: "whatsapp", to, type: "text", text: { body: texto } };
    try {
      const r = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!r.ok) console.error("Falha ao avisar", to, r.status, await r.text());
    } catch (e) {
      console.error("Erro de rede ao avisar", to, e.message);
    }
  }
}

// limite simples: 10 agendamentos por hora por IP
const tentativas = new Map();
function limite(req, res, next) {
  const agoraMs = Date.now();
  const lista = (tentativas.get(req.ip) || []).filter((t) => agoraMs - t < 3600e3);
  if (lista.length >= 10) return res.status(429).json({ erro: "Muitas tentativas. Tente mais tarde." });
  lista.push(agoraMs);
  tentativas.set(req.ip, lista);
  next();
}

function admin(req, res, next) {
  const t = (req.get("authorization") || "").replace(/^Bearer /, "");
  const ok = ADMIN_TOKEN && t.length === ADMIN_TOKEN.length &&
    crypto.timingSafeEqual(Buffer.from(t), Buffer.from(ADMIN_TOKEN));
  if (!ok) return res.status(401).json({ erro: "Não autorizado." });
  next();
}

const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "10kb" }));

app.get("/api/horarios", (req, res) => {
  const data = String(req.query.data || "");
  if (!dataValida(data)) return res.status(400).json({ erro: "Data inválida." });
  if (!diaAbre(data)) return res.json({ data, horarios: HORARIOS, ocupados: HORARIOS, fechado: true });
  res.json({ data, horarios: HORARIOS, ocupados: ocupados(data) });
});

app.post("/api/agendamentos", limite, (req, res) => {
  const b = req.body || {};
  const servico = String(b.servico || "").trim().slice(0, 60);
  const nome = String(b.nome || "").trim().slice(0, 60);
  let telefone = String(b.telefone || "").replace(/\D/g, "");
  if (telefone.length === 10 || telefone.length === 11) telefone = "55" + telefone;
  const { data, hora } = b;

  if (!servico || !nome) return res.status(400).json({ erro: "Informe o serviço e o seu nome." });
  if (telefone.length < 12 || telefone.length > 13) return res.status(400).json({ erro: "WhatsApp inválido. Use DDD + número." });
  if (!dataValida(data) || !diaAbre(data)) return res.status(400).json({ erro: "Atendemos de terça a sábado." });
  if (!HORARIOS.includes(hora)) return res.status(400).json({ erro: "Horário inválido." });
  if (ocupados(data).includes(hora)) return res.status(409).json({ erro: "Horário ocupado." });

  // checagem e gravação sem pausa no meio: duas pessoas não pegam o mesmo horário
  const novo = { id: crypto.randomUUID(), servico, nome, telefone, data, hora, criadoEm: new Date().toISOString() };
  db.push(novo);
  salvar();
  res.status(201).json({ ok: true, id: novo.id });
  avisarBarbeiros(novo);
});

app.get("/api/admin/agendamentos", admin, (req, res) => {
  const data = req.query.data;
  const lista = db.filter((a) => !data || a.data === data).sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora));
  res.json(lista);
});

app.delete("/api/admin/agendamentos/:id", admin, (req, res) => {
  const i = db.findIndex((a) => a.id === req.params.id);
  if (i < 0) return res.status(404).json({ erro: "Não encontrado." });
  db.splice(i, 1);
  salvar();
  res.json({ ok: true });
});

app.use(express.static(path.join(__dirname, "public")));
app.listen(PORT, () => console.log(`WeL Barbearia rodando na porta ${PORT}`));
