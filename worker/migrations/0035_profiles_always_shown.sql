-- A profile shows whatever the person filled in; there is no separate switch to publish it.
ALTER TABLE users DROP COLUMN show_details;
ALTER TABLE users DROP COLUMN show_links;
