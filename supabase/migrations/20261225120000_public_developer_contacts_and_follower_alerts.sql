-- Keep business contact details separate from the phone used for account verification.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS contact_phone text;

ALTER TABLE public.profile_cards
  ADD COLUMN IF NOT EXISTS contact_email text,
  ADD COLUMN IF NOT EXISTS contact_phone text;

CREATE OR REPLACE FUNCTION public.sync_profile_card()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.profile_cards AS c (
    id, display_name, developer_name, avatar_url, bio, company_name, location,
    is_developer, kyc_status, reputation_score, follower_count, skills,
    website_url, github_url, portfolio_url, facebook_url, x_url, linkedin_url,
    instagram_url, youtube_url, suspended, created_at, contact_email, contact_phone
  )
  VALUES (
    NEW.id, NEW.display_name, NEW.developer_name, NEW.avatar_url, NEW.bio,
    NEW.company_name, NEW.location, NEW.is_developer, NEW.kyc_status,
    NEW.reputation_score, NEW.follower_count, NEW.skills, NEW.website_url,
    NEW.github_url, NEW.portfolio_url, NEW.facebook_url, NEW.x_url,
    NEW.linkedin_url, NEW.instagram_url, NEW.youtube_url, NEW.suspended,
    NEW.created_at,
    CASE WHEN NEW.is_developer THEN NULLIF(btrim(NEW.contact_email), '') ELSE NULL END,
    CASE WHEN NEW.is_developer THEN NULLIF(btrim(NEW.contact_phone), '') ELSE NULL END
  )
  ON CONFLICT (id) DO UPDATE SET
    display_name = EXCLUDED.display_name,
    developer_name = EXCLUDED.developer_name,
    avatar_url = EXCLUDED.avatar_url,
    bio = EXCLUDED.bio,
    company_name = EXCLUDED.company_name,
    location = EXCLUDED.location,
    is_developer = EXCLUDED.is_developer,
    kyc_status = EXCLUDED.kyc_status,
    reputation_score = EXCLUDED.reputation_score,
    follower_count = EXCLUDED.follower_count,
    skills = EXCLUDED.skills,
    website_url = EXCLUDED.website_url,
    github_url = EXCLUDED.github_url,
    portfolio_url = EXCLUDED.portfolio_url,
    facebook_url = EXCLUDED.facebook_url,
    x_url = EXCLUDED.x_url,
    linkedin_url = EXCLUDED.linkedin_url,
    instagram_url = EXCLUDED.instagram_url,
    youtube_url = EXCLUDED.youtube_url,
    suspended = EXCLUDED.suspended,
    contact_email = EXCLUDED.contact_email,
    contact_phone = EXCLUDED.contact_phone;
  RETURN NEW;
END;
$function$;

UPDATE public.profile_cards AS c
SET
  contact_email = CASE WHEN p.is_developer THEN NULLIF(btrim(p.contact_email), '') ELSE NULL END,
  contact_phone = CASE WHEN p.is_developer THEN NULLIF(btrim(p.contact_phone), '') ELSE NULL END
FROM public.profiles AS p
WHERE p.id = c.id;

CREATE OR REPLACE VIEW public.public_profiles AS
SELECT
  id,
  display_name,
  developer_name,
  avatar_url,
  bio,
  company_name,
  location,
  is_developer,
  kyc_status,
  reputation_score,
  follower_count,
  skills,
  website_url,
  github_url,
  portfolio_url,
  facebook_url,
  x_url,
  linkedin_url,
  instagram_url,
  youtube_url,
  created_at,
  cover_image_url,
  contact_email,
  contact_phone
FROM public.profile_cards
WHERE suspended = false;

CREATE OR REPLACE FUNCTION public.notify_listing_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('published', 'rejected') THEN
    INSERT INTO public.notifications (user_id, title, body)
    VALUES (
      NEW.developer_id,
      CASE WHEN NEW.status = 'published' THEN NEW.name || ' is live' ELSE NEW.name || ' needs changes' END,
      CASE WHEN NEW.status = 'published'
        THEN 'Your product passed review and is now visible in the store.'
        ELSE coalesce(NEW.rejection_reason, 'Please update your listing and submit it again.') END
    );

    IF NEW.status = 'published' THEN
      INSERT INTO public.notifications (user_id, title, body, scope)
      SELECT
        follows.follower_id,
        'New on MAS: ' || NEW.name,
        COALESCE(NULLIF(developer.developer_name, ''), NULLIF(developer.display_name, ''), 'A developer you follow')
          || ' published a '
          || CASE
            WHEN NEW.kind = 'website' THEN 'website'
            WHEN NEW.kind = 'ai_agent' THEN 'AI agent'
            WHEN NEW.kind = 'extension' THEN 'extension'
            ELSE 'app'
          END
          || ' on Malawian App Store.',
        'user'
      FROM public.developer_follows AS follows
      LEFT JOIN public.profiles AS developer ON developer.id = NEW.developer_id
      WHERE follows.developer_id = NEW.developer_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
