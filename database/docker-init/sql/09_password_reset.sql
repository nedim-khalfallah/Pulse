-- Migration 013: Add password reset token columns to user_credentials
-- Date: 2026-02-23

ALTER TABLE user_credentials
    ADD COLUMN IF NOT EXISTS reset_password_token       VARCHAR DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS reset_password_expires_at  TIMESTAMP DEFAULT NULL;

-- Verify columns were added
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_name = 'user_credentials'
  AND column_name IN ('reset_password_token', 'reset_password_expires_at');
