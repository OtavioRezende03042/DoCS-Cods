create table if not exists public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null,
  role text not null default 'editor',
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

alter table public.user_profiles
  add column if not exists role text not null default 'editor',
  add column if not exists ativo boolean not null default true;

create table if not exists public.vehicles (
  id bigint generated always as identity primary key,
  apelido text not null,
  placa text not null,
  tipo text not null,
  observacao text not null default '',
  ativo boolean not null default true
);

create table if not exists public.documents (
  id bigint generated always as identity primary key,
  vehicle_id bigint not null references public.vehicles(id),
  tipo text not null,
  titulo text not null default '',
  categoria text not null default 'outro',
  vencimento date not null,
  antecedencias jsonb not null default '[30,7,0]'::jsonb,
  status text not null default 'ativo',
  adiado_ate date,
  observacao text not null default ''
);

create table if not exists public.document_attachments (
  id bigint generated always as identity primary key,
  document_id bigint not null references public.documents(id) on delete cascade,
  storage_path text not null,
  nome_original text not null,
  tipo_mime text not null,
  tamanho bigint not null,
  criado_em timestamptz not null default now()
);

create table if not exists public.push_subscriptions (
  id bigint generated always as identity primary key,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  dispositivo text not null default '',
  criada_em timestamptz not null default now(),
  ativa boolean not null default true
);

create table if not exists public.notification_log (
  id bigint generated always as identity primary key,
  document_id bigint not null references public.documents(id),
  vencimento date not null,
  marco_dias integer not null,
  enviado_em date not null
);

create table if not exists public.settings (
  chave text primary key,
  valor text not null
);

insert into public.settings (chave, valor) values
  ('marcos_padrao', '[30,7,0]'),
  ('horario_envio', '08:00')
on conflict (chave) do nothing;

insert into storage.buckets (id, name, public)
values ('documentos', 'documentos', false)
on conflict (id) do nothing;

alter table public.user_profiles enable row level security;
alter table public.vehicles enable row level security;
alter table public.documents enable row level security;
alter table public.document_attachments enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.notification_log enable row level security;
alter table public.settings enable row level security;

create or replace function public.usuario_ativo()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_profiles
    where id = auth.uid()
      and ativo = true
  );
$$;

create or replace function public.usuario_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_profiles
    where id = auth.uid()
      and ativo = true
      and role = 'admin'
  );
$$;

drop policy if exists "usuarios autenticados podem ler perfis" on public.user_profiles;
create policy "usuarios ativos podem ler perfis"
on public.user_profiles for select
to authenticated using (usuario_ativo());

drop policy if exists "usuarios autenticados gerenciam dados" on public.vehicles;
create policy "usuarios ativos gerenciam dados"
on public.vehicles for all
to authenticated using (usuario_ativo()) with check (usuario_ativo());

drop policy if exists "usuarios autenticados gerenciam documentos" on public.documents;
create policy "usuarios ativos gerenciam documentos"
on public.documents for all
to authenticated using (usuario_ativo()) with check (usuario_ativo());

drop policy if exists "usuarios autenticados gerenciam anexos" on public.document_attachments;
create policy "usuarios ativos gerenciam anexos"
on public.document_attachments for all
to authenticated using (usuario_ativo()) with check (usuario_ativo());

drop policy if exists "usuarios autenticados gerenciam assinaturas" on public.push_subscriptions;
create policy "usuarios ativos gerenciam assinaturas"
on public.push_subscriptions for all
to authenticated using (usuario_ativo()) with check (usuario_ativo());

drop policy if exists "usuarios autenticados gerenciam notificacoes" on public.notification_log;
create policy "usuarios ativos gerenciam notificacoes"
on public.notification_log for all
to authenticated using (usuario_ativo()) with check (usuario_ativo());

drop policy if exists "usuarios autenticados gerenciam configuracoes" on public.settings;
create policy "usuarios ativos leem configuracoes"
on public.settings for select
to authenticated using (usuario_ativo());
create policy "administradores alteram configuracoes"
on public.settings for all
to authenticated using (usuario_admin()) with check (usuario_admin());

drop policy if exists "usuarios autenticados baixam documentos" on storage.objects;
create policy "usuarios ativos baixam documentos"
on storage.objects for select
to authenticated using (bucket_id = 'documentos' and usuario_ativo());

drop policy if exists "usuarios autenticados enviam documentos" on storage.objects;
create policy "usuarios ativos enviam documentos"
on storage.objects for insert
to authenticated with check (bucket_id = 'documentos' and usuario_ativo());

drop policy if exists "usuarios autenticados removem documentos" on storage.objects;
create policy "usuarios ativos removem documentos"
on storage.objects for delete
to authenticated using (bucket_id = 'documentos' and usuario_ativo());

grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;