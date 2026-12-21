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

async function iniciar() {
  const veiculos = await api("/api/veiculos");
  if (!veiculos) return;

  const select = document.querySelector("#vehicle_id");
  select.replaceChildren();
  if (veiculos.length === 0) {
    const opcao = document.createElement("option");
    opcao.value = "";
    opcao.textContent = "Cadastre um veículo primeiro";
    opcao.disabled = true;
    opcao.selected = true;
    select.append(opcao);
    select.disabled = true;
    document.querySelector("#erro-prazo").textContent =
      "Cadastre um veículo antes de criar um prazo.";
  }

  veiculos.forEach((veiculo) => {
    const opcao = document.createElement("option");
    opcao.value = veiculo.id;
    opcao.textContent = `${veiculo.apelido} - ${veiculo.placa}`;
    select.append(opcao);
  });

  const id = new URLSearchParams(window.location.search).get("id");
  if (id) {
    document.querySelector("#titulo-prazo").textContent = "Editar prazo";
    document.querySelector("#acoes-prazo").hidden = false;
    document.querySelector("#anexos-prazo").hidden = false;
    const documento = await api(`/api/documentos/${encodeURIComponent(id)}`);
    if (!documento) return;

    select.value = documento.vehicle_id;
    document.querySelector('[name="tipo"]').value = documento.tipo;
    document.querySelector('[name="titulo"]').value = documento.titulo;
    document.querySelector('[name="categoria"]').value = documento.categoria || "outro";
    document.querySelector('[name="vencimento"]').value = documento.vencimento;
    document.querySelector('[name="observacao"]').value = documento.observacao;
    document.querySelectorAll('[name="marco"]').forEach((checkbox) => {
      checkbox.checked = documento.antecedencias.includes(Number(checkbox.value));
    });
  }
}

document.querySelector("#form-prazo").addEventListener("submit", async (event) => {
  event.preventDefault();
  const erro = document.querySelector("#erro-prazo");
  erro.textContent = "";
  const form = event.currentTarget;
  const dados = new FormData(form);
  const marcos = dados.getAll("marco").map(Number);
  const botao = form.querySelector('button[type="submit"]');
  const vehicleId = Number(dados.get("vehicle_id"));

  if (!vehicleId) {
    erro.textContent = "Selecione um veículo.";
    return;
  }

  const corpo = {
    vehicle_id: vehicleId,
    tipo: dados.get("tipo"),
    titulo: dados.get("titulo"),
    categoria: dados.get("categoria"),
    vencimento: dados.get("vencimento"),
    antecedencias: marcos,
    observacao: dados.get("observacao")
  };

  const id = new URLSearchParams(window.location.search).get("id");

  try {
    botao.disabled = true;
    botao.textContent = "Salvando...";

    const resultado = await api(id ? `/api/documentos/${encodeURIComponent(id)}` : "/api/documentos", {
      method: id ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corpo)
    });

    if (!resultado) return;
    window.location.href = "/index.html";
  } catch (falha) {
    erro.textContent = falha.message;
  } finally {
    botao.disabled = false;
    botao.textContent = id ? "Salvar alterações" : "Salvar prazo";
  }
});

document.querySelector("#sair").addEventListener("click", async () => {
  await fetch("/api/logout", { method: "POST" });
  window.location.href = "/entrar.html";
});

const idPrazo = new URLSearchParams(window.location.search).get("id");

async function carregarAnexos() {
  if (!idPrazo) return;
  const lista = document.querySelector("#lista-anexos");
  try {
    const anexos = await api(`/api/documentos/${encodeURIComponent(idPrazo)}/anexos`);
    if (!anexos) return;
    lista.replaceChildren();

    if (anexos.length === 0) {
      const vazio = document.createElement("p");
      vazio.textContent = "Nenhum documento anexado.";
      lista.append(vazio);
      return;
    }

    anexos.forEach((anexo) => {
      const item = document.createElement("article");
      const nome = document.createElement("div");
      const titulo = document.createElement("strong");
      titulo.textContent = anexo.nome_original;
      const detalhe = document.createElement("span");
      const tamanhoMb = (anexo.tamanho / 1024 / 1024).toFixed(2);
      detalhe.textContent = `${tamanhoMb} MB`;
      nome.append(titulo, detalhe);

      const baixar = document.createElement("a");
      baixar.href = `/api/anexos/${anexo.id}/download`;
      baixar.textContent = "Baixar";
      baixar.className = "botao-secundario";

      const excluir = document.createElement("button");
      excluir.type = "button";
      excluir.textContent = "Excluir";
      excluir.className = "excluir-anexo";
      excluir.addEventListener("click", async () => {
        if (!window.confirm(`Excluir o arquivo ${anexo.nome_original}?`)) return;
        try {
          await api(`/api/anexos/${anexo.id}`, { method: "DELETE" });
          await carregarAnexos();
        } catch (falha) {
          document.querySelector("#erro-anexo").textContent = falha.message;
        }
      });

      item.append(nome, baixar, excluir);
      lista.append(item);
    });
  } catch (falha) {
    document.querySelector("#erro-anexo").textContent = falha.message;
  }
}

document.querySelector("#form-anexo").addEventListener("submit", async (event) => {
  event.preventDefault();
  const erro = document.querySelector("#erro-anexo");
  erro.textContent = "";
  const entrada = document.querySelector("#arquivos-anexo");

  if (!entrada.files.length) {
    erro.textContent = "Selecione pelo menos um arquivo.";
    return;
  }

  const formData = new FormData();
  [...entrada.files].slice(0, 5).forEach((arquivo) => formData.append("arquivos", arquivo));

  try {
    const resposta = await fetch(`/api/documentos/${encodeURIComponent(idPrazo)}/anexos`, {
      method: "POST",
      body: formData
    });
    if (!resposta.ok) {
      const resultado = await resposta.json();
      throw new Error(resultado.erro || "Não foi possível enviar os arquivos.");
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
    erro.textContent = "Informe a nova data de vencimento.";
    return;
  }

  try {
    await api(`/api/documentos/${encodeURIComponent(idPrazo)}/renovar`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nova_data: novaData })
    });
    window.location.href = "/index.html";
  } catch (falha) {
    erro.textContent = falha.message;
  }
});

document.querySelectorAll(".adiar-prazo").forEach((botao) => {
  botao.addEventListener("click", async () => {
    const erro = document.querySelector("#erro-prazo");
    try {
      await api(`/api/documentos/${encodeURIComponent(idPrazo)}/adiar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dias: Number(botao.dataset.dias) })
      });
      erro.textContent = `Prazo adiado por ${botao.dataset.dias} dia(s).`;
    } catch (falha) {
      erro.textContent = falha.message;
    }
  });
});

document.querySelector("#excluir-prazo").addEventListener("click", async () => {
  if (!idPrazo) return;
  if (!window.confirm("Excluir este prazo definitivamente? Os anexos e avisos dele também serão removidos.")) return;

  const erro = document.querySelector("#erro-prazo");
  try {
    await api(`/api/documentos/${encodeURIComponent(idPrazo)}`, { method: "DELETE" });
    window.location.href = "/index.html";
  } catch (falha) {
    erro.textContent = falha.message;
  }
});

iniciar();
carregarAnexos();
