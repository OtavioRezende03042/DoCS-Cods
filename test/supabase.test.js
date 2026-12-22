"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("arquivo de migracao Supabase contem usuarios compartilhados e anexos", () => {
  const raiz = path.join(__dirname, "..");
  const sql = fs.readFileSync(
    path.join(raiz, "supabase", "migration-app.sql"),
    "utf8"
  );

  assert.match(sql, /create table if not exists public\.vehicles/);
  assert.match(sql, /create table if not exists public\.documents/);
  assert.match(sql, /create table if not exists public\.document_attachments/);
  assert.match(sql, /insert into storage\.buckets/);
  assert.match(sql, /usuario_ativo/);
  assert.match(sql, /usuario_admin/);
});

test("migracao restringe acesso anonimo, configura storage e torna-se reaplicavel", () => {
  const raiz = path.join(__dirname, "..");
  const sql = fs.readFileSync(
    path.join(raiz, "supabase", "migration-app.sql"),
    "utf8"
  );

  assert.match(sql, /revoke all on public\.user_profiles[\s\S]*from anon, authenticated/i);
  assert.doesNotMatch(sql, /grant all on all tables in schema public to anon/i);
  assert.match(sql, /allowed_mime_types/i);
  assert.match(sql, /drop policy if exists "administradores alteram configuracoes"/i);
  assert.match(sql, /notification_log_document_id_fkey[\s\S]*on delete cascade/i);
});

test("frontend Pages usa caminhos relativos e notificacoes exigem autorizacao", () => {
  const raiz = path.join(__dirname, "..");
  const arquivos = [
    "public/login.js",
    "public/supabase-client.js",
    "public/atualizacao.js",
    "public/sw.js"
  ];
  for (const arquivo of arquivos) {
    const conteudo = fs.readFileSync(path.join(raiz, arquivo), "utf8");
    assert.doesNotMatch(conteudo, /(?:href\s*=\s*|register\()["']\/(?:index|entrar|sw)\.html?/);
  }

  const funcao = fs.readFileSync(
    path.join(raiz, "supabase", "functions", "send-notifications", "index.ts"),
    "utf8"
  );
  assert.match(funcao, /profile\.role !== "admin"/);
  assert.match(funcao, /token === serviceKey/);
});

test("scripts do navegador isolam o identificador supabase do SDK global", () => {
  const raiz = path.join(__dirname, "..", "public");
  for (const arquivo of ["app.js", "login.js", "veiculos.js", "prazo.js", "push.js"]) {
    const conteudo = fs.readFileSync(path.join(raiz, arquivo), "utf8");
    assert.match(conteudo, /^"use strict";\s*\(\(\) => \{/);
    assert.match(conteudo, /\}\)\(\);\s*$/);
  }
});
