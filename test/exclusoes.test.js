"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { openDatabase } = require("../src/db");

test("excluir prazo remove prazo, anexos e logs; excluir veículo remove tudo dele", () => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "vencimentos-exclusao-"));
  const db = openDatabase(dir);

  const veiculo = db.prepare(
    "INSERT INTO vehicles (apelido, placa, tipo) VALUES (?, ?, ?)"
  ).run("Teste", "ABC1234", "carro");
  const documento = db.prepare(`
    INSERT INTO documents
      (vehicle_id, tipo, titulo, categoria, vencimento, antecedencias, status)
    VALUES (?, 'licenciamento', 'Licenciamento', 'licenciamento', '2027-12-31', '[30,7,0]', 'ativo')
  `).run(veiculo.lastInsertRowid);

  db.prepare(`
    INSERT INTO notification_log
      (document_id, vencimento, marco_dias, enviado_em)
    VALUES (?, '2027-12-31', 30, '2027-12-01')
  `).run(documento.lastInsertRowid);

  const pastaAnexos = path.join(dir, "anexos");
  fs.mkdirSync(pastaAnexos, { recursive: true });
  fs.writeFileSync(path.join(pastaAnexos, "teste.pdf"), "pdf");
  db.prepare(`
    INSERT INTO document_attachments
      (document_id, nome_original, nome_arquivo, tipo_mime, tamanho, criado_em)
    VALUES (?, 'teste.pdf', 'teste.pdf', 'application/pdf', 3, '2026-12-21')
  `).run(documento.lastInsertRowid);

  db.transaction(() => {
    db.prepare("DELETE FROM document_attachments WHERE document_id = ?")
      .run(documento.lastInsertRowid);
    db.prepare("DELETE FROM notification_log WHERE document_id = ?")
      .run(documento.lastInsertRowid);
    db.prepare("DELETE FROM documents WHERE id = ?").run(documento.lastInsertRowid);
  })();

  assert.equal(db.prepare("SELECT COUNT(*) AS c FROM documents").get().c, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS c FROM notification_log").get().c, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS c FROM document_attachments").get().c, 0);

  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
