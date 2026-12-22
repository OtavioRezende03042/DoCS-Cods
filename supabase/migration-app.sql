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

create unique index if not exists vehicles_placa_unique
  on public.vehicles (upper(trim(placa)));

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

create index if not exists documents_active_vencimento_idx
  on public.documents (vencimento)
  where status = 'ativo';

create index if not exists documents_active_vehicle_vencimento_idx
  on public.documents (vehicle_id, vencimento)
  where status = 'ativo';

create table if not exists public.document_attachments (
  id bigint generated always as identity primary key,
  document_id bigint not null references public.documents(id) on delete cascade,
  storage_path text not null,
  nome_original text not null,
  tipo_mime text not null,
  tamanho bigint not null,
  criado_em timestamptz not null default now()
);

create index if not exists document_attachments_document_created_idx
  on public.document_attachments (document_id, criado_em desc);

create table if not exists public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  dispositivo text not null default '',
  criada_em timestamptz not null default now(),
  ativa boolean not null default true
);

alter table public.push_subscriptions
  add column if not exists user_id uuid references auth.users(id) on delete cascade;

create table if not exists public.notification_log (
  id bigint generated always as identity primary key,
  document_id bigint not null references public.documents(id),
  vencimento date not null,
  marco_dias integer not null,
  enviado_em date not null
);

alter table public.notification_log
  drop constraint if exists notification_log_document_id_fkey;
alter table public.notification_log
  add constraint notification_log_document_id_fkey
  foreign key (document_id) references public.documents(id) on delete cascade;

create unique index if not exists notification_log_unique
  on public.notification_log(document_id, vencimento, marco_dias, enviado_em);

create table if not exists public.settings (
  chave text primary key,
  valor text not null
);

insert into public.settings (chave, valor) values
  ('marcos_padrao', '[30,7,0]'),
  ('horario_envio', '08:00'),
  ('vapid_public_key', '')
on conflict (chave) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'documentos',
  'documentos',
  false,
  10485760,
  array['application/pdf', 'image/jpeg', 'image/png']
)
on conflict (id) do update
set public = false,
    file_size_limit = 10485760,
    allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png'];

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

revoke all on function public.usuario_ativo() from public;
revoke all on function public.usuario_admin() from public;
grant execute on function public.usuario_ativo() to authenticated, service_role;
grant execute on function public.usuario_admin() to authenticated, service_role;

drop policy if exists "usuarios autenticados podem ler perfis" on public.user_profiles;
drop policy if exists "usuarios ativos podem ler perfis" on public.user_profiles;
create policy "usuarios ativos podem ler perfis"
on public.user_profiles for select
to authenticated using (usuario_ativo() and id = auth.uid());

drop policy if exists "usuarios autenticados gerenciam dados" on public.vehicles;
drop policy if exists "usuarios ativos gerenciam dados" on public.vehicles;
create policy "usuarios ativos gerenciam dados"
on public.vehicles for all
to authenticated using (usuario_ativo()) with check (usuario_ativo());

drop policy if exists "usuarios autenticados gerenciam documentos" on public.documents;
drop policy if exists "usuarios ativos gerenciam documentos" on public.documents;
create policy "usuarios ativos gerenciam documentos"
on public.documents for all
to authenticated using (usuario_ativo()) with check (usuario_ativo());

drop policy if exists "usuarios autenticados gerenciam anexos" on public.document_attachments;
drop policy if exists "usuarios ativos gerenciam anexos" on public.document_attachments;
create policy "usuarios ativos gerenciam anexos"
on public.document_attachments for all
to authenticated using (usuario_ativo()) with check (usuario_ativo());

drop policy if exists "usuarios autenticados gerenciam assinaturas" on public.push_subscriptions;
drop policy if exists "usuarios gerenciam suas assinaturas" on public.push_subscriptions;
drop policy if exists "usuarios ativos gerenciam assinaturas" on public.push_subscriptions;
create policy "usuarios gerenciam suas assinaturas"
on public.push_subscriptions for all
to authenticated
using (usuario_ativo() and auth.uid() = user_id)
with check (usuario_ativo() and auth.uid() = user_id);

drop policy if exists "usuarios autenticados gerenciam notificacoes" on public.notification_log;
drop policy if exists "usuarios ativos gerenciam notificacoes" on public.notification_log;

drop policy if exists "usuarios autenticados gerenciam configuracoes" on public.settings;
drop policy if exists "usuarios ativos leem configuracoes" on public.settings;
drop policy if exists "administradores alteram configuracoes" on public.settings;
create policy "usuarios ativos leem configuracoes"
on public.settings for select
to authenticated using (usuario_ativo());
create policy "administradores alteram configuracoes"
on public.settings for all
to authenticated using (usuario_admin()) with check (usuario_admin());

drop policy if exists "usuarios autenticados baixam documentos" on storage.objects;
drop policy if exists "usuarios ativos baixam documentos" on storage.objects;
create policy "usuarios ativos baixam documentos"
on storage.objects for select
to authenticated using (bucket_id = 'documentos' and usuario_ativo());

drop policy if exists "usuarios autenticados enviam documentos" on storage.objects;
drop policy if exists "usuarios ativos enviam documentos" on storage.objects;
create policy "usuarios ativos enviam documentos"
on storage.objects for insert
to authenticated with check (bucket_id = 'documentos' and usuario_ativo());

drop policy if exists "usuarios autenticados removem documentos" on storage.objects;
drop policy if exists "usuarios ativos removem documentos" on storage.objects;
create policy "usuarios ativos removem documentos"
on storage.objects for delete
to authenticated using (bucket_id = 'documentos' and usuario_ativo());

grant usage on schema public to anon, authenticated, service_role;
revoke all on public.user_profiles, public.vehicles, public.documents,
  public.document_attachments, public.push_subscriptions,
  public.notification_log, public.settings from anon, authenticated;
revoke all on all sequences in schema public from anon;
revoke all on all sequences in schema public from authenticated;

grant select on public.user_profiles to authenticated;
grant select, insert, update, delete on public.vehicles, public.documents,
  public.document_attachments, public.push_subscriptions, public.settings
  to authenticated;
grant all on public.user_profiles, public.vehicles, public.documents,
  public.document_attachments, public.push_subscriptions,
  public.notification_log, public.settings to service_role;

grant usage, select on public.vehicles_id_seq, public.documents_id_seq,
  public.document_attachments_id_seq, public.push_subscriptions_id_seq
  to authenticated;
grant all on all sequences in schema public to service_role;