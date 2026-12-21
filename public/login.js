"use strict";

const form = document.querySelector("#login-form");
const erro = document.querySelector("#login-erro");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  erro.textContent = "";

  const dados = new FormData(form);

  try {
    const resposta = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: dados.get("email"), senha: dados.get("senha") })
    });
    const resultado = await resposta.json();

    if (!resposta.ok) {
      erro.textContent = resultado.erro || "Não foi possível entrar.";
      return;
    }

    window.location.href = "/index.html";
  } catch (_erro) {
    erro.textContent = "Erro ao conectar com o servidor.";
  }
});
