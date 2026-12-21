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
  const eMails = [
    process.env.SUPABASE_EMAIL_1,
    process.env.SUPABASE_EMAIL_2,
    process.env.SUPABASE_EMAIL_3
  ].filter(Boolean);
  const nomes = [
    process.env.APP_USER_1 || "Dono",
    process.env.APP_USER_2 || "Usuário 2",
    process.env.APP_USER_3 || "Usuário 3"
  ];
  const senhaTemporaria = process.env.SUPABASE_TEMP_PASSWORD;

  if (eMails.length === 0) {
    throw new Error("Configure SUPABASE_EMAIL_1, SUPABASE_EMAIL_2 e SUPABASE_EMAIL_3.");
  }
  if (senhaTemporaria) {
    for (let indice = 0; indice < eMails.length; indice += 1) {
      const existentes = await supabase.auth.admin.listUsers({
        page: 1,
        perPage: 100
      });
      if (existentes.error) throw existentes.error;
      const existente = existentes.data.users.find(
        (usuario) => usuario.email?.toLowerCase() === eMails[indice].toLowerCase()
      );
      if (existente) {
        await supabase.from("user_profiles").upsert({
          id: existente.id,
          nome: nomes[indice],
          role: indice === 0 ? "admin" : "editor",
          ativo: true
        });
        continue;
      }

      const senhaIndividual = crypto.randomBytes(12).toString("base64url");

      const usuario = await supabase.auth.admin.createUser({
        email: eMails[indice],
        password: senhaIndividual,
        email_confirm: true,
        user_metadata: {
          nome: nomes[indice],
          role: indice === 0 ? "admin" : "editor",
          trocar_senha: true
        }
      });
      if (usuario.error) throw usuario.error;

      await supabase.from("user_profiles").insert({
        id: usuario.data.user.id,
        nome: nomes[indice],
        role: indice === 0 ? "admin" : "editor",
        ativo: true
      });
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
    if (!veiculo) continue;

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
      if (!documento) continue;

      const origem = path.join(dataDir, "anexos", anexo.nome_arquivo);
      if (!fs.existsSync(origem)) continue;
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

  banco.close();
  console.log("Migração concluída.");
  console.log(`Veículos migrados: ${veiculos.length}`);
  console.log(`Documentos migrados: ${documentos.length}`);
}

executar().catch((erro) => {
  console.error("Falha na migração:", erro.message || erro);
  process.exit(1);
});
