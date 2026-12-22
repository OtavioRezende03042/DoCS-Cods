"use strict";

(() => {
const supabase = window.supabaseClient;
const ativar = document.querySelector("#ativar-push");
const testar = document.querySelector("#teste-push");
const status = document.querySelector("#status-push");
const erro = document.querySelector("#erro-push");

function chavePublicaVapid(chave) {
  const base64 = chave.replace(/-/g, "+").replace(/_/g, "/");
  const preenchimento = "=".repeat((4 - (base64.length % 4)) % 4);
  const bytes = atob(base64 + preenchimento);
  return Uint8Array.from(bytes, (char) => char.charCodeAt(0));
}

async function atualizarStatus() {
  const sessao = await exigirSessaoSupabase();
  if (!sessao) return;
  if (!("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !("Notification" in window)) {
    status.textContent = "Este navegador não oferece notificações push.";
    ativar.disabled = true;
    testar.disabled = true;
    return;
  }

  const registro = await navigator.serviceWorker.ready;
  const assinatura = await registro.pushManager.getSubscription();
  status.textContent = assinatura
    ? "Avisos ativados neste aparelho."
    : Notification.permission === "denied"
      ? "Notificações bloqueadas nas permissões deste site."
      : "Avisos disponíveis neste aparelho.";
  testar.disabled = !assinatura;
  ativar.textContent = assinatura
    ? "Avisos já ativados neste aparelho"
    : "Ativar avisos neste aparelho";
  ativar.disabled = Boolean(assinatura);
}

ativar.addEventListener("click", async () => {
  erro.textContent = "";
  try {
    const permissao = await Notification.requestPermission();
    if (permissao !== "granted") throw new Error("Permissão não concedida.");

    const { data: chave, error: erroChave } = await supabase
      .from("settings")
      .select("valor")
      .eq("chave", "vapid_public_key")
      .maybeSingle();
    if (erroChave) throw erroChave;
    if (!chave) throw new Error("Chave VAPID pública não configurada.");

    const registro = await navigator.serviceWorker.ready;
    const assinaturaExistente = await registro.pushManager.getSubscription();
    const assinatura = assinaturaExistente || await registro.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: chavePublicaVapid(chave.valor)
    });
    const json = assinatura.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
      throw new Error("O navegador não forneceu uma assinatura push válida.");
    }
    const usuario = await supabase.auth.getUser();
    if (usuario.error || !usuario.data.user) throw new Error("Sessão inválida.");
    const salvo = await supabase.from("push_subscriptions").upsert({
      user_id: usuario.data.user.id,
      endpoint: json.endpoint,
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
      dispositivo: navigator.userAgent.slice(0, 100),
      ativa: true
    }, { onConflict: "endpoint" });
    if (salvo.error) throw salvo.error;
    await atualizarStatus();
  } catch (falha) {
    erro.textContent = falha.message;
  }
});

testar.addEventListener("click", async () => {
  erro.textContent = "";
  try {
    const { data, error } = await supabase.functions.invoke("send-notifications", {
      body: { test: true }
    });
    if (error) throw error;
    erro.textContent = data?.message || "Notificação solicitada.";
  } catch (falha) {
    erro.textContent = falha.message;
  }
});

async function carregarConfiguracoes() {
  await exigirSessaoSupabase();
  const usuario = await supabase.auth.getUser();
  if (usuario.error || !usuario.data.user) throw usuario.error || new Error("Sessão inválida.");
  const perfil = await supabase
    .from("user_profiles")
    .select("role")
    .eq("id", usuario.data.user.id)
    .single();
  if (perfil.error) throw perfil.error;
  document.querySelector("#config-admin").hidden = perfil.data.role !== "admin";

  if (perfil.data.role !== "admin") return;
  const marcos = await supabase
    .from("settings")
    .select("chave, valor")
    .in("chave", ["marcos_padrao", "ultima_execucao"]);
  if (marcos.error) throw marcos.error;
  if (marcos.data) {
    const mapa = Object.fromEntries(marcos.data.map((item) => [item.chave, item.valor]));
    if (mapa.marcos_padrao) {
      document.querySelector("#marcos-padrao").value =
        JSON.parse(mapa.marcos_padrao).join(",");
    }
  }
}

document.querySelector("#form-marcos").addEventListener("submit", async (event) => {
  event.preventDefault();
  const resultado = document.querySelector("#resultado-avisos");
  try {
    const valorMarcos = document.querySelector("#marcos-padrao").value.trim();
    if (!/^\d+(?:\s*,\s*\d+)*$/.test(valorMarcos)) {
      throw new Error("Informe dias válidos, separados por vírgula.");
    }
    const marcos = valorMarcos.split(",").map((item) => Number(item.trim()));
    if (marcos.length === 0 || marcos.some((item) => !Number.isInteger(item) || item < 0)) {
      throw new Error("Informe dias válidos, separados por vírgula.");
    }
    const salvo = await supabase.from("settings").upsert([
      { chave: "marcos_padrao", valor: JSON.stringify([...new Set(marcos)]) }
    ]);
    if (salvo.error) throw salvo.error;
    resultado.textContent = "Configurações salvas.";
  } catch (falha) {
    resultado.textContent = falha.message;
  }
});

document.querySelector("#rodar-avisos").addEventListener("click", async () => {
  const resultado = document.querySelector("#resultado-avisos");
  resultado.textContent = "Executando...";
  try {
    const { data, error } = await supabase.functions.invoke("send-notifications", {
      body: { test: false }
    });
    if (error) throw error;
    resultado.textContent = data?.message || "Execução concluída.";
  } catch (falha) {
    resultado.textContent = falha.message;
  }
});

document.querySelector("#sair").addEventListener("click", async () => {
  await supabase.auth.signOut();
  window.location.href = "./entrar.html";
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js")
    .then(atualizarStatus)
    .catch((falha) => {
      status.textContent = "Não foi possível verificar notificações neste aparelho.";
      erro.textContent = falha.message;
    });
}
carregarConfiguracoes().catch((falha) => {
  document.querySelector("#resultado-avisos").textContent = falha.message;
});
})();
