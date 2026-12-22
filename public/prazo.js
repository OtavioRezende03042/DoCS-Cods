"use strict";

(() => {
const supabase = window.supabaseClient;
const idPrazo = new URLSearchParams(window.location.search).get("id");

async function removerAnexos(documentId) {
  const anexos = await supabase
    .from("document_attachments")
    .select("storage_path")
    .eq("document_id", documentId);
  if (anexos.error) throw anexos.error;
  if (anexos.data.length === 0) return;

  const removidos = await supabase.storage
    .from("documentos")
    .remove(anexos.data.map((anexo) => anexo.storage_path));
  if (removidos.error) throw removidos.error;
}

function hojeEmSaoPaulo() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
}

async function carregarVeiculos() {
  const { data, error } = await supabase
    .from("vehicles")
    .select("id, apelido, placa")
    .eq("ativo", true)
    .order("apelido");
  if (error) throw error;

  const select = document.querySelector("#vehicle_id");
  select.replaceChildren();
  if (!data || data.length === 0) {
    const opcao = document.createElement("option");
    opcao.value = "";
    opcao.textContent = "Cadastre um veículo primeiro";
    opcao.disabled = true;
    opcao.selected = true;
    select.append(opcao);
    select.disabled = true;
    return;
  }

  data.forEach((veiculo) => {
    const opcao = document.createElement("option");
    opcao.value = veiculo.id;
    opcao.textContent = `${veiculo.apelido} - ${veiculo.placa}`;
    select.append(opcao);
  });
}

async function carregarPrazo() {
  const acesso = await exigirSessaoSupabase();
  if (!acesso) return;
  await carregarVeiculos();
  if (!idPrazo) return;

  const { data, error } = await supabase
    .from("documents")
    .select("*")
    .eq("id", Number(idPrazo))
    .eq("status", "ativo")
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    document.querySelector("#erro-prazo").textContent = "Prazo não encontrado.";
    return;
  }

  document.querySelector("#titulo-prazo").textContent = "Editar documento";
  document.querySelector("#acoes-prazo").hidden = false;
  document.querySelector("#anexos-prazo").hidden = false;
  document.querySelector("#vehicle_id").value = data.vehicle_id;
  document.querySelector('[name="tipo"]').value = data.tipo;
  document.querySelector('[name="titulo"]').value = data.titulo || "";
  document.querySelector('[name="categoria"]').value = data.categoria || "outro";
  document.querySelector('[name="vencimento"]').value = data.vencimento;
  document.querySelector('[name="observacao"]').value = data.observacao || "";

  const antecedentes = Array.isArray(data.antecedencias)
    ? data.antecedencias
    : JSON.parse(data.antecedencias || "[]");
  document.querySelectorAll('[name="marco"]').forEach((checkbox) => {
    checkbox.checked = antecedentes.includes(Number(checkbox.value));
  });
  await carregarAnexos();
}

document.querySelector("#form-prazo").addEventListener("submit", async (event) => {
  event.preventDefault();
  const erro = document.querySelector("#erro-prazo");
  erro.textContent = "";
  const dados = new FormData(event.currentTarget);
  const marcos = dados.getAll("marco").map(Number);
  const vehicleId = Number(dados.get("vehicle_id"));
  if (!vehicleId) {
    erro.textContent = "Selecione um veículo.";
    return;
  }

  const registro = {
    vehicle_id: vehicleId,
    tipo: dados.get("tipo"),
    titulo: dados.get("titulo"),
    categoria: dados.get("categoria"),
    vencimento: dados.get("vencimento"),
    antecedencias: marcos,
    observacao: dados.get("observacao"),
    status: "ativo"
  };

  try {
    const resultado = idPrazo
      ? await supabase.from("documents").update(registro).eq("id", Number(idPrazo))
      : await supabase.from("documents").insert(registro);
    if (resultado.error) throw resultado.error;
    window.location.href = "./index.html";
  } catch (falha) {
    erro.textContent = falha.message;
  }
});

async function carregarAnexos() {
  if (!idPrazo) return;
  const lista = document.querySelector("#lista-anexos");
  const { data, error } = await supabase
    .from("document_attachments")
    .select("id, nome_original, tipo_mime, tamanho, storage_path")
    .eq("document_id", Number(idPrazo))
    .order("criado_em", { ascending: false });
  if (error) throw error;

  lista.replaceChildren();
  if (!data || data.length === 0) {
    const vazio = document.createElement("p");
    vazio.textContent = "Nenhum documento anexado.";
    lista.append(vazio);
    return;
  }

  for (const anexo of data) {
    const item = document.createElement("article");
    const nome = document.createElement("div");
    const titulo = document.createElement("strong");
    titulo.textContent = anexo.nome_original;
    const detalhe = document.createElement("span");
    detalhe.textContent = `${(anexo.tamanho / 1048576).toFixed(2)} MB`;
    nome.append(titulo, detalhe);

    const baixar = document.createElement("a");
    baixar.textContent = "Baixar";
    baixar.className = "botao-secundario";
    baixar.href = "#";
    baixar.addEventListener("click", async (event) => {
      event.preventDefault();
      const janela = window.open("about:blank", "_blank");
      if (!janela) {
        document.querySelector("#erro-anexo").textContent =
          "Permita pop-ups para baixar o anexo.";
        return;
      }
      janela.opener = null;
      try {
        const signed = await supabase.storage
          .from("documentos")
          .createSignedUrl(anexo.storage_path, 300);
        if (signed.error) throw signed.error;
        janela.location.href = signed.data.signedUrl;
      } catch (falha) {
        janela.close();
        document.querySelector("#erro-anexo").textContent = falha.message;
      }
    });

    const excluir = document.createElement("button");
    excluir.type = "button";
    excluir.className = "excluir-anexo";
    excluir.textContent = "Excluir";
    excluir.addEventListener("click", async () => {
      if (!window.confirm(`Excluir ${anexo.nome_original}?`)) return;
      try {
        const removido = await supabase.storage
          .from("documentos")
          .remove([anexo.storage_path]);
        if (removido.error) throw removido.error;
        const registro = await supabase
          .from("document_attachments")
          .delete()
          .eq("id", anexo.id);
        if (registro.error) throw registro.error;
        await carregarAnexos();
      } catch (falha) {
        document.querySelector("#erro-anexo").textContent = falha.message;
      }
    });

    item.append(nome, baixar, excluir);
    lista.append(item);
  }
}

document.querySelector("#form-anexo").addEventListener("submit", async (event) => {
  event.preventDefault();
  const erro = document.querySelector("#erro-anexo");
  const entrada = document.querySelector("#arquivos-anexo");
  if (!entrada.files.length) {
    erro.textContent = "Selecione pelo menos um arquivo.";
    return;
  }
  if (entrada.files.length > 5) {
    erro.textContent = "Envie no máximo 5 arquivos por vez.";
    return;
  }

  try {
    for (const arquivo of Array.from(entrada.files)) {
      if (arquivo.size > 10 * 1048576) {
        throw new Error("Cada arquivo pode ter até 10 MB.");
      }
      if (!["application/pdf", "image/jpeg", "image/png"].includes(arquivo.type)) {
        throw new Error("Envie apenas PDF, JPG ou PNG.");
      }

      const extensao = arquivo.type === "application/pdf"
        ? "pdf"
        : arquivo.type === "image/png" ? "png" : "jpg";
      const storagePath = `${idPrazo}/${crypto.randomUUID()}.${extensao}`;
      const enviado = await supabase.storage
        .from("documentos")
        .upload(storagePath, arquivo, { contentType: arquivo.type, upsert: false });
      if (enviado.error) throw enviado.error;

      const registro = await supabase.from("document_attachments").insert({
        document_id: Number(idPrazo),
        storage_path: storagePath,
        nome_original: arquivo.name,
        tipo_mime: arquivo.type,
        tamanho: arquivo.size
      });
      if (registro.error) {
        const rollback = await supabase.storage.from("documentos").remove([storagePath]);
        throw new Error(rollback.error
          ? `${registro.error.message} Falha ao remover arquivo enviado: ${rollback.error.message}`
          : registro.error.message);
      }
    }

    entrada.value = "";
    await carregarAnexos();
  } catch (falha) {
    erro.textContent = falha.message;
  }
});

document.querySelector("#renovar-prazo").addEventListener("click", async () => {
  const erro = document.querySelector("#erro-prazo");
  const novaData = document.querySelector("#nova-data").value;
  if (!novaData) {
    erro.textContent = "Informe a nova data.";
    return;
  }

  const { data: antigo, error } = await supabase
    .from("documents")
    .select("*")
    .eq("id", Number(idPrazo))
    .maybeSingle();
  if (error || !antigo) {
    erro.textContent = error ? error.message : "Prazo não encontrado.";
    return;
  }

  const novo = await supabase.from("documents").insert({
    vehicle_id: antigo.vehicle_id,
    tipo: antigo.tipo,
    titulo: antigo.titulo,
    categoria: antigo.categoria,
    vencimento: novaData,
    antecedencias: antigo.antecedencias,
    status: "ativo",
    observacao: antigo.observacao
  }).select("id").single();
  if (novo.error) {
    erro.textContent = novo.error.message;
    return;
  }
  const atualizado = await supabase
    .from("documents")
    .update({ status: "renovado" })
    .eq("id", antigo.id)
    .select("id")
    .single();
  if (atualizado.error) {
    const rollback = await supabase.from("documents").delete().eq("id", novo.data.id);
    erro.textContent = rollback.error
      ? `${atualizado.error.message} Não foi possível desfazer o novo prazo: ${rollback.error.message}`
      : atualizado.error.message;
    return;
  }
  window.location.href = "./index.html";
});

document.querySelectorAll(".adiar-prazo").forEach((botao) => {
  botao.addEventListener("click", async () => {
    const erro = document.querySelector("#erro-prazo");
    try {
      const dias = Number(botao.dataset.dias);
      const [ano, mes, dia] = hojeEmSaoPaulo().split("-").map(Number);
      const data = new Date(Date.UTC(ano, mes - 1, dia + dias));
      const adiadoAte = data.toISOString().slice(0, 10);
      const resultado = await supabase
        .from("documents")
        .update({ adiado_ate: adiadoAte })
        .eq("id", Number(idPrazo));
      if (resultado.error) throw resultado.error;
      erro.textContent = `Aviso adiado até ${adiadoAte}.`;
    } catch (falha) {
      erro.textContent = falha.message;
    }
  });
});

document.querySelector("#excluir-prazo").addEventListener("click", async () => {
  if (!window.confirm("Excluir este prazo definitivamente?")) return;
  const erro = document.querySelector("#erro-prazo");
  try {
    await removerAnexos(Number(idPrazo));
    const resultado = await supabase.from("documents").delete().eq("id", Number(idPrazo));
    if (resultado.error) throw resultado.error;
    window.location.href = "./index.html";
  } catch (falha) {
    erro.textContent = falha.message;
  }
});

document.querySelector("#sair").addEventListener("click", async () => {
  await supabase.auth.signOut();
  window.location.href = "./entrar.html";
});

carregarPrazo().catch((erro) => {
  document.querySelector("#erro-prazo").textContent = erro.message;
});
})();
