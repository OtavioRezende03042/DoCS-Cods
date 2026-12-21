"use strict";

const webPush = require("web-push");
const { DateTime } = require("luxon");
const { decidirAvisos } = require("./avisos");

async function executarAvisos(db, options = {}) {
  const hoje = options.hoje ||
    DateTime.now().setZone("America/Sao_Paulo").toISODate();
  const simular = Boolean(options.simular);

  const documentos = db.prepare(`
    SELECT d.*, v.apelido, v.placa
    FROM documents d
    JOIN vehicles v ON v.id = d.vehicle_id
  `).all().map((documento) => ({
    ...documento,
    antecedencias: JSON.parse(documento.antecedencias || "[]")
  }));
  const logs = db.prepare("SELECT * FROM notification_log").all();
  const configuracao = db.prepare(
    "SELECT valor FROM settings WHERE chave = 'marcos_padrao'"
  ).get();
  let marcosPadrao = [30, 7, 0];
  if (configuracao) {
    try {
      marcosPadrao = JSON.parse(configuracao.valor);
    } catch (_erro) {}
  }

  const resultado = decidirAvisos(documentos, logs, hoje, marcosPadrao);
  if (simular) {
    return { hoje, simular: true, avisos: resultado.avisos, registros: resultado.novosLogs };
  }

  if (resultado.avisos.length === 0) {
    return { hoje, simular: false, avisos: [], registros: [] };
  }

  const assinaturas = db.prepare(
    "SELECT * FROM push_subscriptions WHERE ativa = 1"
  ).all();
  let aparelhosReceberam = 0;

  resultado.avisos.sort((a, b) =>
    a.diasRestantes - b.diasRestantes
  );
  const linhas = resultado.avisos.slice(0, 3).map((aviso) => aviso.texto);
  if (resultado.avisos.length > 3) {
    linhas.push(`e mais ${resultado.avisos.length - 3}`);
  }

  for (const assinatura of assinaturas) {
    try {
      await webPush.sendNotification({
        endpoint: assinatura.endpoint,
        keys: { p256dh: assinatura.p256dh, auth: assinatura.auth }
      }, JSON.stringify({
        title: "Vencimentos de veículos",
        body: linhas.join("\n"),
        url: "/index.html"
      }));
      aparelhosReceberam += 1;
    } catch (erro) {
      if (erro.statusCode === 404 || erro.statusCode === 410) {
        db.prepare("UPDATE push_subscriptions SET ativa = 0 WHERE id = ?")
          .run(assinatura.id);
      }
    }
  }

  if (aparelhosReceberam > 0) {
    const inserir = db.prepare(`
      INSERT INTO notification_log
        (document_id, vencimento, marco_dias, enviado_em)
      VALUES (?, ?, ?, ?)
    `);
    for (const registro of resultado.novosLogs) {
      const jaExiste = db.prepare(`
        SELECT 1 FROM notification_log
        WHERE document_id = ? AND vencimento = ? AND marco_dias = ? AND enviado_em = ?
      `).get(
        registro.document_id,
        registro.vencimento,
        registro.marco_dias,
        registro.enviado_em
      );
      if (!jaExiste) inserir.run(
        registro.document_id,
        registro.vencimento,
        registro.marco_dias,
        registro.enviado_em
      );
    }
  }

  return {
    hoje,
    simular: false,
    avisos: resultado.avisos,
    registros: aparelhosReceberam > 0 ? resultado.novosLogs : [],
    aparelhosReceberam
  };
}

module.exports = { executarAvisos };
