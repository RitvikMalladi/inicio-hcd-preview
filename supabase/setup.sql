-- Inicio HCD Articles: Supabase setup
-- Run this once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- It is safe to run again; it only creates what is missing and replaces functions.
--
-- What it creates
--   inicio_article_admins        who may write articles (only Sir's account)
--   inicio_article_drafts        private drafts, only the admin can see them
--   inicio_published_articles    public copy that anyone can read
--   inicio_is_article_admin()    "is the signed-in user the admin?"
--   inicio_publish_article()     copies a draft to the public table
--   inicio_unpublish_article()   removes an article from the public table


-- 1. Admins -----------------------------------------------------------------
create table if not exists public.inicio_article_admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.inicio_article_admins enable row level security;
-- No policies: nobody can read or change this table through the website.

create or replace function public.inicio_is_article_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.inicio_article_admins where user_id = auth.uid());
$$;

-- 2. Drafts -----------------------------------------------------------------
create table if not exists public.inicio_article_drafts (
  id                 uuid primary key default gen_random_uuid(),
  title              text not null check (char_length(title) between 3 and 180),
  slug               text not null unique
                       check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
                              and char_length(slug) between 3 and 100
                              and slug not in ('preview-template', 'admin', 'index', 'new')),
  excerpt            text not null default '' check (char_length(excerpt) <= 500),
  body               jsonb not null default '[]'::jsonb
                       check (jsonb_typeof(body) = 'array' and octet_length(body::text) <= 150000),
  author_name        text not null check (char_length(author_name) between 2 and 120),
  revision           integer not null default 1,
  first_published_at timestamptz,
  created_by         uuid default auth.uid() references auth.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- Every save bumps the revision (the editor uses it to catch edits from two windows)
-- and the URL is fixed once an article has been published.
create or replace function public.inicio_article_drafts_before_update()
returns trigger
language plpgsql
as $$
begin
  if old.first_published_at is not null and new.slug <> old.slug then
    raise exception 'The article URL cannot change after publication.' using errcode = '23514';
  end if;
  new.revision   := old.revision + 1;
  new.updated_at := now();
  new.created_at := old.created_at;
  new.created_by := old.created_by;
  return new;
end;
$$;

drop trigger if exists inicio_article_drafts_before_update on public.inicio_article_drafts;
create trigger inicio_article_drafts_before_update
  before update on public.inicio_article_drafts
  for each row execute function public.inicio_article_drafts_before_update();

alter table public.inicio_article_drafts enable row level security;

drop policy if exists "Admin manages drafts" on public.inicio_article_drafts;
create policy "Admin manages drafts" on public.inicio_article_drafts
  for all to authenticated
  using (public.inicio_is_article_admin())
  with check (public.inicio_is_article_admin());

-- 3. Published articles (public) ---------------------------------------------
create table if not exists public.inicio_published_articles (
  id           uuid primary key references public.inicio_article_drafts (id) on delete cascade,
  slug         text not null unique,
  title        text not null,
  excerpt      text not null default '',
  body         jsonb not null default '[]'::jsonb,
  author_name  text not null,
  published_at timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

alter table public.inicio_published_articles enable row level security;

drop policy if exists "Anyone reads published articles" on public.inicio_published_articles;
create policy "Anyone reads published articles" on public.inicio_published_articles
  for select to anon, authenticated
  using (true);
-- No insert/update/delete policies: changes only happen through the functions below.

-- 4. Publish / unpublish ------------------------------------------------------
create or replace function public.inicio_publish_article(article_id uuid, expected_revision integer)
returns public.inicio_published_articles
language plpgsql
security definer
set search_path = public
as $$
declare
  d   public.inicio_article_drafts;
  res public.inicio_published_articles;
begin
  if not public.inicio_is_article_admin() then
    raise exception 'Not authorised.' using errcode = '42501';
  end if;

  select * into d from public.inicio_article_drafts where id = article_id for update;
  if not found then
    raise exception 'Draft not found.' using errcode = 'P0002';
  end if;
  if d.revision <> expected_revision then
    raise exception 'This draft changed in another window.' using errcode = '40001';
  end if;
  if char_length(trim(d.title)) < 8
     or char_length(trim(d.excerpt)) < 20
     or jsonb_array_length(d.body) = 0 then
    raise exception 'Add a title, summary and content before publishing.' using errcode = '23514';
  end if;

  insert into public.inicio_published_articles as p
    (id, slug, title, excerpt, body, author_name, published_at, updated_at)
  values
    (d.id, d.slug, d.title, d.excerpt, d.body, d.author_name, now(), now())
  on conflict (id) do update
    set slug        = excluded.slug,
        title       = excluded.title,
        excerpt     = excluded.excerpt,
        body        = excluded.body,
        author_name = excluded.author_name,
        updated_at  = now()
  returning * into res;

  -- Lock the URL from now on. (This bumps the revision; the editor reloads the draft after publishing.)
  if d.first_published_at is null then
    update public.inicio_article_drafts set first_published_at = res.published_at where id = d.id;
  end if;

  return res;
end;
$$;

create or replace function public.inicio_unpublish_article(article_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.inicio_is_article_admin() then
    raise exception 'Not authorised.' using errcode = '42501';
  end if;
  delete from public.inicio_published_articles where id = article_id;
end;
$$;

-- 5. Permissions ---------------------------------------------------------------
revoke all on public.inicio_article_admins from anon, authenticated;
revoke all on public.inicio_article_drafts from anon;
grant select, insert, update, delete on public.inicio_article_drafts to authenticated;
revoke all on public.inicio_published_articles from anon, authenticated;
grant select on public.inicio_published_articles to anon, authenticated;

revoke execute on function public.inicio_is_article_admin() from public, anon;
revoke execute on function public.inicio_publish_article(uuid, integer) from public, anon;
revoke execute on function public.inicio_unpublish_article(uuid) from public, anon;
grant execute on function public.inicio_is_article_admin() to authenticated;
grant execute on function public.inicio_publish_article(uuid, integer) to authenticated;
grant execute on function public.inicio_unpublish_article(uuid) to authenticated;

-- 6. Make Sir the admin -----------------------------------------------------------
-- First create his user: Authentication -> Users -> Add user -> Create new user
-- (tick "Auto Confirm User"). Then replace the email below and run just this line:
--
-- insert into public.inicio_article_admins (user_id)
--   select id from auth.users where email = 'SIR_EMAIL_HERE'
--   on conflict do nothing;
