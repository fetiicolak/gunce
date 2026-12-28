-- Bildirimin cihaza ulaştığını takip eder. Service worker bildirimi alınca "aldım" der (acked_at);
-- demeyen (kapalı/çevrimdışı) cihaza dispatch süresi dolana kadar yeniden gönderir.

-- Cihazın service worker'ı "aldım" demeyi biliyor mu? Bilmeyen eski sürüme tekrar gönderilmez.
alter table public.push_subscriptions add column acks boolean not null default false;

create table public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  sub_id uuid not null references public.push_subscriptions on delete cascade,
  payload jsonb not null,
  -- Bildirimin ait olduğu öğe/harcama/etkinlik kimlikleri; hepsi tamamlandıysa tekrar gönderilmez
  refs uuid[] not null default '{}',
  timezone text not null,
  created_at timestamptz not null default now(),
  last_sent_at timestamptz not null default now(),
  expires_at timestamptz not null,
  failed boolean not null default false,
  acked_at timestamptz
);
create index notification_deliveries_pending on public.notification_deliveries (last_sent_at) where acked_at is null;

-- Yalnızca service role (dispatch) kullanır
alter table public.notification_deliveries enable row level security;
revoke all on public.notification_deliveries from anon, authenticated;
grant all on public.notification_deliveries to service_role;

select cron.schedule('gunce-cleanup', '17 3 * * *', $$
  delete from cron.job_run_details where end_time < now() - interval '2 days';
  delete from public.notification_log where sent_at < now() - interval '60 days';
  delete from public.notification_deliveries where expires_at < now() - interval '3 days';
  delete from public.items where deleted_at < now() - interval '30 days';
  delete from public.lists where deleted_at < now() - interval '30 days';
  delete from public.expenses where deleted_at < now() - interval '30 days';
  delete from public.events where deleted_at < now() - interval '30 days';
$$);
