"use strict";

function senhaCorreta(informada, configurada) {
  return Boolean(configurada) && typeof informada === "string" && informada === configurada;
}

function carregarUsuarios(env) {
  const usuarios = [];

  if (env.APP_PASSWORD) {
    usuarios.push({
      id: "dono",
      nome: env.APP_USER_1 || "Dono",
      senha: env.APP_PASSWORD
    });
  }
  if (env.APP_PASSWORD_2) {
    usuarios.push({
      id: "usuario-2",
      nome: env.APP_USER_2 || "Usuário 2",
      senha: env.APP_PASSWORD_2
    });
  }
  if (env.APP_PASSWORD_3) {
    usuarios.push({
      id: "usuario-3",
      nome: env.APP_USER_3 || "Usuário 3",
      senha: env.APP_PASSWORD_3
    });
  }

  return usuarios;
}

function autenticarUsuario(informada, env) {
  return carregarUsuarios(env).find((usuario) => senhaCorreta(informada, usuario.senha)) || null;
}

function criarLimitadorTentativas(limite = 5, janelaMs = 60_000) {
  const tentativas = new Map();

  return function podeTentar(ip) {
    const agora = Date.now();
    const entrada = tentativas.get(ip);

    if (!entrada || agora - entrada.inicio >= janelaMs) {
      tentativas.set(ip, { inicio: agora, quantidade: 1 });
      return true;
    }

    if (entrada.quantidade >= limite) {
      return false;
    }

    entrada.quantidade += 1;
    return true;
  };
}

module.exports = { senhaCorreta, carregarUsuarios, autenticarUsuario, criarLimitadorTentativas };
