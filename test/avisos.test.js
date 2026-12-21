"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { decidirAvisos } = require("../src/avisos");

function documento(extra = {}) {
  return {
    id: 1,
    apelido: "Gol",
    tipo: "licenciamento",
    vencimento: "2027-01-31",
    status: "ativo",
    adiado_ate: null,
    antecedencias: [30, 7, 0],
    ...extra
  };
}

test("avisa exatamente aos marcos 30, 7 e 0", () => {
  const casos = [
    ["2027-01-01", 30],
    ["2027-01-24", 7],
    ["2027-01-31", 0]
  ];

  for (const [hoje, marcoEsperado] of casos) {
    const resultado = decidirAvisos([documento()], [], hoje, [30, 7, 0]);
    assert.equal(resultado.avisos.length, 1);
    assert.equal(resultado.avisos[0].marcoDias, marcoEsperado);
  }

  for (const hoje of ["2027-01-02", "2027-01-23", "2027-01-30"]) {
    const logs = hoje === "2027-01-02"
      ? [{ document_id: 1, vencimento: "2027-01-31", marco_dias: 30 }]
      : hoje === "2027-01-23"
        ? [{ document_id: 1, vencimento: "2027-01-31", marco_dias: 30 }]
        : [
            { document_id: 1, vencimento: "2027-01-31", marco_dias: 30 },
            { document_id: 1, vencimento: "2027-01-31", marco_dias: 7 }
          ];
    const resultado = decidirAvisos([documento()], logs, hoje, [30, 7, 0]);
    assert.equal(resultado.avisos.length, 0);
  }
});

test("segunda execução no mesmo dia não repete aviso", () => {
  const doc = documento();
  const primeira = decidirAvisos([doc], [], "2027-01-01", [30, 7, 0]);
  const segunda = decidirAvisos([doc], primeira.novosLogs, "2027-01-01", [30, 7, 0]);
  assert.equal(segunda.avisos.length, 0);
});

test("cadastro a cinco dias gera apenas um aviso e registra marcos alcancados", () => {
  const resultado = decidirAvisos([documento()], [], "2027-01-26", [30, 7, 0]);
  assert.equal(resultado.avisos.length, 1);
  assert.deepEqual(
    resultado.novosLogs.map((log) => log.marco_dias).sort((a, b) => b - a),
    [30, 7]
  );
});

test("servidor fora do ar no dia 30 entrega no dia seguinte", () => {
  const resultado = decidirAvisos([documento()], [], "2027-01-02", [30, 7, 0]);
  assert.equal(resultado.avisos.length, 1);
  assert.equal(resultado.avisos[0].marcoDias, 30);
});

test("documento adiado volta a avisar no fim da soneca", () => {
  const adiado = documento({ adiado_ate: "2027-01-25" });
  assert.equal(decidirAvisos([adiado], [], "2027-01-20", [30, 7, 0]).avisos.length, 0);
  assert.equal(decidirAvisos([adiado], [], "2027-01-25", [30, 7, 0]).avisos.length, 1);
});

test("documento vencido gera lembrete uma vez por dia", () => {
  const doc = documento({ vencimento: "2027-01-30" });
  const primeira = decidirAvisos([doc], [], "2027-02-01", [30, 7, 0]);
  const segunda = decidirAvisos([doc], primeira.novosLogs, "2027-02-01", [30, 7, 0]);
  assert.equal(primeira.avisos.length, 1);
  assert.equal(segunda.avisos.length, 0);
  const diaSeguinte = decidirAvisos([doc], primeira.novosLogs, "2027-02-02", [30, 7, 0]);
  assert.equal(diaSeguinte.avisos.length, 1);
});

test("renovado ou arquivado nao gera aviso", () => {
  assert.equal(decidirAvisos([documento({ status: "renovado" })], [], "2027-01-01", [30, 7, 0]).avisos.length, 0);
  assert.equal(decidirAvisos([documento({ status: "arquivado" })], [], "2027-01-01", [30, 7, 0]).avisos.length, 0);
});

test("marcos personalizados prevalecem sobre o padrao", () => {
  const personalizado = documento({ antecedencias: [15, 3] });
  assert.equal(decidirAvisos([personalizado], [], "2027-01-16", [30, 7, 0]).avisos.length, 1);
  assert.equal(decidirAvisos([personalizado], [], "2027-01-15", [30, 7, 0]).avisos.length, 0);
});
