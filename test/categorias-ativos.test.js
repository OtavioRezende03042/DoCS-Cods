"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { openDatabase } = require("../src/db");

test("categoria fica salva no prazo e veículos excluídos são desativados", () => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "vencimentos-categorias-"));
  const db = openDatabase(dir);

  const veiculo = db.prepare(
    "INSERT INTO vehicles (apelido, placa, tipo) VALUES (?, ?, ?)"
  ).run("Hilux", "VHC23S", "caminhao");

  db.prepare(`
    INSERT INTO documents
      (vehicle_id, tipo, titulo, categoria, vencimento, antecedencias, status)
    VALUES (?, 'outro', 'Laudo', 'laudo_eletromecanico', '2027-01-31', '[30,7,0]', 'ativo')
  `).run(veiculo.lastInsertRowid);

  const prazo = db.prepare(
    "SELECT categoria FROM documents WHERE vehicle_id = ?"
  ).get(veiculo.lastInsertRowid);
  assert.equal(prazo.categoria, "laudo_eletromecanico");

  const excluir = db.transaction(() => {
    db.prepare("UPDATE documents SET status = 'arquivado' WHERE vehicle_id = ?")
      .run(veiculo.lastInsertRowid);
    db.prepare("UPDATE vehicles SET ativo = 0 WHERE id = ?")
      .run(veiculo.lastInsertRowid);
  });
  excluir();

  assert.equal(
    db.prepare("SELECT ativo FROM vehicles WHERE id = ?").get(veiculo.lastInsertRowid).ativo,
    0
  );
  assert.equal(
    db.prepare("SELECT status FROM documents WHERE vehicle_id = ?").get(veiculo.lastInsertRowid).status,
    "arquivado"
  );

  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
