"use strict";

const ativar = document.querySelector("#ativar-push");
const testar = document.querySelector("#teste-push");
const status = document.querySelector("#status-push");
const erro = document.querySelector("#erro-push");

async function api(url, opcoes) {
  const resposta = await fetch(url, opcoes);
  if (resposta.status === 401) {
    window.location.href = "/entrar.html";
    return null;
  }
  const texto = await resposta.text();
  let resultado = {};
  if (texto) {
    try {
      resultado = JSON.parse(texto);
    } catch (_erro) {
      throw new Error(`Resposta inválida do servidor (HTTP ${resposta.status}).`);
    }
  }
  if (!resposta.ok) throw new Error(resultado.erro || `Erro no servidor (HTTP ${resposta.status}).`);
  return resultado;
}

function chavePublicaVapid(chave) {
  const base64 = chave.replace(/-/g, "+").replace(/_/g, "/");
  const preenchimento = "=".repeat((4 - (base64.length % 4)) % 4);
  const bytes = atob(base64 + preenchimento);
  return Uint8Array.from(bytes, (caractere) => caractere.charCodeAt(0));
}

function appInstalada() {
  return window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;
}

async function atualizarStatus() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    status.textContent = "Este navegador não oferece notificações push.";
    ativar.disabled = true;
    testar.disabled = true;
    return;
  }

  const suporteIphone = /iPhone|iPad|iPod/.test(navigator.userAgent);
  if (suporteIphone && !appInstalada()) {
    status.textContent = "No iPhone ou iPad, abra Compartilhar e escolha Adicionar à Tela de Início.";
  } else {
    status.textContent = "Suporte a notificações disponível neste aparelho.";
  }

  const registro = await navigator.serviceWorker.ready;
  const assinatura = await registro.pushManager.getSubscription();

  if (assinatura) {
    try {
      await api("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subscription: assinatura.toJSON(),
          dispositivo: navigator.userAgent.slice(0, 100)
        })
      });
      const estadoServidor = await api("/api/push/status");
      testar.disabled = !estadoServidor || estadoServidor.ativos === 0;
      ativar.textContent = "Reativar neste aparelho";
      ativar.disabled = false;
      status.textContent = estadoServidor && estadoServidor.ativos > 0
        ? `${estadoServidor.ativos} aparelho(s) registrado(s) no servidor.`
        : "Assinatura local encontrada, mas não registrada no servidor.";
    } catch (falha) {
      testar.disabled = true;
      ativar.disabled = false;
      ativar.textContent = "Ativar novamente neste aparelho";
      erro.textContent = falha.message;
    }
  } else {
    testar.disabled = true;
    ativar.textContent = "Ativar avisos neste aparelho";
    ativar.disabled = false;
  }
}

ativar.addEventListener("click", async () => {
  erro.textContent = "";

  try {
    const permissao = await Notification.requestPermission();
    if (permissao !== "granted") {
      erro.textContent = "Permissão para notificações não foi concedida.";
      return;
    }

    const dadosChave = await api("/api/push/public-key");
    if (!dadosChave || !dadosChave.publicKey) {
      throw new Error("Chaves VAPID ainda não foram configuradas no servidor.");
    }

    const registro = await navigator.serviceWorker.ready;
    const assinaturaAntiga = await registro.pushManager.getSubscription();
    if (assinaturaAntiga) {
      await assinaturaAntiga.unsubscribe();
    }

    const assinatura = await registro.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: chavePublicaVapid(dadosChave.publicKey)
    });

    await api("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subscription: assinatura.toJSON(),
        dispositivo: navigator.userAgent.slice(0, 100)
      })
    });

    await atualizarStatus();
  } catch (falha) {
    erro.textContent = falha.message;
  }
});

testar.addEventListener("click", async () => {
  erro.textContent = "";
  testar.disabled = true;

  try {
    const resultado = await api("/api/push/test", { method: "POST" });
    if (resultado) {
      erro.textContent = `Notificação enviada para ${resultado.recebidas} aparelho(s).`;
    }
  } catch (falha) {
    erro.textContent = falha.message;
  } finally {
    testar.disabled = false;
  }
});

document.querySelector("#sair").addEventListener("click", async () => {
  await fetch("/api/logout", { method: "POST" });
  window.location.href = "/entrar.html";
});

async function carregarConfiguracoes() {
  try {
    const dados = await api("/api/admin/configuracoes");
    if (!dados) return;
    if (dados.marcos_padrao) {
      document.querySelector("#marcos-padrao").value =
        JSON.parse(dados.marcos_padrao).join(",");
    }
    if (dados.horario_envio) {
      document.querySelector("#horario-envio").value = dados.horario_envio;
    }
    if (dados.ultima_execucao) {
      const ultima = JSON.parse(dados.ultima_execucao);
      document.querySelector("#resultado-avisos").textContent =
        `Última execução: ${ultima.hoje}, ${ultima.total || 0} aviso(s).`;
    }
  } catch (_erro) {}
}

document.querySelector("#form-marcos").addEventListener("submit", async (event) => {
  event.preventDefault();
  const resultado = document.querySelector("#resultado-avisos");
  const marcos = document.querySelector("#marcos-padrao").value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map(Number);
  const horario = document.querySelector("#horario-envio").value;

  try {
    await api("/api/admin/configuracoes", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ marcos_padrao: marcos, horario_envio: horario })
    });
    resultado.textContent = "Configurações salvas.";
  } catch (falha) {
    resultado.textContent = falha.message;
  }
});

document.querySelector("#rodar-avisos").addEventListener("click", async () => {
  const resultado = document.querySelector("#resultado-avisos");
  resultado.textContent = "Executando...";
  try {
    const dados = await api("/api/admin/rodar-avisos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({})
    });

    document.querySelector("#baixar-backup").addEventListener("click", () => {
      window.location.href = "/api/admin/backup";
    });
    if (dados) {
      resultado.textContent = `Última execução: ${dados.hoje}, ${dados.avisos.length} aviso(s), ${dados.aparelhosReceberam || 0} aparelho(s).`;
    }
  } catch (falha) {
    resultado.textContent = falha.message;
  }
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").then(atualizarStatus).catch((falha) => {
    erro.textContent = falha.message;
  });
}

carregarConfiguracoes();
