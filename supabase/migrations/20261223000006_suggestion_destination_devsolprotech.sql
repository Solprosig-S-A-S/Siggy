BEGIN;

-- Configure devsolprotech@gmail.com as the verified suggestion inbox when that active account exists.
INSERT INTO public.suggestion_destination (singleton, account)
SELECT true, u.id
FROM auth.users u
JOIN public.app_user_access a ON a.user_id = u.id AND a.active
WHERE lower(u.email) = 'devsolprotech@gmail.com'
ORDER BY u.created_at ASC
LIMIT 1
ON CONFLICT (singleton) DO UPDATE SET account = EXCLUDED.account;

COMMIT;
