-- Whether signed-in people may email this person through the site, and see their address on their author page.
ALTER TABLE users ADD COLUMN allow_contact INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN show_email INTEGER NOT NULL DEFAULT 1;
-- Accounts migrated from the old site never chose to show their address, so it starts hidden for them.
UPDATE users SET show_email = 0 WHERE legacy_email IS NOT NULL;
