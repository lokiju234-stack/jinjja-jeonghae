-- 011 — 일정마다 "다른 사람들 지도에 이 장소 보여 주기" (올린 사람이 정함)
--   기본은 꺼짐: 기존 일정도 모두 false 로 시작하고, 올린 사람이 켠 일정만 지도에 뜸
-- SQL Editor 에서 실행하세요. 여러 번 실행해도 안전합니다.

alter table public.plan_items add column if not exists show_map boolean not null default false;
alter table public.plan_items alter column show_map set default false;
