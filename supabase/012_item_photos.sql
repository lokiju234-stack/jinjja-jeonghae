-- 012 — 일정마다 사진 (최대 4장). 사진은 기존 trip-photos 저장소의 "<event_id>/파일명" 경로만 허용
-- SQL Editor 에서 실행하세요. 여러 번 실행해도 안전합니다.

alter table public.plan_items add column if not exists photos text[] not null default '{}';

do $$ begin
  alter table public.plan_items add constraint plan_items_photos_max check (cardinality(photos) <= 4);
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.plan_items add constraint plan_items_photos_path_chk check (public.diary_photos_ok(event_id, photos));
exception when duplicate_object then null; end $$;
