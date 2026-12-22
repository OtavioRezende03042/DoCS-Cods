"use strict";

(() => {
const supabase = window.supabaseClient;

const form = document.querySelector("#login-form");
const erro = document.querySelector("#login-erro");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  erro.textContent = "";

  const dados = new FormData(form);

  try {
    const email = String(dados.get("email") || "").trim();
    const senha = String(dados.get("senha") || "");
    if (!email || !senha) {
      erro.textContent = "Informe e-mail e senha.";
      return;
    }

    const login = await supabase.auth.signInWithPassword({
      email,
      password: senha
    });
    if (login.error) {
      erro.textContent = "E-mail ou senha incorretos.";
      return;
    }

    const perfil = await supabase
      .from("user_profiles")
      .select("nome, role, ativo")
      .eq("id", login.data.user.id)
      .maybeSingle();
    if (perfil.error || !perfil.data || perfil.data.ativo !== true) {
      await supabase.auth.signOut();
      erro.textContent = "Usuário desativado ou sem perfil autorizado.";
      return;
    }

    window.location.href = "./index.html";
  } catch (_erro) {
    erro.textContent = "Erro ao conectar ao Supabase.";
  }
});
})();
