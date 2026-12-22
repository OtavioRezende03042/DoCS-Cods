"use strict";

const CACHE_NAME = "vencimentos-v14";
const ARQUIVOS_BASE = [
  "./",
  "./index.html",
  "./entrar.html",
  "./veiculos.html",
  "./prazo.html",
  "./configuracoes.html",
  "./estilo.css",
  "./app.js",
  "./login.js",
  "./veiculos.js",
  "./prazo.js",
  "./push.js",
  "./atualizacao.js",
  "./supabase-config.js",
  "./supabase-client.js",
  "./manifest.json",
  "./icons/icon-192.svg",
  "./icons/icon-512.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(
      ARQUIVOS_BASE.map((arquivo) => new Request(arquivo, { cache: "reload" }))
    ))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(
        nomes
          .filter((nome) => nome.startsWith("vencimentos-") && nome !== CACHE_NAME)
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
    url: "./index.html"
  };

  if (event.data) {
    try {
      dados = event.data.json();
    } catch (_erro) {}
  }

  event.waitUntil(
    self.registration.showNotification(dados.title || "Vencimentos de veículos", {
      body: dados.body || "",
      icon: "./icons/icon-192.svg",
      badge: "./icons/icon-192.svg",
      data: { url: dados.url || "./index.html" }
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const destino = event.notification.data && event.notification.data.url
    ? event.notification.data.url
    : "./index.html";
  const destinoUrl = new URL(destino, self.registration.scope).href;

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true })
      .then((abas) => {
        const existente = abas.find((aba) => aba.url === destinoUrl);
        if (existente) return existente.focus();
        return clients.openWindow(destinoUrl);
      })
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === "/api" ||
      url.pathname.includes("/api/") ||
      url.pathname === "/saude" ||
      url.pathname.includes("/rest/v1/") ||
      url.pathname.includes("/auth/v1/") ||
      url.pathname.includes("/functions/v1/") ||
      url.pathname.includes("/storage/v1/")) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const emCache = await cache.match(event.request);
      if (emCache) return emCache;

      try {
        const resposta = await fetch(event.request);
        if (resposta.ok) await cache.put(event.request, resposta.clone());
        return resposta;
      } catch (erro) {
        if (event.request.mode === "navigate") {
          const fallback = await cache.match(
            new URL("./index.html", self.location).pathname
          );
          if (fallback) return fallback;
        }
        throw erro;
      }
    })()
  );
});
