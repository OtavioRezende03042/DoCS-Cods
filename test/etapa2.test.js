"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const { openDatabase } = require("../src/db");
const { calcularPainel } = require("../src/rotas");

test("painel calcula verde, amarelo, laranja e vermelho", () => {
  const dir = fs.mkdtempSync(fs.realpathSync(os.tmpdir()) + "/vencimentos-etapa2-");
  const db = openDatabase(dir);

  db.prepare("INSERT INTO vehicles (apelido, placa, tipo) VALUES (?, ?, ?)")
    .run("Verde", "AAA1111", "carro");
  db.prepare("INSERT INTO vehicles (apelido, placa, tipo) VALUES (?, ?, ?)")
    .run("Amarelo", "BBB2222", "moto");
  db.prepare("INSERT INTO vehicles (apelido, placa, tipo) VALUES (?, ?, ?)")
    .run("Laranja", "CCC3333", "caminhao");
  db.prepare("INSERT INTO vehicles (apelido, placa, tipo) VALUES (?, ?, ?)")
    .run("Vermelho", "DDD4444", "outro");

  const veiculos = db.prepare("SELECT id, apelido FROM vehicles").all();
  const vencimentos = {
    Verde: "2027-01-31",
    Amarelo: "2027-01-10",
    Laranja: "2026-12-28",
    Vermelho: "2026-12-20"
  };

  veiculos.forEach((veiculo) => {
    db.prepare(`
      INSERT INTO documents (vehicle_id, tipo, vencimento, antecedencias)
      VALUES (?, 'licenciamento', ?, '[]')
    `).run(veiculo.id, vencimentos[veiculo.apelido]);
  });

  const painel = calcularPainel(db, "2026-12-21", null);
  const cores = Object.fromEntries(painel.map((item) => [item.apelido, item.statusCor]));

  assert.deepEqual(cores, {
    Verde: "verde",
    Amarelo: "amarelo",
    Laranja: "laranja",
    Vermelho: "vermelho"
  });

  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("prazo pode ser criado e aparece no painel ordenado", () => {
  const dir = fs.mkdtempSync(fs.realpathSync(os.tmpdir()) + "/vencimentos-prazo-");
  const db = openDatabase(dir);

  const veiculo = db.prepare(
    "INSERT INTO vehicles (apelido, placa, tipo) VALUES (?, ?, ?)"
  ).run("Hilux", "VHC23S", "carro");

  const prazo = db.prepare(`
    INSERT INTO documents
      (vehicle_id, tipo, titulo, vencimento, antecedencias, status, observacao)
    VALUES (?, 'licenciamento', 'Licenciamento', '2027-01-31', '[30,7,0]', 'ativo', '')
  `).run(veiculo.lastInsertRowid);

  const painel = calcularPainel(db, "2026-12-21", veiculo.lastInsertRowid);

  assert.equal(painel.length, 1);
  assert.equal(painel[0].id, Number(prazo.lastInsertRowid));
  assert.equal(painel[0].vencimento, "2027-01-31");
  assert.equal(painel[0].statusCor, "verde");

  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
