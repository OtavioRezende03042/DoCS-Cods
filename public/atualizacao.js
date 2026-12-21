"use strict";

let registroPwa = null;
let atualizacaoEsperando = null;

function mostrarAvisoAtualizacao() {
  let aviso = document.querySelector("#aviso-atualizacao");
  if (!aviso) {
    aviso = document.createElement("aside");
    aviso.id = "aviso-atualizacao";
    aviso.innerHTML =
      '<span>Nova versão disponível.</span>' +
      '<button type="button" id="botao-atualizar">Atualizar agora</button>';
    document.body.append(aviso);

    document.querySelector("#botao-atualizar").addEventListener("click", () => {
      if (atualizacaoEsperando) {
        atualizacaoEsperando.postMessage({ type: "SKIP_WAITING" });
      }
    });
  }
  aviso.hidden = false;
}

async function iniciarAtualizacaoPwa() {
  if (!("serviceWorker" in navigator)) return;

  registroPwa = await navigator.serviceWorker.register("./sw.js");
  if (registroPwa.waiting) {
    atualizacaoEsperando = registroPwa.waiting;
    mostrarAvisoAtualizacao();
  }

  registroPwa.addEventListener("updatefound", () => {
    const instalacao = registroPwa.installing;
    if (!instalacao) return;
    instalacao.addEventListener("statechange", () => {
      if (instalacao.state === "installed" &&
          navigator.serviceWorker.controller) {
        atualizacaoEsperando = registroPwa.waiting;
        mostrarAvisoAtualizacao();
      }
    });
  });
}

navigator.serviceWorker && navigator.serviceWorker.addEventListener("controllerchange", () => {
  window.location.reload();
});

iniciarAtualizacaoPwa();
