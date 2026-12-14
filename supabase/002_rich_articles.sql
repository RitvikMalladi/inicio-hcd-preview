-- Inicio HCD Articles, step 2: rich articles (fonts, colours, images, videos, tables) and image storage.
-- Run once in Sir's Supabase: SQL Editor -> New query -> paste -> Run. Safe to run again.

-- 1. Body can now be a rich document (object) as well as the old block list (array).
alter table public.inicio_article_drafts drop constraint if exists inicio_article_drafts_body_check;
alter table public.inicio_article_drafts add constraint inicio_article_drafts_body_check
  check (jsonb_typeof(body) in ('array', 'object') and octet_length(body::text) <= 1000000);

-- 2. Cover image for each article.
alter table public.inicio_article_drafts add column if not exists cover_image_url text;
alter table public.inicio_article_drafts add column if not exists cover_image_alt text;
alter table public.inicio_published_articles add column if not exists cover_image_url text;
alter table public.inicio_published_articles add column if not exists cover_image_alt text;

alter table public.inicio_article_drafts drop constraint if exists inicio_article_drafts_cover_check;
alter table public.inicio_article_drafts add constraint inicio_article_drafts_cover_check
  check ((cover_image_url is null or (cover_image_url ~ '^https://' and char_length(cover_image_url) <= 1000))
         and (cover_image_alt is null or char_length(cover_image_alt) <= 300));

-- 3. Publishing copies the cover too, and accepts rich documents.
create or replace function public.inicio_publish_article(article_id uuid, expected_revision integer)
returns public.inicio_published_articles
language plpgsql
security definer
set search_path = public
as $$
declare
  d   public.inicio_article_drafts;
  res public.inicio_published_articles;
  has_body boolean;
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

  has_body := case jsonb_typeof(d.body)
                when 'array'  then jsonb_array_length(d.body) > 0
                when 'object' then jsonb_typeof(d.body -> 'content') = 'array' and jsonb_array_length(d.body -> 'content') > 0
                else false end;
  if char_length(trim(d.title)) < 8 or char_length(trim(d.excerpt)) < 20 or not has_body then
    raise exception 'Add a title, summary and content before publishing.' using errcode = '23514';
  end if;

  insert into public.inicio_published_articles as p
    (id, slug, title, excerpt, body, author_name, cover_image_url, cover_image_alt, published_at, updated_at)
  values
    (d.id, d.slug, d.title, d.excerpt, d.body, d.author_name, d.cover_image_url, d.cover_image_alt, now(), now())
  on conflict (id) do update
    set slug            = excluded.slug,
        title           = excluded.title,
        excerpt         = excluded.excerpt,
        body            = excluded.body,
        author_name     = excluded.author_name,
        cover_image_url = excluded.cover_image_url,
        cover_image_alt = excluded.cover_image_alt,
        updated_at      = now()
  returning * into res;

  if d.first_published_at is null then
    update public.inicio_article_drafts set first_published_at = res.published_at where id = d.id;
  end if;

  return res;
end;
$$;

revoke execute on function public.inicio_publish_article(uuid, integer) from public, anon;
grant execute on function public.inicio_publish_article(uuid, integer) to authenticated;

-- 4. Image storage: anyone can view article images; only the admin can add, change or delete them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('article-images', 'article-images', true, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Admin uploads article images" on storage.objects;
create policy "Admin uploads article images" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'article-images' and public.inicio_is_article_admin());

drop policy if exists "Admin updates article images" on storage.objects;
create policy "Admin updates article images" on storage.objects
  for update to authenticated
  using (bucket_id = 'article-images' and public.inicio_is_article_admin())
  with check (bucket_id = 'article-images' and public.inicio_is_article_admin());

drop policy if exists "Admin deletes article images" on storage.objects;
create policy "Admin deletes article images" on storage.objects
  for delete to authenticated
  using (bucket_id = 'article-images' and public.inicio_is_article_admin());
drop policy if exists "Admin reads article images" on storage.objects;
create policy "Admin reads article images" on storage.objects
  for select to authenticated
  using (bucket_id = 'article-images' and public.inicio_is_article_admin());
-- Public buckets serve files by URL without a select policy, so readers need nothing more.
