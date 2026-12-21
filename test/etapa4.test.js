"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("tela de configuracoes e scripts push existem", () => {
  const raiz = path.join(__dirname, "..", "public");
  assert.ok(fs.existsSync(path.join(raiz, "configuracoes.html")));
  assert.ok(fs.existsSync(path.join(raiz, "push.js")));

  const sw = fs.readFileSync(path.join(raiz, "sw.js"), "utf8");
  assert.match(sw, /self\.addEventListener\("push"/);
  assert.match(sw, /notificationclick/);
});

test("push.js salva a assinatura do aparelho no Supabase", () => {
  const raiz = path.join(__dirname, "..", "public");
  const push = fs.readFileSync(path.join(raiz, "push.js"), "utf8");

  assert.match(push, /getSubscription/);
  assert.match(push, /from\("push_subscriptions"\)/);
  assert.match(push, /onConflict: "endpoint"/);
  assert.match(push, /assinatura\.toJSON/);
});
