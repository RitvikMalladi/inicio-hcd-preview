# Connect Sir's Supabase to the Articles

Everything lives in **Sir's own Supabase account**. Nothing goes in the Cohesyn account.
Do these steps while signed in to supabase.com with Sir's email.

## 1. Create the tables (one time)

1. Open Sir's project → **SQL Editor** → **New query**.
2. Paste all of [`setup.sql`](setup.sql) and press **Run**. It should say "Success. No rows returned".

This creates the drafts table (private), the published articles table (public, read-only),
and the publish/unpublish functions. Running it again is safe.

## 2. Turn off public sign-ups

**Authentication → Sign In / Providers → Email**: keep Email on, and turn **off** "Allow new users to sign up".
Only the account you create below can sign in. (Even if someone signed up, they could not write anything.)

## 3. Create Sir's admin account

1. **Authentication → Users → Add user → Create new user**.
2. Enter Sir's email and a temporary password. Tick **Auto Confirm User**.
3. Back in **SQL Editor**, run this with Sir's email filled in:

```sql
insert into public.inicio_article_admins (user_id)
  select id from auth.users where email = 'SIR_EMAIL_HERE'
  on conflict do nothing;
```

4. Send Sir the temporary password. After he signs in at `#/admin/` he presses **Change Password**.

## 4. Allow the website address

**Authentication → URL Configuration → Site URL**: `https://ritvikmalladi.github.io/inicio-hcd-preview/`
(change this when the site moves to its own domain).

## 5. Put the two public keys in the website

**Project Settings → API Keys** (or the **Connect** button): copy

- the **Project URL**: `https://xxxx.supabase.co`
- the **Publishable key**: starts with `sb_publishable_` (the older `anon` key also works)

Never use the `service_role` or `sb_secret_` key. The website refuses them.

In `index.html`, find `InicioArticlesConfig=` and fill in `supabaseUrl` and `publishableKey`.
These two values are meant to be public; the table rules in `setup.sql` keep drafts private.

## How Sir uses it

- Go to `…/#/admin/`, sign in, and write the article. Use `##` for headings, `>` for quotes and `-` for lists.
- **Save draft** keeps it private. **Preview** shows how it will look. **Publish article** puts it live.
- **Copy reader link** gives the public link to paste in his LinkedIn post. Anyone can open it without logging in.
- **Unpublish** takes it down. The draft stays.

## Step 2: Rich articles and photos

Run `supabase/002_rich_articles.sql` once in the SQL Editor (New query, paste, Run). It lets articles hold fonts, colours, photos, videos and tables, adds a cover photo to each article, and creates the `article-images` photo storage. Only the admin account can upload photos; anyone can view them. It is safe to run again. (Already run on the inicio-hcd-website project.)

The editor itself lives in `articles-app/`. To change it, edit files in `articles-app/src/`, then run `npm install` and `npm run build` inside `articles-app/`. The build places the editor inside `index.html`.
