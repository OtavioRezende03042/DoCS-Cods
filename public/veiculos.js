"use strict";

(() => {
const supabase = window.supabaseClient;

async function carregarVeiculos() {
  const acesso = await exigirSessaoSupabase();
  if (!acesso) return;
  const { data, error } = await supabase
    .from("vehicles")
    .select("id, apelido, placa, tipo, observacao")
    .eq("ativo", true)
    .order("apelido");
  if (error) throw error;

  const lista = document.querySelector("#lista-veiculos");
  lista.replaceChildren();

  const veiculos = data || [];
  if (veiculos.length === 0) {
    lista.textContent = "Nenhum veículo cadastrado ainda.";
    return;
  }

  const resultadoPrazos = await supabase
    .from("documents")
    .select("vehicle_id, vencimento")
    .in("vehicle_id", veiculos.map((veiculo) => veiculo.id))
    .eq("status", "ativo")
    .order("vencimento", { ascending: true });
  if (resultadoPrazos.error) throw resultadoPrazos.error;

  const proximoPrazoPorVeiculo = new Map();
  for (const prazo of resultadoPrazos.data || []) {
    if (!proximoPrazoPorVeiculo.has(prazo.vehicle_id)) {
      proximoPrazoPorVeiculo.set(prazo.vehicle_id, prazo.vencimento);
    }
  }

  for (const veiculo of veiculos) {
    const cartao = document.createElement("article");
    const texto = document.createElement("div");
    const titulo = document.createElement("strong");
    titulo.textContent = `${veiculo.apelido} - ${veiculo.placa}`;
    const detalhe = document.createElement("span");
    detalhe.textContent = proximoPrazoPorVeiculo.has(veiculo.id)
      ? `Próximo prazo: ${proximoPrazoPorVeiculo.get(veiculo.id)}`
      : "Nenhum prazo ativo";
    texto.append(titulo, detalhe);

    const excluir = document.createElement("button");
    excluir.type = "button";
    excluir.textContent = "Excluir";
    excluir.className = "excluir-veiculo";
    excluir.addEventListener("click", async () => {
      if (!window.confirm(`Excluir definitivamente ${veiculo.apelido}?`)) return;
      const erro = document.querySelector("#erro-veiculo");
      erro.textContent = "";
      try {
        const documentos = await supabase
          .from("documents")
          .select("id")
          .eq("vehicle_id", veiculo.id);
        if (documentos.error) throw documentos.error;
        const ids = documentos.data.map((documento) => documento.id);
        if (ids.length) {
          const anexos = await supabase
            .from("document_attachments")
            .select("storage_path")
            .in("document_id", ids);
          if (anexos.error) throw anexos.error;
          if (anexos.data.length) {
            const removidos = await supabase.storage
              .from("documentos")
              .remove(anexos.data.map((anexo) => anexo.storage_path));
            if (removidos.error) throw removidos.error;
          }
          const excluidos = await supabase.from("documents").delete().in("id", ids);
          if (excluidos.error) throw excluidos.error;
        }
        const resultado = await supabase.from("vehicles").delete().eq("id", veiculo.id);
        if (resultado.error) throw resultado.error;
        await carregarVeiculos();
      } catch (falha) {
        erro.textContent = falha.message;
      }
    });

    cartao.append(document.createElement("div"), texto, excluir);
    lista.append(cartao);
  }
}

document.querySelector("#form-veiculo").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const erro = document.querySelector("#erro-veiculo");
  const dados = Object.fromEntries(new FormData(form));
  try {
    const resultado = await supabase.from("vehicles").insert({
      apelido: dados.apelido.trim(),
      placa: dados.placa.trim().toUpperCase(),
      tipo: dados.tipo,
      observacao: dados.observacao || "",
      ativo: true
    });
    if (resultado.error) throw resultado.error;
    form.reset();
    await carregarVeiculos();
  } catch (falha) {
    erro.textContent = falha.message;
  }
});

document.querySelector("#sair").addEventListener("click", async () => {
  await supabase.auth.signOut();
  window.location.href = "./entrar.html";
});

carregarVeiculos().catch((erro) => {
  document.querySelector("#erro-veiculo").textContent = erro.message;
});
})();
