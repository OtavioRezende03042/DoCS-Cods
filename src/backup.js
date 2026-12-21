"use strict";

const fs = require("fs");
const path = require("path");
const cron = require("node-cron");

async function criarBackup(db, dataDir) {
  fs.mkdirSync(path.join(dataDir, "backups"), { recursive: true });
  const hoje = new Date().toISOString().slice(0, 10);
  const destino = path.join(dataDir, "backups", `app-${hoje}.db`);

  await db.backup(destino);
  removerExcedentes(path.join(dataDir, "backups"), 14);
  return destino;
}

function removerExcedentes(pasta, quantidade) {
  const arquivos = fs.readdirSync(pasta)
    .filter((nome) => /^app-\d{4}-\d{2}-\d{2}\.db$/.test(nome))
    .map((nome) => ({
      nome,
      caminho: path.join(pasta, nome),
      tempo: fs.statSync(path.join(pasta, nome)).mtimeMs
    }))
    .sort((a, b) => b.tempo - a.tempo);

  arquivos.slice(quantidade).forEach((arquivo) => fs.rmSync(arquivo.caminho));
}

function iniciarBackupDiario(db, dataDir) {
  return cron.schedule("30 2 * * *", () => {
    try {
      criarBackup(db, dataDir);
    } catch (erro) {
      console.error("Falha no backup diário:", erro.message);
    }
  }, { timezone: "America/Sao_Paulo" });
}

module.exports = { criarBackup, removerExcedentes, iniciarBackupDiario };
