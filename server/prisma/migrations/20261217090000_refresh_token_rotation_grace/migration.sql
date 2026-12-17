-- Rotation marker for refresh tokens: lets a second refresh that races the
-- first (two tabs, a retried request) succeed for a short grace window
-- instead of being treated as token theft.
ALTER TABLE "refresh_tokens" ADD COLUMN "replaced_at" TIMESTAMP(3);
ALTER TABLE "refresh_tokens" ADD COLUMN "replaced_by_id" UUID;
