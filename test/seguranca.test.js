"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("path");

test("server rejeita segredo curto em producao", () => {
  const server = fs.readFileSync(
    path.join(__dirname, "..", "server.js"),
    "utf8"
  );
  assert.match(server, /SESSION_SECRET deve ter pelo menos 32 caracteres/);
  assert.doesNotMatch(server, /troque-esta-chave-local-por-uma-chave-longa/);
});

test("login Supabase exige usuario permitido e perfil ativo", () => {
  const server = fs.readFileSync(
    path.join(__dirname, "..", "server.js"),
    "utf8"
  );
  assert.match(server, /emailsPermitidos/);
  assert.match(server, /perfil\.data\.ativo/);
  assert.match(server, /Usuário desativado ou sem perfil/);
});

test("PWA possui mensagem segura de atualizacao", () => {
  const atualizacao = fs.readFileSync(
    path.join(__dirname, "..", "public", "atualizacao.js"),
    "utf8"
  );
  const sw = fs.readFileSync(
    path.join(__dirname, "..", "public", "sw.js"),
    "utf8"
  );
  assert.match(atualizacao, /SKIP_WAITING/);
  assert.match(atualizacao, /controllerchange/);
  assert.match(sw, /SKIP_WAITING/);
});
