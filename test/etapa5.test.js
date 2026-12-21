"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const { openDatabase } = require("../src/db");
const { executarAvisos } = require("../src/execucoes");

test("simulacao de 30 dias nao cria registro de notificacao", async () => {
  const dir = fs.mkdtempSync(fs.realpathSync(os.tmpdir()) + "/vencimentos-etapa5-");
  const db = openDatabase(dir);

  const veiculo = db.prepare(
    "INSERT INTO vehicles (apelido, placa, tipo) VALUES (?, ?, ?)"
  ).run("Gol", "ABC1234", "carro");
  db.prepare(`
    INSERT INTO documents
      (vehicle_id, tipo, vencimento, antecedencias, status)
    VALUES (?, 'licenciamento', '2027-01-31', '[30,7,0]', 'ativo')
  `).run(veiculo.lastInsertRowid);

  const resultado = await executarAvisos(db, {
    hoje: "2027-01-01",
    simular: true
  });
  const registros = db.prepare("SELECT COUNT(*) AS total FROM notification_log").get();

  assert.equal(resultado.avisos.length, 1);
  assert.equal(resultado.avisos[0].marcoDias, 30);
  assert.equal(registros.total, 0);

  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
