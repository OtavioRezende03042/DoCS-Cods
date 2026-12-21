"use strict";

const CACHE_NAME = "vencimentos-v9";
const ARQUIVOS_BASE = [
  "/",
  "/index.html",
  "/entrar.html",
  "/veiculos.html",
  "/prazo.html",
  "/estilo.css",
  "/app.js",
  "/login.js",
  "/veiculos.js",
  "/prazo.js",
  "/configuracoes.html",
  "/push.js",
  "/atualizacao.js",
  "/manifest.json",
  "/icons/icon-192.svg",
  "/icons/icon-512.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ARQUIVOS_BASE))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(
        nomes
          .filter((nome) => nome !== CACHE_NAME)
          .map((nome) => caches.delete(nome))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("push", (event) => {
  let dados = {
    title: "Vencimentos de veículos",
    body: "Você recebeu um novo aviso.",
    url: "/index.html"
  };

  if (event.data) {
    try {
      dados = event.data.json();
    } catch (_erro) {}
  }

  event.waitUntil(
    self.registration.showNotification(dados.title || "Vencimentos de veículos", {
      body: dados.body || "",
      icon: "/icons/icon-192.svg",
      badge: "/icons/icon-192.svg",
      data: { url: dados.url || "/index.html" }
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const destino = event.notification.data && event.notification.data.url
    ? event.notification.data.url
    : "/index.html";

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true })
      .then((abas) => {
        const existente = abas.find((aba) => aba.url.includes(destino));
        if (existente) return existente.focus();
        return clients.openWindow(destino);
      })
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);
  if (url.pathname.startsWith("/api/")) return;

  event.respondWith(
    fetch(event.request)
      .then((resposta) => {
        const copia = resposta.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copia));
        return resposta;
      })
      .catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        return await cache.match(event.request) ||
          await cache.match("/index.html");
      })
  );
});
