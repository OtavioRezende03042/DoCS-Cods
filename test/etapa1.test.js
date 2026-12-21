"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { openDatabase } = require("../src/db");
const { senhaCorreta, autenticarUsuario, carregarUsuarios, criarLimitadorTentativas } = require("../src/auth");

test("cria as cinco tabelas e mantém os dados após reabrir o banco", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vencimentos-etapa1-"));

  const db1 = openDatabase(dir);
  db1.prepare(`
    INSERT INTO vehicles (apelido, placa, tipo, observacao)
    VALUES (?, ?, ?, '')
  `).run("Gol", "ABC1234", "carro");
  db1.close();

  const db2 = openDatabase(dir);
  const veiculos = db2.prepare("SELECT apelido, placa FROM vehicles").all();
  const tabelas = db2.prepare(`
    SELECT name FROM sqlite_master
    WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
    ORDER BY name
  `).all();

  assert.deepEqual(veiculos, [{ apelido: "Gol", placa: "ABC1234" }]);
  assert.deepEqual(
    tabelas.map((linha) => linha.name).sort(),
    ["document_attachments", "documents", "notification_log", "push_subscriptions", "settings", "vehicles"]
  );

  db2.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("senha correta entra e senha incorreta não entra", () => {
  assert.equal(senhaCorreta("senha-teste", "senha-teste"), true);
  assert.equal(senhaCorreta("outra-senha", "senha-teste"), false);
  assert.equal(senhaCorreta("", "senha-teste"), false);
});

test("login limita a cinco tentativas por minuto por IP", () => {
  const podeTentar = criarLimitadorTentativas(5, 60_000);

  assert.equal(podeTentar("127.0.0.1"), true);
  assert.equal(podeTentar("127.0.0.1"), true);
  assert.equal(podeTentar("127.0.0.1"), true);
  assert.equal(podeTentar("127.0.0.1"), true);
  assert.equal(podeTentar("127.0.0.1"), true);
  assert.equal(podeTentar("127.0.0.1"), false);
  assert.equal(podeTentar("127.0.0.2"), true);
});

test("três usuários podem ser identificados pelas senhas individuais", () => {
  const env = {
    APP_PASSWORD: "senha-dono",
    APP_USER_1: "Otavio",
    APP_PASSWORD_2: "senha-ana",
    APP_USER_2: "Ana",
    APP_PASSWORD_3: "senha-bruno",
    APP_USER_3: "Bruno"
  };

  assert.equal(carregarUsuarios(env).length, 3);
  assert.equal(autenticarUsuario("senha-dono", env).nome, "Otavio");
  assert.equal(autenticarUsuario("senha-ana", env).nome, "Ana");
  assert.equal(autenticarUsuario("senha-bruno", env).nome, "Bruno");
  assert.equal(autenticarUsuario("incorreta", env), null);
});
