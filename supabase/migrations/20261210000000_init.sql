-- In This Town: 쇼츠(videos), 장면(shots), 사용량(usage), 저장소(voices, renders)
-- 장면 하나가 행 하나라서 장면 삭제·수정·다시 만들기가 그대로 행 작업이 된다.

-- ---------- 쇼츠 한 편 ----------
create table public.videos (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  idea text not null default '',
  title text not null default '',
  lang text not null default 'ko' check (lang in ('ko', 'en')),
  board jsonb not null default '{}'::jsonb,            -- 전광판 {top, big}
  status text not null default 'draft' check (status in ('draft', 'published', 'hidden')),
  render_path text,                                     -- renders 버킷의 mp4 경로
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index videos_owner_idx on public.videos (owner, created_at desc);
create index videos_feed_idx on public.videos (published_at desc) where status = 'published';

-- ---------- 장면 하나 ----------
-- code·seed가 원본이다. 같은 code + seed면 언제 다시 돌려도 같은 장면.
create table public.shots (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.videos (id) on delete cascade,
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  idx int not null,
  say text not null,                                    -- 화면 자막
  spoken text,                                          -- 읽는 글 (숫자 읽기 등)
  read text,                                            -- 연출 설명 (연출 적기)
  cam_spec jsonb,                                       -- {preset, target, at}
  code text,                                            -- AI가 짠 장면 코드
  seed int,
  hist jsonb not null default '[]'::jsonb,              -- 되돌리기용 이전 버전 (최대 10)
  voice_path text,                                      -- voices 버킷의 mp3 경로
  words jsonb,                                          -- 단어별 시작·끝 [{w, s, e}]
  duration_ms int,
  edited boolean not null default false,                -- 사용자가 직접 고친 장면
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (video_id, idx) deferrable initially deferred
);
create index shots_video_idx on public.shots (video_id, idx);

-- ---------- 하루 사용량 (AI 비용 한도) ----------
create table public.usage (
  owner uuid not null references auth.users (id) on delete cascade,
  day date not null default current_date,
  cost_cents numeric(10, 3) not null default 0,
  calls int not null default 0,
  primary key (owner, day)
);

-- updated_at 자동 갱신
create function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;
create trigger videos_touch before update on public.videos for each row execute function public.touch_updated_at();
create trigger shots_touch before update on public.shots for each row execute function public.touch_updated_at();

-- 게시하면 published_at 기록
create function public.stamp_published() returns trigger
language plpgsql as $$
begin
  if new.status = 'published' and (old.status is distinct from 'published') then
    new.published_at = now();
  end if;
  return new;
end $$;
create trigger videos_publish before update on public.videos for each row execute function public.stamp_published();

-- ---------- RLS ----------
alter table public.videos enable row level security;
alter table public.shots enable row level security;
alter table public.usage enable row level security;

-- videos: 쓰기는 주인만, 읽기는 주인이거나 게시된 것
create policy "videos read own or published" on public.videos
  for select using (owner = (select auth.uid()) or status = 'published');
create policy "videos insert own" on public.videos
  for insert with check (owner = (select auth.uid()));
create policy "videos update own" on public.videos
  for update using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy "videos delete own" on public.videos
  for delete using (owner = (select auth.uid()));

-- shots: 주인만 (장면 코드는 남에게 보이지 않는다)
create policy "shots all own" on public.shots
  for all using (owner = (select auth.uid()))
  with check (
    owner = (select auth.uid())
    and exists (select 1 from public.videos v where v.id = video_id and v.owner = (select auth.uid()))
  );

-- usage: 주인은 읽기만. 쓰기는 서버(service role)만
create policy "usage read own" on public.usage
  for select using (owner = (select auth.uid()));

-- 서버가 AI 호출 비용을 더할 때 쓰는 함수 (service role 전용)
create function public.add_usage(p_owner uuid, p_cents numeric) returns numeric
language sql security definer set search_path = '' as $$
  insert into public.usage (owner, day, cost_cents, calls)
  values (p_owner, current_date, p_cents, 1)
  on conflict (owner, day) do update
    set cost_cents = public.usage.cost_cents + excluded.cost_cents,
        calls = public.usage.calls + 1
  returning cost_cents;
$$;
revoke all on function public.add_usage(uuid, numeric) from public, anon, authenticated;

-- ---------- Realtime: 무대 피드가 게시 이벤트를 구독 ----------
alter publication supabase_realtime add table public.videos;

-- ---------- Storage ----------
-- voices: 줄별 목소리 (비공개). 경로 = {owner}/{video_id}/{shot_id}.mp3
-- renders: 내보낸 mp4 (공개 읽기). 경로 = {owner}/{video_id}.mp4
insert into storage.buckets (id, name, public) values
  ('voices', 'voices', false),
  ('renders', 'renders', true)
on conflict (id) do nothing;

create policy "voices own read" on storage.objects
  for select using (bucket_id = 'voices' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "voices own write" on storage.objects
  for insert with check (bucket_id = 'voices' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "voices own update" on storage.objects
  for update using (bucket_id = 'voices' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "voices own delete" on storage.objects
  for delete using (bucket_id = 'voices' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "renders own write" on storage.objects
  for insert with check (bucket_id = 'renders' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "renders own update" on storage.objects
  for update using (bucket_id = 'renders' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "renders own delete" on storage.objects
  for delete using (bucket_id = 'renders' and (storage.foldername(name))[1] = (select auth.uid())::text);
