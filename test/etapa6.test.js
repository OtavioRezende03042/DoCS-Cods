"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { openDatabase } = require("../src/db");
const { criarBackup, removerExcedentes } = require("../src/backup");

test("backup cria um arquivo SQLite valido e retencao deixa 14 arquivos", async () => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "vencimentos-etapa6-"));
  const db = openDatabase(dir);

  db.prepare("INSERT INTO vehicles (apelido, placa, tipo) VALUES ('Gol', 'ABC1234', 'carro')")
    .run();

  const destino = await criarBackup(db, dir);
  assert.ok(fs.existsSync(destino));
  assert.equal(path.extname(destino), ".db");

  const pasta = path.join(dir, "backups");
  for (let dia = 1; dia <= 16; dia += 1) {
    const nome = `app-2027-01-${String(dia).padStart(2, "0")}.db`;
    fs.writeFileSync(path.join(pasta, nome), "teste");
  }
  removerExcedentes(pasta, 14);

  const backups = fs.readdirSync(pasta)
    .filter((nome) => /^app-\d{4}-\d{2}-\d{2}\.db$/.test(nome));
  assert.equal(backups.length, 14);

  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
