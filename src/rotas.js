"use strict";

const express = require("express");
const { DateTime } = require("luxon");
const webPush = require("web-push");
const { executarAvisos } = require("./execucoes");
const fs = require("fs");
const path = require("path");
const { criarBackup } = require("./backup");
const multer = require("multer");

const TIPOS_VEICULO = new Set(["carro", "moto", "caminhao", "outro"]);
const TIPOS_DOCUMENTO = new Set([
  "licenciamento", "ipva", "seguro", "tag", "cnh",
  "revisao", "extintor", "multa", "outro"
]);
const CATEGORIAS_DOCUMENTO = new Set([
  "licenciamento",
  "ipva",
  "seguro",
  "tag",
  "cnh",
  "revisao",
  "extintor",
  "multa",
  "laudo_eletromecanico",
  "laudo_opacidade",
  "laudo_conformidade",
  "vistoria",
  "plano_manutencao",
  "art",
  "outro"
]);

function exigirLogin(req, res, next) {
  if (!req.session || !req.session.autorizado) {
    return res.status(401).json({ erro: "Faça login novamente." });
  }
  next();
}

function exigirAdmin(req, res, next) {
  if (!req.session || !req.session.usuario ||
      req.session.usuario.role !== "admin") {
    return res.status(403).json({ erro: "Ação exclusiva do administrador." });
  }
  next();
}

function dataValidaISO(valor) {
  return typeof valor === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(valor) &&
    DateTime.fromISO(valor).isValid;
}

function assinaturaArquivoValida(caminho, mime) {
  const arquivo = fs.openSync(caminho, "r");
  const tamanho = Math.min(12, fs.fstatSync(arquivo).size);
  const buffer = Buffer.alloc(tamanho);
  fs.readSync(arquivo, buffer, 0, tamanho, 0);
  fs.closeSync(arquivo);

  if (mime === "application/pdf") {
    return buffer.subarray(0, 5).toString("ascii").startsWith("%PDF-");
  }
  if (mime === "image/jpeg") {
    return buffer.length >= 3 &&
      buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mime === "image/png") {
    const assinatura = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    return buffer.subarray(0, 8).equals(assinatura);
  }
  return false;
}

function calcularPainel(db, hoje, vehicleId) {
  const hojeLuxon = DateTime.fromISO(hoje, { zone: "America/Sao_Paulo" }).startOf("day");
  const parametros = [];
  let filtro = "d.status = 'ativo'";

  if (vehicleId) {
    filtro += " AND d.vehicle_id = ?";
    parametros.push(Number(vehicleId));
  }

  const documentos = db.prepare(`
    SELECT d.*, v.apelido, v.placa
    FROM documents d
    JOIN vehicles v ON v.id = d.vehicle_id
    WHERE ${filtro}
      AND v.ativo = 1
    ORDER BY d.vencimento ASC
  `).all(...parametros);

  return documentos.map((documento) => {
    const vencimento = DateTime.fromISO(documento.vencimento, { zone: "America/Sao_Paulo" }).startOf("day");
    const diasRestantes = Math.round(vencimento.diff(hojeLuxon, "days").days);
    let statusCor = "verde";

    if (diasRestantes < 0) statusCor = "vermelho";
    else if (diasRestantes <= 7) statusCor = "laranja";
    else if (diasRestantes <= 30) statusCor = "amarelo";

    return {
      ...documento,
      antecedencias: JSON.parse(documento.antecedencias || "[]"),
      diasRestantes,
      statusCor
    };
  });
}

function criarRotas(db, dataDir) {
  const router = express.Router();
  router.use(exigirLogin);

  fs.mkdirSync(path.join(dataDir, "anexos"), { recursive: true });
  const storageAnexos = multer.diskStorage({
    destination: (_req, _file, done) => done(null, path.join(dataDir, "anexos")),
    filename: (_req, file, done) => {
      const extensoes = {
        "application/pdf": "pdf",
        "image/jpeg": "jpg",
        "image/png": "png"
      };
      const aleatorio = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      done(null, `${aleatorio}.${extensoes[file.mimetype] || "arquivo"}`);
    }
  });
  const uploadAnexo = multer({
    storage: storageAnexos,
    limits: { fileSize: 10 * 1024 * 1024, files: 5 },
    fileFilter: (_req, file, done) => {
      const permitidos = ["application/pdf", "image/jpeg", "image/png"];
      done(null, permitidos.includes(file.mimetype));
    }
  });

  router.get("/veiculos", (_req, res) => {
    const veiculos = db.prepare(`
      SELECT v.*,
        (
          SELECT d.vencimento
          FROM documents d
          WHERE d.vehicle_id = v.id AND d.status = 'ativo'
          ORDER BY d.vencimento ASC
          LIMIT 1
        ) AS proxima_pendencia
      FROM vehicles v
      WHERE v.ativo = 1
      ORDER BY v.apelido ASC
    `).all();
    res.json(veiculos);
  });

  router.post("/veiculos", (req, res) => {
    const { apelido, placa, tipo, observacao = "" } = req.body || {};

    if (!apelido || !placa || !TIPOS_VEICULO.has(tipo)) {
      return res.status(400).json({ erro: "Informe apelido, placa e tipo válido." });
    }

    const resultado = db.prepare(`
      INSERT INTO vehicles (apelido, placa, tipo, observacao)
      VALUES (?, ?, ?, ?)
    `).run(String(apelido).trim(), String(placa).trim().toUpperCase(), tipo, String(observacao).trim());

    res.status(201).json({ id: resultado.lastInsertRowid });
  });

  router.put("/veiculos/:id", (req, res) => {
    const id = Number(req.params.id);
    const { apelido, placa, tipo, observacao = "" } = req.body || {};

    if (!id || !apelido || !placa || !TIPOS_VEICULO.has(tipo)) {
      return res.status(400).json({ erro: "Dados do veículo inválidos." });
    }

    const resultado = db.prepare(`
      UPDATE vehicles
      SET apelido = ?, placa = ?, tipo = ?, observacao = ?
      WHERE id = ? AND ativo = 1
    `).run(String(apelido).trim(), String(placa).trim().toUpperCase(), tipo, String(observacao).trim(), id);

    if (!resultado.changes) return res.status(404).json({ erro: "Veículo não encontrado." });
    res.json({ ok: true });
  });

  router.delete("/veiculos/:id", (req, res) => {
    const id = Number(req.params.id);
    if (!id) return res.status(400).json({ erro: "Veículo inválido." });

    const excluir = db.transaction(() => {
      const documentos = db.prepare("SELECT id FROM documents WHERE vehicle_id = ?")
        .all(id);

      for (const documento of documentos) {
        const anexos = db.prepare(
          "SELECT nome_arquivo FROM document_attachments WHERE document_id = ?"
        ).all(documento.id);
        for (const anexo of anexos) {
          const arquivo = path.join(dataDir, "anexos", anexo.nome_arquivo);
          if (fs.existsSync(arquivo)) fs.rmSync(arquivo);
        }
        db.prepare("DELETE FROM document_attachments WHERE document_id = ?")
          .run(documento.id);
        db.prepare("DELETE FROM notification_log WHERE document_id = ?")
          .run(documento.id);
        db.prepare("DELETE FROM documents WHERE id = ?").run(documento.id);
      }

      return db.prepare("DELETE FROM vehicles WHERE id = ?")
        .run(id);
    });

    const resultado = excluir();
    if (!resultado.changes) return res.status(404).json({ erro: "Veículo não encontrado." });
    res.json({ ok: true });
  });

  router.get("/documentos", (req, res) => {
    const hoje = typeof req.query.hoje === "string"
      ? req.query.hoje
      : DateTime.now().setZone("America/Sao_Paulo").toISODate();
    let documentos = calcularPainel(db, hoje, req.query.veiculo);
    if (req.query.categoria) {
      documentos = documentos.filter((documento) =>
        documento.categoria === req.query.categoria
      );
    }
    res.json({ hoje, documentos });
  });

  router.get("/documentos/:id", (req, res) => {
    const documento = db.prepare(`
      SELECT d.*, v.apelido, v.placa
      FROM documents d
      JOIN vehicles v ON v.id = d.vehicle_id
      WHERE d.id = ? AND d.status = 'ativo'
    `).get(Number(req.params.id));

    if (!documento) return res.status(404).json({ erro: "Prazo não encontrado." });
    documento.antecedencias = JSON.parse(documento.antecedencias || "[]");
    res.json(documento);
  });

  router.post("/documentos", (req, res) => {
    const {
      vehicle_id,
      tipo,
      titulo = "",
      categoria = "outro",
      vencimento,
      antecedencias = [],
      observacao = ""
    } = req.body || {};

    if (!Number(vehicle_id) || !TIPOS_DOCUMENTO.has(tipo) ||
        !CATEGORIAS_DOCUMENTO.has(categoria) || !dataValidaISO(vencimento)) {
      return res.status(400).json({ erro: "Veículo, tipo e data de vencimento válidos são obrigatórios." });
    }

    const veiculo = db.prepare("SELECT id FROM vehicles WHERE id = ? AND ativo = 1").get(Number(vehicle_id));
    if (!veiculo) return res.status(404).json({ erro: "Veículo não encontrado." });

    let listaAntecedencias = [];
    if (Array.isArray(antecedencias)) {
      listaAntecedencias = antecedencias
        .map(Number)
        .filter((dias) => Number.isInteger(dias) && dias >= 0);
    }

    const resultado = db.prepare(`
      INSERT INTO documents
        (vehicle_id, tipo, titulo, categoria, vencimento, antecedencias, status, adiado_ate, observacao)
      VALUES (?, ?, ?, ?, ?, ?, 'ativo', NULL, ?)
    `).run(
      Number(vehicle_id),
      tipo,
      String(titulo).trim(),
      categoria,
      vencimento,
      JSON.stringify(listaAntecedencias),
      String(observacao).trim()
    );

    res.status(201).json({ id: resultado.lastInsertRowid });
  });

  router.put("/documentos/:id", (req, res) => {
    const id = Number(req.params.id);
    const { tipo, titulo = "", categoria = "outro", vencimento, antecedencias = [], observacao = "" } = req.body || {};

    if (!id || !TIPOS_DOCUMENTO.has(tipo) ||
        !CATEGORIAS_DOCUMENTO.has(categoria) || !dataValidaISO(vencimento)) {
      return res.status(400).json({ erro: "Tipo e data de vencimento válidos são obrigatórios." });
    }

    let listaAntecedencias = [];
    if (Array.isArray(antecedencias)) {
      listaAntecedencias = antecedencias
        .map(Number)
        .filter((dias) => Number.isInteger(dias) && dias >= 0);
    }

    const resultado = db.prepare(`
      UPDATE documents
      SET tipo = ?, titulo = ?, categoria = ?, vencimento = ?, antecedencias = ?, observacao = ?
      WHERE id = ? AND status = 'ativo'
    `).run(tipo, String(titulo).trim(), categoria, vencimento, JSON.stringify(listaAntecedencias), String(observacao).trim(), id);

    if (!resultado.changes) return res.status(404).json({ erro: "Prazo não encontrado." });
    res.json({ ok: true });
  });

  router.post("/documentos/:id/arquivar", (req, res) => {
    const id = Number(req.params.id);
    const resultado = db.prepare(`
      UPDATE documents SET status = 'arquivado' WHERE id = ? AND status = 'ativo'
    `).run(id);

    if (!resultado.changes) return res.status(404).json({ erro: "Prazo não encontrado." });
    res.json({ ok: true });
  });

  router.delete("/documentos/:id", (req, res) => {
    const id = Number(req.params.id);
    if (!id) return res.status(400).json({ erro: "Prazo inválido." });

    const excluir = db.transaction(() => {
      const anexos = db.prepare(
        "SELECT nome_arquivo FROM document_attachments WHERE document_id = ?"
      ).all(id);
      for (const anexo of anexos) {
        const arquivo = path.join(dataDir, "anexos", anexo.nome_arquivo);
        if (fs.existsSync(arquivo)) fs.rmSync(arquivo);
      }

      db.prepare("DELETE FROM document_attachments WHERE document_id = ?").run(id);
      db.prepare("DELETE FROM notification_log WHERE document_id = ?").run(id);
      return db.prepare("DELETE FROM documents WHERE id = ?").run(id);
    });

    const resultado = excluir();
    if (!resultado.changes) return res.status(404).json({ erro: "Prazo não encontrado." });
    res.json({ ok: true });
  });

  router.post("/documentos/:id/renovar", (req, res) => {
    const id = Number(req.params.id);
    const novaData = req.body && req.body.nova_data;

    if (!dataValidaISO(novaData)) {
      return res.status(400).json({ erro: "Informe uma nova data válida." });
    }

    const antigo = db.prepare(
      "SELECT * FROM documents WHERE id = ? AND status = 'ativo'"
    ).get(id);
    if (!antigo) return res.status(404).json({ erro: "Prazo não encontrado." });

    const renovar = db.transaction(() => {
      db.prepare("UPDATE documents SET status = 'renovado' WHERE id = ?").run(id);
      const novo = db.prepare(`
        INSERT INTO documents
          (vehicle_id, tipo, titulo, categoria, vencimento, antecedencias, status, adiado_ate, observacao)
        VALUES (?, ?, ?, ?, ?, ?, 'ativo', NULL, ?)
      `).run(
        antigo.vehicle_id,
        antigo.tipo,
        antigo.titulo,
        antigo.categoria || "outro",
        novaData,
        antigo.antecedencias,
        antigo.observacao
      );
      return novo.lastInsertRowid;
    });

    res.json({ ok: true, novo_id: renovar() });
  });

  router.post("/documentos/:id/adiar", (req, res) => {
    const id = Number(req.params.id);
    const dias = Number(req.body && req.body.dias);
    if (![1, 3, 7].includes(dias)) {
      return res.status(400).json({ erro: "Escolha adiar por 1, 3 ou 7 dias." });
    }

    const documento = db.prepare(
      "SELECT vencimento FROM documents WHERE id = ? AND status = 'ativo'"
    ).get(id);
    if (!documento) return res.status(404).json({ erro: "Prazo não encontrado." });

    const adiadoAte = DateTime.now()
      .setZone("America/Sao_Paulo")
      .startOf("day")
      .plus({ days: dias })
      .toISODate();

    db.prepare("UPDATE documents SET adiado_ate = ? WHERE id = ?")
      .run(adiadoAte, id);
    res.json({ ok: true, adiado_ate: adiadoAte });
  });

  router.get("/documentos/:id/anexos", (req, res) => {
    const anexos = db.prepare(`
      SELECT id, nome_original, tipo_mime, tamanho, criado_em
      FROM document_attachments
      WHERE document_id = ?
      ORDER BY criado_em DESC
    `).all(Number(req.params.id));
    res.json(anexos);
  });

  router.post("/documentos/:id/anexos", (req, res, next) => {
    const id = Number(req.params.id);
    const documento = db.prepare(
      "SELECT id FROM documents WHERE id = ?"
    ).get(id);
    if (!documento) return res.status(404).json({ erro: "Prazo não encontrado." });
    uploadAnexo.array("arquivos", 5)(req, res, (erro) => {
      if (erro) {
        if (erro.code === "LIMIT_FILE_SIZE") {
          return res.status(400).json({ erro: "Cada arquivo pode ter até 10 MB." });
        }
        if (erro.code === "LIMIT_FILE_COUNT") {
          return res.status(400).json({ erro: "Envie no máximo 5 arquivos por vez." });
        }
        return res.status(400).json({ erro: "Não foi possível enviar os arquivos." });
      }

      if (!req.files || req.files.length === 0) {
        return res.status(400).json({ erro: "Selecione PDF, JPG ou PNG." });
      }

      for (const arquivo of req.files) {
        if (!assinaturaArquivoValida(arquivo.path, arquivo.mimetype)) {
          fs.rmSync(arquivo.path);
          return res.status(400).json({
            erro: "O conteúdo do arquivo não corresponde ao formato declarado."
          });
        }
      }

      const inserir = db.prepare(`
        INSERT INTO document_attachments
          (document_id, nome_original, nome_arquivo, tipo_mime, tamanho, criado_em)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      const adicionados = [];
      for (const arquivo of req.files) {
        const nomeSeguro = String(arquivo.originalname).replace(/[^\w.\- ()]/g, "_").slice(0, 180);
        inserir.run(id, nomeSeguro, arquivo.filename, arquivo.mimetype, arquivo.size, new Date().toISOString());
        adicionados.push(nomeSeguro);
      }
      res.status(201).json({ ok: true, adicionados });
    });
  });

  router.get("/anexos/:id/download", (req, res) => {
    const anexo = db.prepare(
      "SELECT * FROM document_attachments WHERE id = ?"
    ).get(Number(req.params.id));
    if (!anexo) return res.status(404).json({ erro: "Anexo não encontrado." });

    const arquivo = path.join(dataDir, "anexos", anexo.nome_arquivo);
    if (!fs.existsSync(arquivo)) {
      return res.status(404).json({ erro: "Arquivo não existe mais no servidor." });
    }
    res.setHeader("Content-Type", anexo.tipo_mime);
    res.download(arquivo, anexo.nome_original);
  });

  router.delete("/anexos/:id", (req, res) => {
    const anexo = db.prepare(
      "SELECT * FROM document_attachments WHERE id = ?"
    ).get(Number(req.params.id));
    if (!anexo) return res.status(404).json({ erro: "Anexo não encontrado." });

    const arquivo = path.join(dataDir, "anexos", anexo.nome_arquivo);
    if (fs.existsSync(arquivo)) fs.rmSync(arquivo);
    db.prepare("DELETE FROM document_attachments WHERE id = ?").run(anexo.id);
    res.json({ ok: true });
  });

  router.get("/push/public-key", (_req, res) => {
    res.json({ publicKey: process.env.VAPID_PUBLIC_KEY || "" });
  });

  router.get("/push/status", (req, res) => {
    const assinaturas = db.prepare(
      "SELECT id, dispositivo, criada_em FROM push_subscriptions WHERE ativa = 1"
    ).all();
    res.json({ ativos: assinaturas.length, aparelhos: assinaturas });
  });

  router.post("/push/subscribe", (req, res) => {
    const assinatura = req.body && req.body.subscription;
    const dispositivo = req.body && req.body.dispositivo
      ? String(req.body.dispositivo).slice(0, 100)
      : "";

    if (!assinatura || !assinatura.endpoint || !assinatura.keys ||
        !assinatura.keys.p256dh || !assinatura.keys.auth) {
      return res.status(400).json({ erro: "Assinatura push inválida." });
    }

    db.prepare(`
      INSERT INTO push_subscriptions
        (endpoint, p256dh, auth, dispositivo, criada_em, ativa)
      VALUES (?, ?, ?, ?, ?, 1)
      ON CONFLICT(endpoint) DO UPDATE SET
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        dispositivo = excluded.dispositivo,
        ativa = 1
    `).run(
      assinatura.endpoint,
      assinatura.keys.p256dh,
      assinatura.keys.auth,
      dispositivo,
      new Date().toISOString()
    );

    res.json({ ok: true });
  });

  router.post("/push/test", async (_req, res) => {
    if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) {
      return res.status(400).json({ erro: "Configure as chaves VAPID antes do teste." });
    }

    const assinaturas = db.prepare(
      "SELECT * FROM push_subscriptions WHERE ativa = 1"
    ).all();

    if (assinaturas.length === 0) {
      return res.status(400).json({ erro: "Nenhum aparelho ativado neste navegador." });
    }

    let recebidas = 0;
    for (const assinatura of assinaturas) {
      try {
        await webPush.sendNotification({
          endpoint: assinatura.endpoint,
          keys: { p256dh: assinatura.p256dh, auth: assinatura.auth }
        }, JSON.stringify({
          title: "Vencimentos de veículos",
          body: "Notificação de teste enviada pelo servidor.",
          url: "/index.html"
        }));
        recebidas += 1;
      } catch (erro) {
        if (erro.statusCode === 404 || erro.statusCode === 410) {
          db.prepare("UPDATE push_subscriptions SET ativa = 0 WHERE id = ?")
            .run(assinatura.id);
        }
      }
    }

    if (recebidas === 0) {
      return res.status(502).json({ erro: "Nenhum aparelho recebeu a notificação." });
    }

    res.json({ ok: true, recebidas });
  });

  router.post("/admin/rodar-avisos", exigirAdmin, async (req, res) => {
    const hoje = req.body && req.body.hoje;
    const simular = Boolean(req.body && req.body.simular);
    try {
      const resultado = await executarAvisos(db, { hoje, simular });
      db.prepare(`
        INSERT OR REPLACE INTO settings (chave, valor)
        VALUES ('ultima_execucao', ?)
      `).run(JSON.stringify({ hoje: resultado.hoje, executadoEm: new Date().toISOString(), total: resultado.avisos.length }));
      res.json(resultado);
    } catch (erro) {
      res.status(500).json({ erro: "Não foi possível executar os avisos." });
    }
  });

  router.get("/admin/configuracoes", exigirAdmin, (_req, res) => {
    const dados = db.prepare(
      "SELECT chave, valor FROM settings WHERE chave IN ('marcos_padrao','horario_envio','ultima_execucao')"
    ).all();
    const resultado = {};
    dados.forEach((linha) => { resultado[linha.chave] = linha.valor; });
    res.json(resultado);
  });

  router.put("/admin/configuracoes", exigirAdmin, (req, res) => {
    const marcos = req.body && req.body.marcos_padrao;
    const horario = req.body && req.body.horario_envio;

    if (!Array.isArray(marcos) ||
        marcos.some((marco) => !Number.isInteger(Number(marco)) || Number(marco) < 0)) {
      return res.status(400).json({ erro: "Marcos padrão inválidos." });
    }
    if (typeof horario !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(horario)) {
      return res.status(400).json({ erro: "Horário inválido." });
    }

    db.prepare("INSERT OR REPLACE INTO settings (chave, valor) VALUES (?, ?)")
      .run("marcos_padrao", JSON.stringify(marcos.map(Number)));
    db.prepare("INSERT OR REPLACE INTO settings (chave, valor) VALUES (?, ?)")
      .run("horario_envio", horario);

    res.json({ ok: true });
  });

  router.get("/admin/backup", exigirAdmin, async (_req, res) => {
    try {
      const destino = await criarBackup(db, dataDir);
      res.download(destino, path.basename(destino));
    } catch (_erro) {
      res.status(500).json({ erro: "Não foi possível criar o backup." });
    }
  });

  return router;
}

module.exports = { criarRotas, calcularPainel };
