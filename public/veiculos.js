"use strict";

async function api(url, opcoes) {
  const resposta = await fetch(url, opcoes);
  if (resposta.status === 401) {
    window.location.href = "/entrar.html";
    return null;
  }
  if (!resposta.ok) throw new Error((await resposta.json()).erro || "Erro no servidor.");
  return resposta.json();
}

async function carregarVeiculos() {
  const veiculos = await api("/api/veiculos");
  if (!veiculos) return;

  const lista = document.querySelector("#lista-veiculos");
  lista.replaceChildren();

  veiculos.forEach((veiculo) => {
    const cartao = document.createElement("article");
    const texto = document.createElement("div");
    const titulo = document.createElement("strong");
    titulo.textContent = `${veiculo.apelido} - ${veiculo.placa}`;
    const detalhe = document.createElement("span");
    detalhe.textContent = veiculo.proxima_pendencia
      ? `Próximo prazo: ${veiculo.proxima_pendencia}`
      : "Nenhum prazo ativo";
    texto.append(titulo, detalhe);
    const excluir = document.createElement("button");
    excluir.type = "button";
    excluir.textContent = "Excluir";
    excluir.className = "excluir-veiculo";
    excluir.addEventListener("click", async () => {
      if (!window.confirm(`Excluir definitivamente o veículo ${veiculo.apelido}? Todos os prazos e anexos dele serão removidos.`)) return;
      try {
        await api(`/api/veiculos/${encodeURIComponent(veiculo.id)}`, { method: "DELETE" });
        await carregarVeiculos();
      } catch (falha) {
        document.querySelector("#erro-veiculo").textContent = falha.message;
      }
    });
    cartao.append(document.createElement("div"), texto, excluir);
    lista.append(cartao);
  });
}

document.querySelector("#form-veiculo").addEventListener("submit", async (event) => {
  event.preventDefault();
  const erro = document.querySelector("#erro-veiculo");
  erro.textContent = "";
  const formulario = event.currentTarget;
  const dados = Object.fromEntries(new FormData(formulario));

  try {
    const resultado = await api("/api/veiculos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(dados)
    });
    if (!resultado) return;
    formulario.reset();
    await carregarVeiculos();
  } catch (falha) {
    erro.textContent = falha.message;
  }
});

document.querySelector("#sair").addEventListener("click", async () => {
  await fetch("/api/logout", { method: "POST" });
  window.location.href = "/entrar.html";
});

carregarVeiculos();
