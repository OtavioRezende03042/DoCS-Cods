create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
declare
  job record;
begin
  for job in
    select jobid
    from cron.job
    where jobname in ('vencimentos-8h', 'vencimentos-12h', 'vencimentos-17h')
  loop
    perform cron.unschedule(job.jobid);
  end loop;
end;
$$;

select cron.schedule(
  'vencimentos-8h',
  '0 11 * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
      || '/functions/v1/send-notifications',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'secret_key')
    ),
    body := '{"test":false}'::jsonb
  );
  $$
);

select cron.schedule(
  'vencimentos-12h',
  '0 15 * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
      || '/functions/v1/send-notifications',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'secret_key')
    ),
    body := '{"test":false}'::jsonb
  );
  $$
);

select cron.schedule(
  'vencimentos-17h',
  '0 20 * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
      || '/functions/v1/send-notifications',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'secret_key')
    ),
    body := '{"test":false}'::jsonb
  );
  $$
);
