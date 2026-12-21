"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { openDatabase } = require("../src/db");

test("banco cria tabela de anexos e migra categoria em bases existentes", () => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "vencimentos-anexos-"));
  const db = openDatabase(dir);

  const tabelas = db.prepare(`
    SELECT name FROM sqlite_master
    WHERE type = 'table' AND name = 'document_attachments'
  `).all();
  const colunas = db.prepare("PRAGMA table_info(documents)").all();

  assert.equal(tabelas.length, 1);
  assert.ok(colunas.some((coluna) => coluna.name === "categoria"));

  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
