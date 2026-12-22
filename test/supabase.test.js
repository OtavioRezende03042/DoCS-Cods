"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("arquivo de migracao Supabase contem usuarios compartilhados e anexos", () => {
  const raiz = path.join(__dirname, "..");
  const sql = fs.readFileSync(
    path.join(raiz, "supabase", "migration-app.sql"),
    "utf8"
  );

  assert.match(sql, /create table if not exists public\.vehicles/);
  assert.match(sql, /create table if not exists public\.documents/);
  assert.match(sql, /create table if not exists public\.document_attachments/);
  assert.match(sql, /insert into storage\.buckets/);
  assert.match(sql, /usuario_ativo/);
  assert.match(sql, /usuario_admin/);
  assert.match(sql, /documents_active_vencimento_idx/);
  assert.match(sql, /documents_active_vehicle_vencimento_idx/);
  assert.match(sql, /document_attachments_document_created_idx/);
});

test("migracao restringe acesso anonimo, configura storage e torna-se reaplicavel", () => {
  const raiz = path.join(__dirname, "..");
  const sql = fs.readFileSync(
    path.join(raiz, "supabase", "migration-app.sql"),
    "utf8"
  );

  assert.match(sql, /revoke all on public\.user_profiles[\s\S]*from anon, authenticated/i);
  assert.doesNotMatch(sql, /grant all on all tables in schema public to anon/i);
  assert.match(sql, /allowed_mime_types/i);
  assert.match(sql, /drop policy if exists "administradores alteram configuracoes"/i);
  assert.match(sql, /notification_log_document_id_fkey[\s\S]*on delete cascade/i);
});

test("frontend Pages usa caminhos relativos e notificacoes exigem autorizacao", () => {
  const raiz = path.join(__dirname, "..");
  const arquivos = [
    "public/login.js",
    "public/supabase-client.js",
    "public/atualizacao.js",
    "public/sw.js"
  ];
  for (const arquivo of arquivos) {
    const conteudo = fs.readFileSync(path.join(raiz, arquivo), "utf8");
    assert.doesNotMatch(conteudo, /(?:href\s*=\s*|register\()["']\/(?:index|entrar|sw)\.html?/);
  }

  const funcao = fs.readFileSync(
    path.join(raiz, "supabase", "functions", "send-notifications", "index.ts"),
    "utf8"
  );
  assert.match(funcao, /profile\.role !== "admin"/);
  assert.match(funcao, /token === serviceKey/);
});

test("scripts do navegador isolam o identificador supabase do SDK global", () => {
  const raiz = path.join(__dirname, "..", "public");
  for (const arquivo of ["app.js", "login.js", "veiculos.js", "prazo.js", "push.js"]) {
    const conteudo = fs.readFileSync(path.join(raiz, arquivo), "utf8");
    assert.match(conteudo, /^"use strict";\s*\(\(\) => \{/);
    assert.match(conteudo, /\}\)\(\);\s*$/);
  }
});

test("cadastro de veículo reseta o formulário após a resposta assíncrona", async () => {
  const raiz = path.join(__dirname, "..");
  const listeners = {};
  const erro = { textContent: "" };
  const lista = { replaceChildren() {} };
  const form = {
    resetCount: 0,
    addEventListener(nome, callback) {
      listeners[`form-${nome}`] = callback;
    },
    reset() {
      this.resetCount += 1;
    }
  };
  let inserted;
  const vehiclesQuery = {
    select() { return this; },
    eq() { return this; },
    order() { return Promise.resolve({ data: [], error: null }); },
    insert(registro) {
      inserted = registro;
      return Promise.resolve({ error: null });
    }
  };
  const supabaseClient = {
    from(tabela) {
      assert.equal(tabela, "vehicles");
      return vehiclesQuery;
    },
    auth: { signOut: async () => ({ error: null }) }
  };
  const document = {
    querySelector(seletor) {
      return {
        "#form-veiculo": form,
        "#erro-veiculo": erro,
        "#lista-veiculos": lista,
        "#sair": { addEventListener: (nome, callback) => {
          listeners[`sair-${nome}`] = callback;
        } }
      }[seletor];
    }
  };
  class MockFormData {
    constructor(origem) {
      assert.equal(origem, form);
    }
    [Symbol.iterator]() {
      return [
        ["apelido", "Caminhão Munk"],
        ["placa", "UVX-9H59"],
        ["tipo", "caminhao"],
        ["observacao", ""]
      ][Symbol.iterator]();
    }
  }

  vm.runInNewContext(
    fs.readFileSync(path.join(raiz, "public", "veiculos.js"), "utf8"),
    {
      window: { supabaseClient, location: { href: "" } },
      document,
      FormData: MockFormData,
      exigirSessaoSupabase: async () => ({ user: { id: "test" } })
    }
  );
  await new Promise((resolve) => setImmediate(resolve));

  let dispatchando = true;
  const evento = {
    preventDefault() {},
    get currentTarget() {
      return dispatchando ? form : null;
    }
  };
  const envio = listeners["form-submit"](evento);
  dispatchando = false;
  await envio;

  assert.equal(inserted.placa, "UVX-9H59");
  assert.equal(form.resetCount, 1);
  assert.equal(erro.textContent, "");
});

test("status push sai da verificacao quando o aparelho suporta notificacoes", async () => {
  const raiz = path.join(__dirname, "..");
  const elementos = new Map();
  for (const seletor of [
    "#ativar-push", "#teste-push", "#status-push", "#erro-push",
    "#config-admin", "#marcos-padrao", "#form-marcos",
    "#resultado-avisos", "#rodar-avisos", "#sair"
  ]) {
    elementos.set(seletor, {
      textContent: seletor === "#status-push" ? "Verificando suporte..." : "",
      value: "",
      addEventListener() {},
      hidden: false,
      disabled: false
    });
  }
  const registro = { pushManager: { getSubscription: async () => null } };
  const supabaseClient = {
    auth: { getUser: async () => ({ data: { user: { id: "test" } }, error: null }) },
    from(tabela) {
      const resultado = tabela === "user_profiles"
        ? { data: { role: "admin" }, error: null }
        : { data: [], error: null };
      return {
        select() { return this; },
        eq() { return this; },
        in() { return Promise.resolve(resultado); },
        single() { return Promise.resolve(resultado); }
      };
    },
    functions: { invoke: async () => ({ data: null, error: null }) }
  };
  const window = {
    supabaseClient,
    PushManager: {},
    Notification: { permission: "granted" },
    location: { href: "" }
  };
  const navigator = {
    userAgent: "test browser",
    serviceWorker: {
      ready: Promise.resolve(registro),
      register: async () => registro
    }
  };
  const document = { querySelector: (seletor) => elementos.get(seletor) };
  let verificacoesAcesso = 0;

  vm.runInNewContext(
    fs.readFileSync(path.join(raiz, "public", "push.js"), "utf8"),
    {
      window,
      navigator,
      Notification: window.Notification,
      document,
      exigirSessaoSupabase: async () => {
        verificacoesAcesso += 1;
        return {
          session: { user: { id: "test" } },
          profile: { role: "admin" }
        };
      }
    }
  );
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(
    elementos.get("#status-push").textContent,
    "Avisos disponíveis neste aparelho."
  );
  assert.equal(elementos.get("#ativar-push").disabled, false);
  assert.equal(elementos.get("#teste-push").disabled, true);
  assert.equal(elementos.get("#config-admin").hidden, false);
  assert.equal(verificacoesAcesso, 1);
});

test("aba de prazos carrega veiculo e salva um novo vencimento", async () => {
  const raiz = path.join(__dirname, "..");
  const listeners = {};
  const inserted = [];
  const elements = new Map();
  for (const seletor of [
    "#vehicle_id", "#form-prazo", "#form-anexo", "#renovar-prazo",
    "#excluir-prazo", "#sair", "#erro-prazo", "#erro-anexo"
  ]) {
    elements.set(seletor, {
      value: seletor === "#vehicle_id" ? "" : undefined,
      textContent: "",
      disabled: false,
      replaceChildren() { this.options = []; },
      append(opcao) {
        this.options.push(opcao);
        if (!this.value) this.value = opcao.value;
      },
      addEventListener(nome, callback) {
        listeners[`${seletor}-${nome}`] = callback;
      }
    });
  }
  const veiculosQuery = {
    select() { return this; },
    eq() { return this; },
    order() {
      return Promise.resolve({
        data: [{ id: 9, apelido: "Munk", placa: "UVX-9H59" }],
        error: null
      });
    }
  };
  const supabaseClient = {
    from(tabela) {
      if (tabela === "vehicles") return veiculosQuery;
      return {
        insert(registro) {
          inserted.push(registro);
          return Promise.resolve({ error: null });
        }
      };
    },
    auth: { signOut: async () => ({ error: null }) }
  };
  const document = {
    querySelector: (seletor) => elements.get(seletor),
    querySelectorAll: () => [],
    createElement: () => ({})
  };
  class MockFormData {
    get(nome) {
      return {
        vehicle_id: "9",
        tipo: "licenciamento",
        titulo: "Licenciamento",
        categoria: "licenciamento",
        vencimento: "2027-01-31",
        observacao: "Renovar antes"
      }[nome];
    }
    getAll(nome) {
      return nome === "marco" ? ["30", "7", "0"] : [];
    }
  }
  const window = {
    location: { search: "", href: "" },
    supabaseClient
  };

  vm.runInNewContext(
    fs.readFileSync(path.join(raiz, "public", "prazo.js"), "utf8"),
    {
      window,
      document,
      FormData: MockFormData,
      URLSearchParams,
      exigirSessaoSupabase: async () => ({ user: { id: "test" } })
    }
  );
  await new Promise((resolve) => setImmediate(resolve));

  await listeners["#form-prazo-submit"]({
    preventDefault() {},
    currentTarget: elements.get("#form-prazo")
  });

  assert.equal(inserted.length, 1);
  assert.equal(inserted[0].vehicle_id, 9);
  assert.deepEqual(Array.from(inserted[0].antecedencias), [30, 7, 0]);
  assert.equal(window.location.href, "./index.html");
  assert.equal(elements.get("#erro-prazo").textContent, "");
});

test("lista de veículos carrega os próximos prazos com uma única consulta", async () => {
  const raiz = path.join(__dirname, "..");
  const lista = {
    children: [],
    textContent: "",
    replaceChildren() { this.children = []; },
    append(element) { this.children.push(element); }
  };
  const erro = { textContent: "" };
  const veiculos = [
    { id: 9, apelido: "Munk", placa: "UVX-9H59" },
    { id: 10, apelido: "Carro", placa: "ABC-1234" }
  ];
  const documentos = [
    { vehicle_id: 9, vencimento: "2027-01-31" },
    { vehicle_id: 10, vencimento: "2027-02-28" },
    { vehicle_id: 9, vencimento: "2027-03-31" }
  ];
  const elements = {
    "#lista-veiculos": lista,
    "#erro-veiculo": erro,
    "#form-veiculo": { addEventListener() {} },
    "#sair": { addEventListener() {} }
  };
  let documentosConsultados = 0;
  let idsConsultados;
  const supabaseClient = {
    from(tabela) {
      if (tabela === "vehicles") {
        return {
          select() { return this; },
          eq() { return this; },
          order() { return Promise.resolve({ data: veiculos, error: null }); }
        };
      }

      assert.equal(tabela, "documents");
      documentosConsultados += 1;
      return {
        select() { return this; },
        in(_coluna, ids) { idsConsultados = ids; return this; },
        eq() { return this; },
        order() { return Promise.resolve({ data: documentos, error: null }); }
      };
    },
    auth: { signOut: async () => ({ error: null }) }
  };
  const document = {
    querySelector: (seletor) => elements[seletor],
    createElement() {
      return {
        children: [],
        append(...children) { this.children.push(...children); },
        addEventListener() {}
      };
    }
  };

  vm.runInNewContext(
    fs.readFileSync(path.join(raiz, "public", "veiculos.js"), "utf8"),
    {
      window: { supabaseClient, confirm: () => true, location: { href: "" } },
      document,
      exigirSessaoSupabase: async () => ({ user: { id: "test" } })
    }
  );
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(documentosConsultados, 1);
  assert.deepEqual(idsConsultados, [9, 10]);
  assert.equal(lista.children.length, 2);
  assert.equal(lista.children[0].children[1].children[1].textContent, "Próximo prazo: 2027-01-31");
  assert.equal(lista.children[1].children[1].children[1].textContent, "Próximo prazo: 2027-02-28");
  assert.equal(erro.textContent, "");
});

test("helper de sessão retorna perfil ativo e encerra sessão inativa", async () => {
  const raiz = path.join(__dirname, "..");
  let perfil = { nome: "Admin", role: "admin", ativo: true };
  let sessoesEncerradas = 0;
  const session = { user: { id: "user-1" } };
  const supabaseClient = {
    auth: {
      getSession: async () => ({ data: { session }, error: null }),
      signOut: async () => {
        sessoesEncerradas += 1;
        return { error: null };
      }
    },
    from(tabela) {
      assert.equal(tabela, "user_profiles");
      return {
        select() { return this; },
        eq() { return this; },
        maybeSingle: async () => ({ data: perfil, error: null })
      };
    }
  };
  const context = {
    window: {
      supabase: { createClient: () => supabaseClient },
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_PUBLISHABLE_KEY: "public-test-key",
      location: { href: "" }
    }
  };
  vm.runInNewContext(
    fs.readFileSync(path.join(raiz, "public", "supabase-client.js"), "utf8"),
    context
  );

  const acesso = await context.exigirSessaoSupabase();
  assert.equal(acesso.session.user.id, "user-1");
  assert.equal(acesso.profile.role, "admin");
  assert.equal(sessoesEncerradas, 0);

  perfil = { ...perfil, ativo: false };
  assert.equal(await context.exigirSessaoSupabase(), null);
  assert.equal(sessoesEncerradas, 1);
  assert.equal(context.window.location.href, "./entrar.html");
});
