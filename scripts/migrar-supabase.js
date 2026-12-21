"use strict";

const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");
const { criarClienteAdministrativo } = require("../src/supabase");
const crypto = require("crypto");

async function executar() {
  const supabase = criarClienteAdministrativo();
  if (!supabase) {
    throw new Error("Configure SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente.");
  }

  const dataDir = process.env.DATA_DIR || path.join(__dirname, "..", "data");
  const banco = new Database(path.join(dataDir, "app.db"), { readonly: true });
  const usuarios = [
    { email: process.env.SUPABASE_EMAIL_1, nome: process.env.APP_USER_1 || "Dono", role: "admin" },
    { email: process.env.SUPABASE_EMAIL_2, nome: process.env.APP_USER_2 || "Usuário 2", role: "editor" },
    { email: process.env.SUPABASE_EMAIL_3, nome: process.env.APP_USER_3 || "Usuário 3", role: "editor" }
  ].filter((usuario) => usuario.email);
  const senhaTemporaria = process.env.SUPABASE_TEMP_PASSWORD;

  if (usuarios.length === 0) {
    throw new Error("Configure SUPABASE_EMAIL_1, SUPABASE_EMAIL_2 e SUPABASE_EMAIL_3.");
  }
  if (senhaTemporaria) {
    for (const usuarioConfig of usuarios) {
      const existentes = await supabase.auth.admin.listUsers({
        page: 1,
        perPage: 100
      });
      if (existentes.error) throw existentes.error;
      const existente = existentes.data.users.find(
        (usuario) => usuario.email?.toLowerCase() === usuarioConfig.email.toLowerCase()
      );
      if (existente) {
        const perfil = await supabase.from("user_profiles").upsert({
          id: existente.id,
          nome: usuarioConfig.nome,
          role: usuarioConfig.role,
          ativo: true
        });
        if (perfil.error) throw perfil.error;
        continue;
      }

      const senhaIndividual = crypto.randomBytes(12).toString("base64url");

      const usuario = await supabase.auth.admin.createUser({
        email: usuarioConfig.email,
        password: senhaIndividual,
        email_confirm: true,
        user_metadata: {
          nome: usuarioConfig.nome,
          role: usuarioConfig.role,
          trocar_senha: true
        }
      });
      if (usuario.error) throw usuario.error;

      const perfil = await supabase.from("user_profiles").insert({
        id: usuario.data.user.id,
        nome: usuarioConfig.nome,
        role: usuarioConfig.role,
        ativo: true
      });
      if (perfil.error) throw perfil.error;
    }
  }

  const veiculos = banco.prepare("SELECT * FROM vehicles").all();
  for (const veiculo of veiculos) {
    const existente = await supabase.from("vehicles")
      .select("id")
      .eq("placa", veiculo.placa)
      .maybeSingle();
    if (existente.error) throw existente.error;
    if (existente.data) {
      veiculo.id_novo = existente.data.id;
      continue;
    }

    const resultado = await supabase.from("vehicles").insert({
      apelido: veiculo.apelido,
      placa: veiculo.placa,
      tipo: veiculo.tipo,
      observacao: veiculo.observacao || "",
      ativo: Boolean(veiculo.ativo)
    }).select("id").single();
    if (resultado.error) throw resultado.error;
    veiculo.id_novo = resultado.data.id;
  }

  const documentos = banco.prepare("SELECT * FROM documents").all();
  for (const documento of documentos) {
    const veiculo = veiculos.find((item) => item.id === documento.vehicle_id);
    if (!veiculo) throw new Error(`Veiculo local ${documento.vehicle_id} do prazo ${documento.id} nao encontrado.`);

    const resultado = await supabase.from("documents").insert({
      vehicle_id: veiculo.id_novo,
      tipo: documento.tipo,
      titulo: documento.titulo || "",
      categoria: documento.categoria || "outro",
      vencimento: documento.vencimento,
      antecedencias: JSON.parse(documento.antecedencias || "[]"),
      status: documento.status,
      adiado_ate: documento.adiado_ate || null,
      observacao: documento.observacao || ""
    }).select("id").single();
    if (resultado.error) throw resultado.error;
    documento.id_novo = resultado.data.id;
  }

  if (banco.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='document_attachments'").get()) {
    const anexos = banco.prepare("SELECT * FROM document_attachments").all();
    for (const anexo of anexos) {
      const documento = documentos.find((item) => item.id === anexo.document_id);
      if (!documento) throw new Error(`Prazo local ${anexo.document_id} do anexo ${anexo.id} nao encontrado.`);

      const origem = path.join(dataDir, "anexos", anexo.nome_arquivo);
      if (!fs.existsSync(origem)) throw new Error(`Arquivo do anexo local nao encontrado: ${anexo.nome_arquivo}`);
      const destino = `${documento.id_novo}/${anexo.nome_arquivo}`;
      const bytes = fs.readFileSync(origem);
      const enviado = await supabase.storage
        .from("documentos")
        .upload(destino, bytes, { contentType: anexo.tipo_mime, upsert: true });
      if (enviado.error) throw enviado.error;

      const registro = await supabase.from("document_attachments").insert({
        document_id: documento.id_novo,
        storage_path: destino,
        nome_original: anexo.nome_original,
        tipo_mime: anexo.tipo_mime,
        tamanho: anexo.tamanho
      });
      if (registro.error) throw registro.error;
    }
  }

  const logs = banco.prepare("SELECT * FROM notification_log").all();
  for (const log of logs) {
    const documento = documentos.find((item) => item.id === log.document_id);
    if (!documento) continue;
    const resultado = await supabase.from("notification_log").upsert({
      document_id: documento.id_novo,
      vencimento: log.vencimento,
      marco_dias: log.marco_dias,
      enviado_em: log.enviado_em
    }, { onConflict: "document_id,vencimento,marco_dias,enviado_em" });
    if (resultado.error) throw resultado.error;
  }

  const settings = banco.prepare("SELECT chave, valor FROM settings").all();
  if (process.env.VAPID_PUBLIC_KEY) {
    settings.push({ chave: "vapid_public_key", valor: process.env.VAPID_PUBLIC_KEY });
  }
  for (const setting of settings) {
    const resultado = await supabase.from("settings").upsert({
      chave: setting.chave,
      valor: setting.valor
    }, { onConflict: "chave" });
    if (resultado.error) throw resultado.error;
  }

  banco.close();
  console.log("Migração concluída.");
  console.log(`Veículos migrados: ${veiculos.length}`);
  console.log(`Documentos migrados: ${documentos.length}`);
}

executar().catch((erro) => {
  console.error("Falha na migração:", erro.message || erro);
  process.exit(1);
});
