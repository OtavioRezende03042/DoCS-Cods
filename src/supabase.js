"use strict";

const { createClient } = require("@supabase/supabase-js");

function criarClienteSupabase() {
  const url = process.env.SUPABASE_URL
    ? process.env.SUPABASE_URL.replace(/\/rest\/v1\/?$/, "").replace(/\/$/, "")
    : "";
  const chave = process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY;

  if (!url || !chave) return null;
  return createClient(url, chave, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

function criarClienteAdministrativo() {
  const url = process.env.SUPABASE_URL;
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !chave) return null;
  return createClient(url, chave, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

module.exports = { criarClienteSupabase, criarClienteAdministrativo };
