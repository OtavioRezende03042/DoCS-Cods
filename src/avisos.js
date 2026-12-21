"use strict";

const { DateTime } = require("luxon");

function calcularDiasRestantes(vencimento, hoje) {
  const venc = DateTime.fromISO(vencimento, { zone: "America/Sao_Paulo" }).startOf("day");
  const atual = DateTime.fromISO(hoje, { zone: "America/Sao_Paulo" }).startOf("day");
  if (!venc.isValid || !atual.isValid) return null;
  return Math.round(venc.diff(atual, "days").days);
}

function textoAviso(documento, diasRestantes) {
  if (diasRestantes > 0) {
    return `${documento.tipo.toUpperCase()} do ${documento.apelido}: vence em ${diasRestantes} dias (${documento.vencimentoDia})`;
  }
  if (diasRestantes === 0) {
    return `${documento.tipo.toUpperCase()} do ${documento.apelido}: vence hoje (${documento.vencimentoDia})`;
  }
  return `${documento.tipo.toUpperCase()} do ${documento.apelido}: vencido há ${Math.abs(diasRestantes)} dias (${documento.vencimentoDia})`;
}

function decidirAvisos(documentos, logs, hoje, marcosPadrao = [30, 7, 0]) {
  const avisos = [];
  const novosLogs = [];

  for (const documento of documentos) {
    if (documento.status !== "ativo") continue;
    if (documento.adiado_ate && hoje < documento.adiado_ate) continue;

    const diasRestantes = calcularDiasRestantes(documento.vencimento, hoje);
    if (diasRestantes === null) continue;

    let marcos = Array.isArray(documento.antecedencias) && documento.antecedencias.length > 0
      ? [...documento.antecedencias]
      : [...marcosPadrao];
    marcos = marcos.map(Number).filter((numero) => Number.isInteger(numero)).sort((a, b) => b - a);

    if (diasRestantes >= 0) {
      const alcancados = marcos.filter((marco) => marco >= diasRestantes);
      let novosMasNaoLogados = [];

      for (const marco of alcancados) {
        const jaLogado = logs.some((log) =>
          log.document_id === documento.id &&
          log.vencimento === documento.vencimento &&
          log.marco_dias === marco
        );
        const jaCriadoAgora = novosLogs.some((log) =>
          log.document_id === documento.id &&
          log.vencimento === documento.vencimento &&
          log.marco_dias === marco
        );
        if (!jaLogado && !jaCriadoAgora) {
          const novoLog = {
            document_id: documento.id,
            vencimento: documento.vencimento,
            marco_dias: marco,
            enviado_em: hoje
          };
          novosLogs.push(novoLog);
          novosMasNaoLogados.push(novoLog);
        }
      }

      if (novosMasNaoLogados.length > 0) {
        const marcoUrgente = novosMasNaoLogados
          .map((log) => log.marco_dias)
          .sort((a, b) => a - b)[0];
        avisos.push({
          documentId: documento.id,
          marcoDias: marcoUrgente,
          diasRestantes,
          texto: textoAviso({
            ...documento,
            vencimentoDia: DateTime.fromISO(documento.vencimento).toFormat("dd/MM")
          }, diasRestantes)
        });
      }
    } else {
      const jaAvisouHoje = logs.some((log) =>
        log.document_id === documento.id &&
        log.vencimento === documento.vencimento &&
        log.marco_dias === -1 &&
        log.enviado_em === hoje
      );

      if (!jaAvisouHoje) {
        novosLogs.push({
          document_id: documento.id,
          vencimento: documento.vencimento,
          marco_dias: -1,
          enviado_em: hoje
        });
        avisos.push({
          documentId: documento.id,
          marcoDias: -1,
          diasRestantes,
          texto: textoAviso({
            ...documento,
            vencimentoDia: DateTime.fromISO(documento.vencimento).toFormat("dd/MM")
          }, diasRestantes)
        });
      }
    }
  }

  return { avisos, novosLogs };
}

module.exports = { calcularDiasRestantes, decidirAvisos, textoAviso };
