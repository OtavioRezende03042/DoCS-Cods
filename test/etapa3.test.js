"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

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
  assert.match(sw, /\/rest\/v1\//);
  assert.match(sw, /\/auth\/v1\//);
  assert.match(sw, /\/functions\/v1\//);
  assert.match(sw, /\/storage\/v1\//);
  assert.match(sw, /url\.origin !== self\.location\.origin/);
  assert.match(sw, /startsWith\("vencimentos-"\)/);
  assert.match(sw, /vencimentos-v13/);
  assert.match(sw, /cache: "reload"/);
  assert.match(sw, /cache: "no-cache"/);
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
  }
});
