"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("manifesto PWA possui nome, inicio, exibicao e dois icones", () => {
  const raiz = path.join(__dirname, "..");
  const manifest = JSON.parse(
    fs.readFileSync(path.join(raiz, "public", "manifest.json"), "utf8")
  );

  assert.equal(manifest.name, "Vencimentos de Veículos");
  assert.equal(manifest.start_url, "./index.html");
  assert.equal(manifest.scope, "./");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.icons.length, 2);
  assert.ok(fs.existsSync(path.join(raiz, "public", "icons", "icon-192.svg")));
  assert.ok(fs.existsSync(path.join(raiz, "public", "icons", "icon-512.svg")));
});

test("service worker possui cache, atualizacao e chamadas de rede protegidas", () => {
  const raiz = path.join(__dirname, "..");
  const sw = fs.readFileSync(path.join(raiz, "public", "sw.js"), "utf8");

  assert.match(sw, /caches\.open/);
  assert.match(sw, /skipWaiting/);
  assert.match(sw, /self\.clients\.claim/);
  assert.match(sw, /url\.pathname\.includes\("\/api\/"\)/);
  assert.match(sw, /\/rest\/v1\//);
  assert.match(sw, /\/auth\/v1\//);
  assert.match(sw, /\/functions\/v1\//);
  assert.match(sw, /\/storage\/v1\//);
  assert.match(sw, /url\.origin !== self\.location\.origin/);
  assert.match(sw, /startsWith\("vencimentos-"\)/);
  assert.match(sw, /vencimentos-v14/);
  assert.match(sw, /cache: "reload"/);
  assert.match(sw, /cache\.match\(event\.request\)/);
  assert.doesNotMatch(sw, /fetch\(event\.request,\s*\{\s*cache:\s*"no-cache"/);
});

test("service worker serve assets locais do cache sem esperar pela rede", async () => {
  const raiz = path.join(__dirname, "..");
  const listeners = {};
  const asset = { content: "cached app.js" };
  let chamadasRede = 0;
  const cache = { match: async () => asset };
  const context = {
    self: {
      addEventListener(nome, callback) {
        listeners[nome] = callback;
      },
      location: { origin: "https://app.example", href: "https://app.example/sw.js" }
    },
    caches: { open: async () => cache },
    fetch: async () => {
      chamadasRede += 1;
      return { ok: true, clone() { return this; } };
    },
    URL
  };
  vm.runInNewContext(
    fs.readFileSync(path.join(raiz, "public", "sw.js"), "utf8"),
    context
  );

  let resposta;
  listeners.fetch({
    request: {
      method: "GET",
      url: "https://app.example/DoCS-Cods/app.js",
      mode: "same-origin"
    },
    respondWith(promise) { resposta = promise; }
  });

  assert.equal(await resposta, asset);
  assert.equal(chamadasRede, 0);

  let interceptouApi = false;
  listeners.fetch({
    request: {
      method: "GET",
      url: "https://app.example/api/veiculos",
      mode: "cors"
    },
    respondWith() { interceptouApi = true; }
  });
  assert.equal(interceptouApi, false);
});

test("scripts do app não bloqueiam a renderização inicial", () => {
  const raiz = path.join(__dirname, "..");
  const paginas = ["index", "veiculos", "prazo", "entrar", "configuracoes"];

  for (const pagina of paginas) {
    const html = fs.readFileSync(
      path.join(raiz, "public", `${pagina}.html`),
      "utf8"
    );
    const scripts = html.match(/<script\b[^>]*>/g) || [];
    assert.ok(scripts.length > 0);
    assert.ok(scripts.every((script) => /\bdefer\b/.test(script)), pagina);
    assert.match(html, /http-equiv="Content-Security-Policy"/, pagina);
    const sdk = scripts.find((script) => script.includes("supabase-js"));
    assert.match(sdk, /integrity="sha384-[^"]+"/);
    assert.match(sdk, /crossorigin="anonymous"/);
  }
});
