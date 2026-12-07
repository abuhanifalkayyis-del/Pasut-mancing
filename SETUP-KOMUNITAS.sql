-- ============================================================
-- Pasut Mancing: database Laporan Pemancing (Supabase, paket gratis)
-- Cara pakai: Supabase → SQL Editor → New query → tempel SEMUA isi file ini → Run.
-- Aman dijalankan ulang.
-- ============================================================

-- 1. Tabel laporan
create table if not exists public.reports (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  observed_at  timestamptz not null default now(),
  nickname     text not null check (char_length(nickname) between 2 and 30),
  spot         text check (char_length(spot) <= 60),
  lat          double precision not null check (lat between -90 and 90),
  lon          double precision not null check (lon between -180 and 180),
  current      text check (current in ('tenang', 'sedang', 'deras')),
  current_dir  text check (current_dir in ('U', 'TL', 'T', 'TG', 'S', 'BD', 'B', 'BL')),
  wave         text check (wave in ('landai', 'sedang', 'tinggi')),
  water        text check (water in ('jernih', 'agak_keruh', 'keruh')),
  fish         text check (char_length(fish) <= 60),
  fish_count   int check (fish_count between 0 and 999),
  fish_kg      numeric(6, 2) check (fish_kg between 0 and 999),
  bait         text check (char_length(bait) <= 60),
  note         text check (char_length(note) <= 300),
  photo        text check (photo ~ '^[a-z0-9/_-]+\.jpg$'),
  device       text not null check (device ~ '^[a-z0-9]{12,32}$'),
  flags        int not null default 0
);
create index if not exists reports_observed_idx on public.reports (observed_at desc);
create index if not exists reports_latlon_idx on public.reports (lat, lon);

-- 2. Aturan akses: semua orang boleh membaca dan menambah, tidak boleh mengubah atau menghapus
alter table public.reports enable row level security;

drop policy if exists "baca laporan" on public.reports;
create policy "baca laporan" on public.reports
  for select to anon, authenticated
  using (flags < 3 and observed_at > now() - interval '30 days');

drop policy if exists "tambah laporan" on public.reports;
create policy "tambah laporan" on public.reports
  for insert to anon, authenticated
  with check (
    flags = 0
    and observed_at <= now() + interval '10 minutes'
    and observed_at >= now() - interval '2 days'
    and (current is not null or wave is not null or water is not null or fish is not null or photo is not null)
  );

-- 3. Batas spam: maksimal 5 laporan per perangkat per 10 menit
create or replace function public.reports_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.reports
      where device = new.device and created_at > now() - interval '10 minutes') >= 5 then
    raise exception 'Terlalu banyak laporan. Coba lagi beberapa menit lagi.';
  end if;
  new.flags := 0;
  new.created_at := now();
  return new;
end $$;

drop trigger if exists reports_guard on public.reports;
create trigger reports_guard before insert on public.reports
  for each row execute function public.reports_guard();

-- 4. Tombol "Laporkan tidak pantas": laporan dengan 3 tanda atau lebih otomatis disembunyikan
create or replace function public.flag_report(rid uuid) returns void
language sql security definer set search_path = public as $$
  update public.reports set flags = flags + 1 where id = rid;
$$;
revoke all on function public.flag_report(uuid) from public;
grant execute on function public.flag_report(uuid) to anon, authenticated;

-- 5. Penyimpanan foto: bucket publik "catch", hanya JPEG, maks. 1 MB per foto
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('catch', 'catch', true, 1048576, array['image/jpeg'])
on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/jpeg'];

drop policy if exists "upload foto tangkapan" on storage.objects;
create policy "upload foto tangkapan" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'catch' and name ~ '^[0-9]{4}/[0-9]{2}/[a-z0-9]{12,32}-[a-z0-9]+\.jpg$');
