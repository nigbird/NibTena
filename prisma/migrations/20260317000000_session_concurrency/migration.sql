-- Add per-user active session ID for strict session concurrency controls
ALTER TABLE "SuperAdmin" ADD COLUMN IF NOT EXISTS "activeSessionId" TEXT;
ALTER TABLE "Hospital" ADD COLUMN IF NOT EXISTS "activeSessionId" TEXT;
ALTER TABLE "Doctor" ADD COLUMN IF NOT EXISTS "activeSessionId" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "activeSessionId" TEXT;

