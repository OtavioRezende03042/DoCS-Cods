"use strict";

const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");

function openDatabase(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new Database(path.join(dataDir, "app.db"));
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  db.exec(`
    CREATE TABLE IF NOT EXISTS vehicles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      apelido TEXT NOT NULL,
      placa TEXT NOT NULL,
      tipo TEXT NOT NULL,
      observacao TEXT NOT NULL DEFAULT '',
      ativo INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicle_id INTEGER NOT NULL,
      tipo TEXT NOT NULL,
      titulo TEXT NOT NULL DEFAULT '',
      vencimento TEXT NOT NULL,
      antecedencias TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'ativo',
      adiado_ate TEXT,
      observacao TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id)
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      dispositivo TEXT NOT NULL DEFAULT '',
      criada_em TEXT NOT NULL,
      ativa INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS notification_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      document_id INTEGER NOT NULL,
      vencimento TEXT NOT NULL,
      marco_dias INTEGER NOT NULL,
      enviado_em TEXT NOT NULL,
      FOREIGN KEY (document_id) REFERENCES documents(id)
    );

    CREATE TABLE IF NOT EXISTS settings (
      chave TEXT PRIMARY KEY,
      valor TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS document_attachments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      document_id INTEGER NOT NULL,
      nome_original TEXT NOT NULL,
      nome_arquivo TEXT NOT NULL,
      tipo_mime TEXT NOT NULL,
      tamanho INTEGER NOT NULL,
      criado_em TEXT NOT NULL,
      FOREIGN KEY (document_id) REFERENCES documents(id)
    );

    INSERT OR IGNORE INTO settings (chave, valor) VALUES ('marcos_padrao', '[30,7,0]');
    INSERT OR IGNORE INTO settings (chave, valor) VALUES ('horario_envio', '08:00');
  `);

  const colunasDocumento = db.prepare("PRAGMA table_info(documents)").all();
  if (!colunasDocumento.some((coluna) => coluna.name === "categoria")) {
    db.exec("ALTER TABLE documents ADD COLUMN categoria TEXT NOT NULL DEFAULT 'outro'");
  }

  return db;
}

module.exports = { openDatabase };
