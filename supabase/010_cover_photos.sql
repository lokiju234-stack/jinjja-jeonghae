-- 010 — 여행 첫 화면 숙소 사진: 방장이 올린 사진 경로(비공개 trip-photos 저장소)를 최대 8장까지 기억
--   사진 파일은 기존 다이어리 사진과 같은 저장소·같은 권한(멤버만 보기)을 씀. events 수정은 기존대로 방장만.
-- SQL Editor 에서 실행하세요. 여러 번 실행해도 안전합니다.

alter table public.events add column if not exists cover_photos text[] not null default '{}';
do $$ begin
  alter table public.events add constraint events_cover_photos_chk check (cardinality(cover_photos) <= 8);
exception when duplicate_object then null; end $$;
