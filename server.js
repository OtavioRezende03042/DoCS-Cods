"use strict";

const express = require("express");
const fs = require("fs");
const path = require("path");
const cookieSession = require("cookie-session");
const crypto = require("crypto");
const webPush = require("web-push");
const { openDatabase } = require("./src/db");
const { autenticarUsuario, criarLimitadorTentativas } = require("./src/auth");
const { criarClienteSupabase } = require("./src/supabase");
const { criarRotas } = require("./src/rotas");
const { iniciarAgendador } = require("./src/agendador");
const { executarAvisos } = require("./src/execucoes");
const { DateTime } = require("luxon");
const { criarBackup, iniciarBackupDiario } = require("./src/backup");

const app = express();
const dataDir = process.env.DATA_DIR || path.join(__dirname, "data");
const port = Number(process.env.PORT || 3000);

fs.mkdirSync(dataDir, { recursive: true });
const db = openDatabase(dataDir);
const podeTentarLogin = criarLimitadorTentativas();

const segredoSessao = process.env.SESSION_SECRET;
if (process.env.NODE_ENV === "production" && (!segredoSessao || segredoSessao.length < 32)) {
  throw new Error("SESSION_SECRET deve ter pelo menos 32 caracteres em produção.");
}
const segredoLocal = segredoSessao || crypto.randomBytes(32).toString("hex");

if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
  webPush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:admin@localhost",
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  );
}

app.disable("x-powered-by");
app.use(express.json());
app.use(cookieSession({
  name: "sessao",
  keys: [segredoLocal],
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  maxAge: 7 * 24 * 60 * 60 * 1000
}));
app.use(express.static(path.join(__dirname, "public")));

app.get("/saude", (_req, res) => {
  res.type("text/plain").send("ok");
});

app.post("/api/login", async (req, res) => {
  const ip = req.ip || "desconhecido";

  if (!podeTentarLogin(ip)) {
    return res.status(429).json({ erro: "Muitas tentativas. Aguarde um minuto." });
  }

  const usuario = autenticarUsuario(req.body && req.body.senha, process.env);
  if (usuario) {
    req.session.autorizado = true;
    req.session.usuario = {
      id: usuario.id,
      nome: usuario.nome,
      role: usuario.id === "dono" ? "admin" : "editor"
    };
    return res.json({ ok: true, usuario: req.session.usuario });
  }

  const supabase = criarClienteSupabase();
  if (supabase && req.body && req.body.email && req.body.senha) {
    const emailsPermitidos = [
      process.env.SUPABASE_EMAIL_1,
      process.env.SUPABASE_EMAIL_2,
      process.env.SUPABASE_EMAIL_3
    ].filter(Boolean).map((email) => email.toLowerCase());
    const emailInformado = String(req.body.email).toLowerCase();
    if (!emailsPermitidos.includes(emailInformado)) {
      return res.status(403).json({ erro: "Usuário não autorizado." });
    }

    const tentativa = await supabase.auth.signInWithPassword({
      email: req.body.email,
      password: req.body.senha
    });
    if (!tentativa.error && tentativa.data.user) {
      const perfil = await supabase
        .from("user_profiles")
        .select("nome, ativo, role")
        .eq("id", tentativa.data.user.id)
        .maybeSingle();
      if (perfil.error || !perfil.data || perfil.data.ativo !== true) {
        return res.status(403).json({ erro: "Usuário desativado ou sem perfil." });
      }

      req.session.autorizado = true;
      req.session.usuario = {
        id: tentativa.data.user.id,
        nome: perfil.data.nome || tentativa.data.user.email,
        role: perfil.data.role === "admin" ? "admin" : "editor"
      };
      req.session.supabaseAccessToken = tentativa.data.session.access_token;
      return res.json({ ok: true, usuario: req.session.usuario });
    }
  }

  return res.status(401).json({ erro: "Senha incorreta." });
});

app.post("/api/logout", (req, res) => {
  req.session = null;
  res.json({ ok: true });
});

app.get("/api/me", (req, res) => {
  res.json({
    autorizado: Boolean(req.session && req.session.autorizado),
    usuario: req.session && req.session.usuario ? req.session.usuario : null
  });
});

app.use("/api", criarRotas(db, dataDir));

iniciarBackupDiario(db, dataDir);

iniciarAgendador(db, {
  horario: (() => {
    const configuracao = db.prepare(
      "SELECT valor FROM settings WHERE chave = 'horario_envio'"
    ).get();
    return configuracao ? configuracao.valor : "08:00";
  })(),
  executar: () => executarAvisos(db).catch((erro) => {
    console.error("Falha ao executar avisos:", erro.message);
  })
});

const agoraInicial = DateTime.now().setZone("America/Sao_Paulo");
const horarioInicial = db.prepare(
  "SELECT valor FROM settings WHERE chave = 'horario_envio'"
).get();
const horarioEnvio = horarioInicial ? horarioInicial.valor : "08:00";
const [horaEnvio, minutoEnvio] = horarioEnvio.split(":").map(Number);
const passouHorario = agoraInicial.hour > horaEnvio ||
  (agoraInicial.hour === horaEnvio && agoraInicial.minute >= minutoEnvio);

if (passouHorario) {
  executarAvisos(db).catch((erro) => {
    console.error("Falha na execução inicial dos avisos:", erro.message);
  });
}

app.listen(port, "0.0.0.0", () => {
  console.log(`Vencimentos de Veículos iniciado na porta ${port}`);
  console.log(`Dados em: ${dataDir}`);
});
