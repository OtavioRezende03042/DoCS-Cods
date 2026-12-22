"use strict";

(() => {
let eventoInstalacao = null;
const supabase = window.supabaseClient;

function categoriaNome(categoria, tipo) {
  const nomes = {
    licenciamento: "Licenciamento",
    ipva: "IPVA",
    seguro: "Seguro",
    tag: "Tag",
    cnh: "CNH",
    revisao: "Revisão",
    extintor: "Extintor",
    multa: "Multa",
    laudo_eletromecanico: "Laudo eletromecânico",
    laudo_opacidade: "Laudo de opacidade",
    laudo_conformidade: "Laudo de conformidade",
    vistoria: "Vistoria",
    plano_manutencao: "Plano de manutenção",
    art: "ART",
    outro: "Outro"
  };
  return nomes[categoria] || (tipo ? tipo.toUpperCase() : "Documento");
}

function calcularDias(vencimento) {
  const [ano, mes, dia] = vencimento.split("-").map(Number);
  const hoje = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date()).split("-").map(Number);
  const vencUtc = Date.UTC(ano, mes - 1, dia);
  const hojeUtc = Date.UTC(hoje[0], hoje[1] - 1, hoje[2]);
  return Math.round((vencUtc - hojeUtc) / 86400000);
}

function statusPrazo(dias) {
  if (dias < 0) return "vermelho";
  if (dias <= 7) return "laranja";
  if (dias <= 30) return "amarelo";
  return "verde";
}

async function carregarVeiculosFiltro() {
  const { data, error } = await supabase
    .from("vehicles")
    .select("id, apelido, placa")
    .eq("ativo", true)
    .order("apelido");
  if (error) throw error;

  const filtro = document.querySelector("#filtro-veiculo");
  data.forEach((veiculo) => {
    const opcao = document.createElement("option");
    opcao.value = veiculo.id;
    opcao.textContent = `${veiculo.apelido} - ${veiculo.placa}`;
    filtro.append(opcao);
  });
}

async function carregarPrazos() {
  let consulta = supabase
    .from("documents")
    .select("*, vehicles(id, apelido, placa)")
    .eq("status", "ativo")
    .order("vencimento", { ascending: true });

  const veiculo = document.querySelector("#filtro-veiculo").value;
  const categoria = document.querySelector("#filtro-categoria").value;
  if (veiculo) consulta = consulta.eq("vehicle_id", Number(veiculo));
  if (categoria) consulta = consulta.eq("categoria", categoria);

  const { data, error } = await consulta;
  if (error) throw error;

  const documentos = (data || []).filter((item) => item.vehicles);
  const lista = document.querySelector("#lista-prazos");
  lista.replaceChildren();

  let vencidos = 0;
  let urgentes = 0;
  let atencao = 0;

  documentos.forEach((documento) => {
    const dias = calcularDias(documento.vencimento);
    const cor = statusPrazo(dias);
    if (cor === "vermelho") vencidos += 1;
    if (cor === "laranja") urgentes += 1;
    if (cor === "amarelo") atencao += 1;

    const cartao = document.createElement("article");
    cartao.className = `prazo ${cor}`;
    const faixa = document.createElement("div");
    faixa.setAttribute("aria-hidden", "true");
    const texto = document.createElement("div");
    const titulo = document.createElement("strong");
    titulo.textContent =
      `${categoriaNome(documento.categoria, documento.tipo)} - ` +
      `${documento.vehicles.apelido} (${documento.vehicles.placa})`;
    const detalhe = document.createElement("span");
    if (dias < 0) detalhe.textContent = `Vencido há ${Math.abs(dias)} dia(s) - ${documento.vencimento}`;
    else if (dias === 0) detalhe.textContent = `Vence hoje - ${documento.vencimento}`;
    else detalhe.textContent = `Faltam ${dias} dia(s) - ${documento.vencimento}`;
    texto.append(titulo, detalhe);

    const acoes = document.createElement("div");
    acoes.className = "acoes-prazo-painel";
    const editar = document.createElement("a");
    editar.href = `./prazo.html?id=${documento.id}`;
    editar.textContent = "Editar";
    const excluir = document.createElement("button");
    excluir.type = "button";
    excluir.className = "excluir-prazo-painel";
    excluir.textContent = "Excluir";
    excluir.addEventListener("click", async () => {
      if (!window.confirm("Excluir este prazo definitivamente?")) return;
      try {
        const anexos = await supabase
          .from("document_attachments")
          .select("storage_path")
          .eq("document_id", documento.id);
        if (anexos.error) throw anexos.error;
        if (anexos.data.length) {
          const removidos = await supabase.storage
            .from("documentos")
            .remove(anexos.data.map((anexo) => anexo.storage_path));
          if (removidos.error) throw removidos.error;
        }
        const resultado = await supabase.from("documents").delete().eq("id", documento.id);
        if (resultado.error) throw resultado.error;
        await carregarPrazos();
      } catch (erro) {
        document.querySelector("#lista-prazos").textContent = erro.message;
      }
    });
    acoes.append(editar, excluir);
    cartao.append(faixa, texto, acoes);
    lista.append(cartao);
  });

  document.querySelector("#total-vencidos").textContent = vencidos;
  document.querySelector("#total-urgentes").textContent = urgentes;
  document.querySelector("#total-atencao").textContent = atencao;
}

async function carregarPainel() {
  const sessao = await exigirSessaoSupabase();
  if (!sessao) return;
  await Promise.all([carregarVeiculosFiltro(), carregarPrazos()]);
}

document.querySelector("#filtro-veiculo").addEventListener("change", () => {
  carregarPrazos().catch((erro) => {
    document.querySelector("#lista-prazos").textContent = erro.message;
  });
});
document.querySelector("#filtro-categoria").addEventListener("change", () => {
  carregarPrazos().catch((erro) => {
    document.querySelector("#lista-prazos").textContent = erro.message;
  });
});
document.querySelector("#instalar-app").addEventListener("click", async () => {
  if (!eventoInstalacao) return;
  await eventoInstalacao.prompt();
  await eventoInstalacao.userChoice;
  eventoInstalacao = null;
  document.querySelector("#instalar-app").hidden = true;
});
document.querySelector("#sair").addEventListener("click", async () => {
  await supabase.auth.signOut();
  window.location.href = "./entrar.html";
});

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  eventoInstalacao = event;
  document.querySelector("#instalar-app").hidden = false;
});

carregarPainel().catch((erro) => {
  document.querySelector("#lista-prazos").textContent = erro.message;
});
})();
