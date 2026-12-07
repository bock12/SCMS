-- Permit small, validated image data URLs for the local/mock-first administration workflow.
-- Production deployments should migrate these images to a private/public Storage bucket before enabling live uploads.
ALTER TABLE public.ministries DROP CONSTRAINT IF EXISTS ministries_image_url_check;
ALTER TABLE public.ministries
  ADD CONSTRAINT ministries_image_url_check
  CHECK (
    image_url IS NULL OR
    (length(image_url) <= 2048 AND image_url ~* '^https://') OR
    (length(image_url) <= 1400000 AND image_url ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$')
  );
