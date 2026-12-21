"use strict";

let eventoInstalacao = null;

async function iniciarPwa() {
  if ("serviceWorker" in navigator) {
    await navigator.serviceWorker.register("/sw.js");
  }
}

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  eventoInstalacao = event;
  const botao = document.querySelector("#instalar-app");
  if (botao) botao.hidden = false;
});

window.addEventListener("appinstalled", () => {
  eventoInstalacao = null;
  const botao = document.querySelector("#instalar-app");
  if (botao) botao.hidden = true;
});

function categoriaNome(categoria, tipo) {
  const categorias = {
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
  return categorias[categoria] || (tipo ? tipo.toUpperCase() : "Documento");
}

async function api(url, opcoes) {
  const resposta = await fetch(url, opcoes);
  if (resposta.status === 401) {
    window.location.href = "/entrar.html";
    return null;
  }

  if (!resposta.ok) throw new Error((await resposta.json()).erro || "Erro no servidor.");
  return resposta.json();
}

async function carregar() {
  try {
    const veiculos = await api("/api/veiculos");
    const filtro = document.querySelector("#filtro-veiculo");

    if (veiculos) {
      veiculos.forEach((veiculo) => {
        const opcao = document.createElement("option");
        opcao.value = veiculo.id;
        opcao.textContent = `${veiculo.apelido} - ${veiculo.placa}`;
        filtro.append(opcao);
      });
    }

    await carregarPrazos();
  } catch (erro) {
    document.querySelector("#lista-prazos").textContent = erro.message;
  }
}

async function carregarPrazos() {
  const veiculo = document.querySelector("#filtro-veiculo").value;
  const categoria = document.querySelector("#filtro-categoria").value;
  const parametros = new URLSearchParams();
  if (veiculo) parametros.set("veiculo", veiculo);
  if (categoria) parametros.set("categoria", categoria);
  const url = `/api/documentos${parametros.size ? `?${parametros}` : ""}`;
  const dados = await api(url);
  if (!dados) return;

  const lista = document.querySelector("#lista-prazos");
  lista.replaceChildren();

  let vencidos = 0;
  let urgentes = 0;
  let atencao = 0;

  dados.documentos.forEach((documento) => {
    if (documento.statusCor === "vermelho") vencidos += 1;
    if (documento.statusCor === "laranja") urgentes += 1;
    if (documento.statusCor === "amarelo") atencao += 1;

    const cartao = document.createElement("article");
    cartao.className = `prazo ${documento.statusCor}`;

    const faixa = document.createElement("div");
    faixa.setAttribute("aria-hidden", "true");

    const texto = document.createElement("div");
    const titulo = document.createElement("strong");
    const categoria = categoriaNome(documento.categoria, documento.tipo);
    titulo.textContent = `${categoria} - ${documento.apelido} (${documento.placa})`;
    const detalhe = document.createElement("span");

    if (documento.diasRestantes < 0) {
      detalhe.textContent = `Vencido há ${Math.abs(documento.diasRestantes)} dia(s) - ${documento.vencimento}`;
    } else if (documento.diasRestantes === 0) {
      detalhe.textContent = `Vence hoje - ${documento.vencimento}`;
    } else {
      detalhe.textContent = `Faltam ${documento.diasRestantes} dia(s) - ${documento.vencimento}`;
    }

    texto.append(titulo, detalhe);

    const editar = document.createElement("a");
    editar.href = `/prazo.html?id=${documento.id}`;
    editar.textContent = "Editar";

    const excluir = document.createElement("button");
    excluir.type = "button";
    excluir.className = "excluir-prazo-painel";
    excluir.textContent = "Excluir";
    excluir.addEventListener("click", async () => {
      if (!window.confirm(`Excluir o prazo ${categoriaNome(documento.categoria, documento.tipo)} do veículo ${documento.apelido}?`)) return;
      try {
        await api(`/api/documentos/${encodeURIComponent(documento.id)}`, { method: "DELETE" });
        await carregarPrazos();
      } catch (erro) {
        document.querySelector("#lista-prazos").textContent = erro.message;
      }
    });

    const acoes = document.createElement("div");
    acoes.className = "acoes-prazo-painel";
    acoes.append(editar, excluir);

    cartao.append(faixa, texto, acoes);
    lista.append(cartao);
  });

  document.querySelector("#total-vencidos").textContent = vencidos;
  document.querySelector("#total-urgentes").textContent = urgentes;
  document.querySelector("#total-atencao").textContent = atencao;
}

document.querySelector("#filtro-veiculo").addEventListener("change", carregarPrazos);
document.querySelector("#filtro-categoria").addEventListener("change", carregarPrazos);
document.querySelector("#instalar-app").addEventListener("click", async () => {
  if (!eventoInstalacao) return;
  await eventoInstalacao.prompt();
  await eventoInstalacao.userChoice;
  eventoInstalacao = null;
  document.querySelector("#instalar-app").hidden = true;
});
document.querySelector("#sair").addEventListener("click", async () => {
  await fetch("/api/logout", { method: "POST" });
  window.location.href = "/entrar.html";
});

carregar();
iniciarPwa();
