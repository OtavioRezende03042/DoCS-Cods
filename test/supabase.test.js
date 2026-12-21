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
