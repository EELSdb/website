-- Sends in a row that Cloudflare refused because it blocked the address after a bounce or complaint, and when the run began.
ALTER TABLE user_emails ADD COLUMN failures INTEGER NOT NULL DEFAULT 0;
ALTER TABLE user_emails ADD COLUMN first_failed_at TEXT;
