-- Cleanup for guest (anonymous) accounts.
--
-- Run this by hand now and then, or schedule it with pg_cron if you'd rather
-- not think about it. Supabase never deletes anonymous users on its own, and
-- each one is a real auth.users row, so without this the table only grows.
--
-- The window is deliberately longer than "a guest tries the app once": a guest
-- who logs a brew and comes back a fortnight later should still find it. 30 days
-- is Supabase's own suggested starting point.
--
-- Their brews and photos go with them: brews.user_id references auth.users, and
-- the storage objects live under a folder named after the user id.

delete from auth.users
where is_anonymous = true
  and created_at < now() - interval '30 days'
  -- Only users who never came back as a permanent account: linking an identity
  -- flips is_anonymous to false on the same row, so a converted guest is never
  -- in scope here.
  and id not in (select user_id from public.brews);
