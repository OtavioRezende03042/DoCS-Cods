import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import { sendNotification, setVapidDetails } from "npm:web-push@4.0.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

function response(payload: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}

function daysBetween(today: string, due: string) {
  const [y1, m1, d1] = today.split("-").map(Number);
  const [y2, m2, d2] = due.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

function todaySaoPaulo() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return response({ message: "Método não permitido." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const vapidPublic = Deno.env.get("VAPID_PUBLIC_KEY");
  const vapidPrivate = Deno.env.get("VAPID_PRIVATE_KEY");
  if (!supabaseUrl || !serviceKey || !anonKey) {
    throw new Error("Configuração do Supabase incompleta.");
  }
  if (!vapidPublic || !vapidPrivate) {
    return response({ message: "Chaves VAPID não configuradas." }, 503);
  }

  let body: { test?: boolean };
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return response({ message: "Corpo da solicitação inválido." }, 400);
    }
    body = parsed as { test?: boolean };
  } catch {
    return response({ message: "Corpo da solicitação inválido." }, 400);
  }

  const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return response({ message: "Autenticação necessária." }, 401);

  const testOnly = body.test === true;
  const serviceRequest = token === serviceKey;
  const userClient = createClient(supabaseUrl, anonKey);
  let userId: string | null = null;

  if (testOnly || !serviceRequest) {
    const authResult = await userClient.auth.getUser(token);
    if (authResult.error || !authResult.data.user) {
      return response({ message: "Sessão inválida." }, 401);
    }

    userId = authResult.data.user.id;
    const adminClient = createClient(supabaseUrl, serviceKey);
    const { data: profile, error: profileError } = await adminClient
      .from("user_profiles")
      .select("ativo, role")
      .eq("id", userId)
      .maybeSingle();
    if (profileError) throw profileError;
    if (!profile || profile.ativo !== true) {
      return response({ message: "Usuário desativado ou sem perfil autorizado." }, 403);
    }
    if (!testOnly && profile.role !== "admin") {
      return response({ message: "Apenas administradores podem executar os avisos." }, 403);
    }
  }

  setVapidDetails(
    Deno.env.get("VAPID_SUBJECT") || "mailto:admin@example.com",
    vapidPublic,
    vapidPrivate
  );
  const supabase = createClient(supabaseUrl, serviceKey);
  const today = todaySaoPaulo();

  if (testOnly) {
    const { data: subscriptions, error } = await supabase
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("user_id", userId)
      .eq("ativa", true);
    if (error) throw error;

    let delivered = 0;
    let failed = 0;
    for (const subscription of subscriptions || []) {
      try {
        await sendNotification({
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth }
        }, JSON.stringify({
          title: "Vencimentos de veículos",
          body: "Notificação de teste enviada pelo Supabase.",
          url: "./index.html"
        }));
        delivered += 1;
      } catch (error) {
        const statusCode = (error as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          const removal = await supabase
            .from("push_subscriptions")
            .delete()
            .eq("id", subscription.id);
          if (removal.error) throw removal.error;
        } else {
          failed += 1;
          console.error("Falha ao enviar notificação de teste:", error);
        }
      }
    }
    return response({
      message: delivered > 0
        ? `Notificação enviada para ${delivered} aparelho(s).`
        : "Nenhum aparelho recebeu a notificação.",
      delivered,
      failed
    });
  }

  const { data: settings, error: settingsError } = await supabase
    .from("settings")
    .select("chave, valor")
    .in("chave", ["marcos_padrao"]);
  if (settingsError) throw settingsError;
  const settingsMap = Object.fromEntries((settings || []).map((item) => [item.chave, item.valor]));
  const marcos = settingsMap.marcos_padrao ? JSON.parse(settingsMap.marcos_padrao) : [30, 7, 0];

  const { data: documents, error: documentsError } = await supabase
    .from("documents")
    .select("id, vehicle_id, tipo, titulo, vencimento, antecedencias, status, adiado_ate")
    .eq("status", "ativo");
  if (documentsError) throw documentsError;

  const alerts: Array<{ documentId: number; text: string }> = [];
  const logs: Array<{ document_id: number; vencimento: string; marco_dias: number; enviado_em: string }> = [];

  for (const document of documents || []) {
    if (document.adiado_ate && today < document.adiado_ate) continue;
    const remaining = daysBetween(today, document.vencimento);
    if (remaining >= 0) {
      const milestones: unknown[] = Array.isArray(document.antecedencias) && document.antecedencias.length
        ? document.antecedencias
        : marcos;
      const reached = milestones
        .map(Number)
        .filter((milestone: number) => milestone >= remaining);
      for (const milestone of reached) {
        const existing = await supabase
          .from("notification_log")
          .select("id")
          .eq("document_id", document.id)
          .eq("vencimento", document.vencimento)
          .eq("marco_dias", milestone)
          .maybeSingle();
        if (existing.error) throw existing.error;
        if (!existing.data) {
          logs.push({
            document_id: document.id,
            vencimento: document.vencimento,
            marco_dias: milestone,
            enviado_em: today
          });
        }
      }
      if (logs.some((log) => log.document_id === document.id)) {
        alerts.push({
          documentId: document.id,
          text: remaining === 0
            ? `${document.tipo}: vence hoje`
            : `${document.tipo}: vence em ${remaining} dias`
        });
      }
    } else {
      const existingToday = await supabase
        .from("notification_log")
        .select("id")
        .eq("document_id", document.id)
        .eq("vencimento", document.vencimento)
        .eq("marco_dias", -1)
        .eq("enviado_em", today)
        .maybeSingle();
      if (existingToday.error) throw existingToday.error;
      if (!existingToday.data) {
        logs.push({
          document_id: document.id,
          vencimento: document.vencimento,
          marco_dias: -1,
          enviado_em: today
        });
        alerts.push({
          documentId: document.id,
          text: `${document.tipo}: vencido há ${Math.abs(remaining)} dias`
        });
      }
    }
  }

  if (alerts.length === 0) {
    const updated = await supabase.from("settings").upsert({
      chave: "ultima_execucao",
      valor: JSON.stringify({ hoje: today, executadoEm: new Date().toISOString(), total: 0 })
    });
    if (updated.error) throw updated.error;
    return response({ message: "Nenhum aviso novo.", total: 0 });
  }

  const { data: subscriptions, error: subscriptionError } = await supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("ativa", true);
  if (subscriptionError) throw subscriptionError;

  const enviados = alerts.slice(0, 3);
  const documentosNotificados = new Set(enviados.map((alert) => alert.documentId));
  const logsEnviados = logs.filter((log) => documentosNotificados.has(log.document_id));
  let delivered = 0;
  let failed = 0;
  for (const subscription of subscriptions || []) {
    try {
      await sendNotification({
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth }
      }, JSON.stringify({
        title: "Vencimentos de veículos",
        body: enviados.map((alert) => alert.text).join("\n"),
        url: "./index.html"
      }));
      delivered += 1;
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) {
        const removal = await supabase
          .from("push_subscriptions")
          .delete()
          .eq("id", subscription.id);
        if (removal.error) throw removal.error;
      } else {
        failed += 1;
        console.error("Falha ao enviar notificação de vencimento:", error);
      }
    }
  }

  if (delivered > 0 && logsEnviados.length > 0) {
    const recorded = await supabase.from("notification_log").upsert(logsEnviados, {
      onConflict: "document_id,vencimento,marco_dias,enviado_em",
      ignoreDuplicates: true
    });
    if (recorded.error) throw recorded.error;
  }
  const updated = await supabase.from("settings").upsert({
    chave: "ultima_execucao",
    valor: JSON.stringify({
      hoje: today,
      executadoEm: new Date().toISOString(),
      total: alerts.length
    })
  });
  if (updated.error) throw updated.error;

  return response({
    message: delivered > 0
      ? `Avisos enviados para ${delivered} aparelho(s).`
      : "Nenhum aparelho recebeu os avisos.",
    total: alerts.length,
    delivered,
    failed
  });
});
