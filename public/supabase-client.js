"use strict";

window.supabaseClient = window.supabase.createClient(
  window.SUPABASE_URL,
  window.SUPABASE_PUBLISHABLE_KEY,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  }
);

async function exigirSessaoSupabase() {
  const sessao = await window.supabaseClient.auth.getSession();
  if (sessao.error || !sessao.data?.session) {
    window.location.href = "./entrar.html";
    return null;
  }

  const perfil = await window.supabaseClient
    .from("user_profiles")
    .select("nome, role, ativo")
    .eq("id", sessao.data.session.user.id)
    .maybeSingle();

  if (perfil.error || !perfil.data || perfil.data.ativo !== true) {
    await window.supabaseClient.auth.signOut();
    window.location.href = "./entrar.html";
    return null;
  }

  return {
    session: sessao.data.session,
    profile: perfil.data
  };
}
