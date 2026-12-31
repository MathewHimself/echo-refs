create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  plugin_hash text unique,
  plugin_seen_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists tags (
  user_id uuid not null references users on delete cascade,
  name text not null check (length(name) between 1 and 40),
  muted boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, name)
);
create table if not exists refs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users on delete cascade,
  folder text not null default '',
  source text not null,
  width int not null,
  height int not null,
  sha text not null,
  print text not null,
  -- шесть шкал вайба от -2 до 2, порядок в lib/vibe.ts
  scales real[] not null default '{0,0,0,0,0,0}' check (array_length(scales, 1) = 6),
  type text,
  why text not null default '',
  -- кто разметил: большая модель, встроенная модель, запасной разбор по пикселям, человек
  method text,
  status text not null default 'queued' check (status in ('queued', 'reading', 'ready')),
  attempts int not null default 0,
  run_after timestamptz not null default now(),
  locked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, sha),
  unique (user_id, id)
);
-- откуда картинка: страница сайта или блок Are.na
alter table refs add column if not exists page_url text;
-- главные цвета и их доли: [["#e0322b", 0.4], ...]
alter table refs add column if not exists palette jsonb;
-- нарисованные примеры из первых версий больше не нужны
delete from refs where source = 'demo';
alter table refs drop constraint if exists refs_source_check;
alter table refs add constraint refs_source_check check (source in ('site', 'figma', 'web'));
create index if not exists refs_queue on refs (run_after) where status <> 'ready';
create index if not exists refs_user on refs (user_id, created_at desc);
create table if not exists ref_images (
  ref_id uuid primary key references refs on delete cascade,
  thumb bytea not null,
  image bytea not null
);
create table if not exists ref_tags (
  ref_id uuid not null,
  user_id uuid not null,
  tag text not null,
  primary key (ref_id, tag),
  foreign key (user_id, ref_id) references refs (user_id, id) on delete cascade,
  -- переименование и удаление тега расходится по картинкам само
  foreign key (user_id, tag) references tags (user_id, name) on update cascade on delete cascade
);
create index if not exists ref_tags_tag on ref_tags (user_id, tag);
create table if not exists collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users on delete cascade,
  name text not null,
  -- с чего искали и что человек отверг: по этому видно, где поиск ошибается
  query jsonb not null,
  placed_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists collection_refs (
  collection_id uuid not null references collections on delete cascade,
  ref_id uuid not null references refs on delete cascade,
  position int not null,
  primary key (collection_id, ref_id)
);
create table if not exists llm_calls (
  id bigint generated always as identity primary key,
  user_id uuid references users on delete set null,
  kind text not null,
  ok boolean not null,
  ms int not null,
  created_at timestamptz not null default now()
);
create index if not exists llm_calls_recent on llm_calls (created_at);

-- Встроенная модель: 768 чисел на картинку, по ним считаем шкалы и учимся на тегах человека.
alter table refs add column if not exists embedding bytea;
alter table refs drop constraint if exists refs_method_check;
alter table refs add constraint refs_method_check check (method in ('ai', 'local', 'pixels', 'human'));
create index if not exists refs_blind on refs (created_at) where embedding is null;
-- какому слову из исходного словаря соответствует тег: после переименования модель продолжает его узнавать
alter table tags add column if not exists base text;
-- отмечен человеком: такой тег не снимаем и считаем примером
alter table ref_tags add column if not exists manual boolean not null default false;
-- тег, который человек снял: сам он на эту картинку не вернётся
create table if not exists tag_rejects (
  ref_id uuid not null,
  user_id uuid not null,
  tag text not null,
  primary key (ref_id, tag),
  foreign key (user_id, ref_id) references refs (user_id, id) on delete cascade,
  foreign key (user_id, tag) references tags (user_id, name) on update cascade on delete cascade
);
create table if not exists service_state (key text primary key, value text not null, updated_at timestamptz not null default now());

-- Проект это подборка с тегами: по ним подсказываем, что ещё в него подойдёт. Подборки из поиска тегов не имеют.
alter table collections add column if not exists tags text[] not null default '{}';
alter table collections alter column query set default '{}';
