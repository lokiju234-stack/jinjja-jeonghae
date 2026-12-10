-- 011 — 일정마다 "다른 사람들 지도에 이 장소 보여 주기" (올린 사람이 정함)
--   기존 일정은 지금처럼 보이도록 true 로 채우고, 새 일정은 앱에서 기본 꺼짐(false)으로 올림
-- SQL Editor 에서 실행하세요. 여러 번 실행해도 안전합니다.

alter table public.plan_items add column if not exists show_map boolean not null default true;
