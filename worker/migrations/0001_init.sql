-- Units are in column names; the v1 API adds them back as strings.
-- Acquisition values carry a *_source: file | companion | profile | user | estimate | unknown.

-- People and sign-in

CREATE TABLE users (
  id INTEGER PRIMARY KEY,            -- legacy WordPress user ID for migrated accounts
  slug TEXT UNIQUE,                  -- /author/{slug}/ (legacy user_nicename)
  display_name TEXT NOT NULL,
  affiliation TEXT,
  country TEXT,
  orcid TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'moderator', 'admin')),
  legacy_email TEXT,                 -- for matching migrated accounts; never exposed
  legacy_presets_json TEXT,          -- old per-user microscope presets
  theme TEXT NOT NULL DEFAULT 'system' CHECK (theme IN ('system', 'light', 'dark')),
  avatar_key TEXT,                   -- uploaded picture in R2; without one the avatar comes from Gravatar
  job_title TEXT,
  links_json TEXT,
  password_hash TEXT,                -- PBKDF2; migrated WordPress hashes are rehashed on first use
  mfa_all_methods INTEGER NOT NULL DEFAULT 0,  -- ask for the second step after OAuth too
  use_gravatar INTEGER NOT NULL DEFAULT 0,
  licence TEXT,                      -- SPDX id agreed with an admin for new spectra; NULL means ODbL-1.0
  email_summary INTEGER NOT NULL DEFAULT 0,
  email_summary_token TEXT,                 -- in the unsubscribe link, so unsubscribing needs no sign-in
  allow_contact INTEGER NOT NULL DEFAULT 1,
  show_email INTEGER NOT NULL DEFAULT 1,
  review_reminders INTEGER NOT NULL DEFAULT 1,  -- 0: an admin took the moderator out of the review reminder rotation
  review_paused_until TEXT,                     -- YYYY-MM-DD: the moderator's own pause ends on this day
  christmas_card INTEGER NOT NULL DEFAULT 1,
  christmas_card_token TEXT                     -- in the card's unsubscribe link
);
CREATE INDEX users_legacy_email ON users(legacy_email COLLATE NOCASE);
CREATE UNIQUE INDEX users_email_summary_token ON users(email_summary_token);
CREATE UNIQUE INDEX users_christmas_card_token ON users(christmas_card_token);

CREATE TABLE identities (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('orcid', 'google', 'github')),
  subject TEXT NOT NULL,
  email TEXT,
  email_verified INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (provider, subject)
);
CREATE INDEX identities_user ON identities(user_id);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

CREATE TABLE user_emails (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL COLLATE NOCASE,
  verified INTEGER NOT NULL DEFAULT 0,
  is_primary INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  failures INTEGER NOT NULL DEFAULT 0,  -- sends in a row refused because the address bounced or complained
  first_failed_at TEXT,
  undeliverable_at TEXT,                -- a hard bounce, a complaint or refusals over 30 days; summaries and Contact skip it
  UNIQUE (user_id, email)
);
CREATE UNIQUE INDEX user_emails_one_primary ON user_emails(user_id) WHERE is_primary = 1;
CREATE UNIQUE INDEX user_emails_verified ON user_emails(email) WHERE verified = 1;

CREATE TABLE email_verifications (
  token_hash TEXT PRIMARY KEY,
  email_id INTEGER NOT NULL REFERENCES user_emails(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE TABLE user_slug_history (
  slug TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE draft_tokens (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  hash TEXT UNIQUE NOT NULL,
  label TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_used_at TEXT
);

CREATE TABLE login_links (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  next TEXT,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  email_summary INTEGER NOT NULL DEFAULT 0  -- a ticked summary-email box on the welcome page, applied when the link makes the account
);

CREATE TABLE user_totp (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  secret TEXT NOT NULL,
  enabled_at TEXT,
  last_step INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE recovery_codes (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  used_at TEXT
);
CREATE INDEX recovery_codes_user ON recovery_codes (user_id);

CREATE TABLE login_challenges (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  next TEXT,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE passkeys (
  credential_id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  public_key TEXT NOT NULL,
  counter INTEGER NOT NULL DEFAULT 0,
  transports TEXT,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_used_at TEXT
);
CREATE INDEX passkeys_user ON passkeys (user_id);

CREATE TABLE webauthn_challenges (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  challenge TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('register', 'sign_in', 'second_step')),
  expires_at TEXT NOT NULL
);

CREATE TABLE pending_identities (
  token_hash TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  name TEXT,
  email TEXT,
  email_verified INTEGER NOT NULL DEFAULT 0,
  next TEXT,
  expires_at TEXT NOT NULL
);

CREATE TABLE password_changes (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  session_id TEXT,
  expires_at TEXT NOT NULL
);

-- Spectra

CREATE TABLE spectra (
  id INTEGER PRIMARY KEY,            -- legacy WordPress post ID for migrated spectra
  slug TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft', 'pending', 'published', 'private', 'rejected')),
  title TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('coreloss', 'lowloss', 'zeroloss', 'xrayabs')),
  technique TEXT NOT NULL DEFAULT 'eels' CHECK (technique IN ('eels', 'xas')),
  phase TEXT NOT NULL DEFAULT 'solid' CHECK (phase IN ('solid', 'liquid', 'gas')),
  intensity_units TEXT NOT NULL DEFAULT 'counts'
    CHECK (intensity_units IN ('counts', 'oscillator_strength', 'mu', 'optical_density', 'optical_density_per_nm', 'normalised')),
  formula TEXT,
  source_purity TEXT,
  description TEXT,
  min_energy_ev REAL,
  max_energy_ev REAL,
  step_ev REAL,
  owner_id INTEGER REFERENCES users(id),
  author_display TEXT,
  author_slug TEXT,                  -- legacy author nicename, for /author/{slug}/ when there is no account
  licence TEXT,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT,
  completeness TEXT,
  legacy_rank INTEGER,               -- position in the live API's default order; breaks sort ties like WordPress did
  legacy_v1 TEXT,                    -- JSON: the recorded v1 object, served as-is for migrated spectra
  preview TEXT,                      -- browse thumbnail (JSON), built on first view
  preview_key TEXT,                  -- the R2 key the preview was built from
  accession INTEGER,                 -- reference number (EELSDB-0001), given at first publication
  step_uniform INTEGER               -- 0 for uneven energy steps; NULL when not measured at review
);
CREATE INDEX spectra_status_type ON spectra(status, type);
CREATE INDEX spectra_formula ON spectra(formula);
CREATE INDEX spectra_author_slug ON spectra(author_slug);
CREATE INDEX spectra_completeness ON spectra(completeness);
CREATE UNIQUE INDEX spectra_accession ON spectra(accession);

CREATE TABLE spectrum_elements (
  spectrum_id INTEGER NOT NULL REFERENCES spectra(id) ON DELETE CASCADE,
  element TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (spectrum_id, element)
);
CREATE INDEX spectrum_elements_element ON spectrum_elements(element);

CREATE TABLE spectrum_edges (
  spectrum_id INTEGER NOT NULL REFERENCES spectra(id) ON DELETE CASCADE,
  element TEXT NOT NULL,
  edge TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (spectrum_id, element, edge)
);
CREATE INDEX spectrum_edges_edge ON spectrum_edges(edge);

CREATE TABLE spectrum_keywords (
  spectrum_id INTEGER NOT NULL REFERENCES spectra(id) ON DELETE CASCADE,
  keyword TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (spectrum_id, keyword)
);

CREATE TABLE spectrum_links (
  spectrum_id INTEGER NOT NULL REFERENCES spectra(id) ON DELETE CASCADE,
  related_id INTEGER NOT NULL REFERENCES spectra(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'associated',
  position INTEGER NOT NULL,
  comment TEXT,                      -- how the linked spectrum relates, for example "reduced / oxidised"
  PRIMARY KEY (spectrum_id, related_id)
);

CREATE TABLE spectrum_other_urls (
  spectrum_id INTEGER NOT NULL REFERENCES spectra(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  title TEXT,
  position INTEGER NOT NULL
);

CREATE TABLE eels_acquisition (
  spectrum_id INTEGER PRIMARY KEY REFERENCES spectra(id) ON DELETE CASCADE,
  microscope TEXT, gun_type TEXT, acquisition_mode TEXT, detector TEXT,
  beam_energy_kv REAL, beam_energy_source TEXT, beam_energy_uncertainty REAL,
  convergence_mrad REAL, convergence_source TEXT, convergence_uncertainty REAL,
  collection_mrad REAL, collection_source TEXT, collection_uncertainty REAL,
  resolution_ev REAL, monochromated INTEGER, probe_size_nm2 REAL, beam_current TEXT,
  integration_time_s REAL, readouts INTEGER, dispersion_ev REAL,
  instrument_profile_id INTEGER REFERENCES instruments(id), instrument_profile_version INTEGER
);

CREATE TABLE xas_acquisition (
  spectrum_id INTEGER PRIMARY KEY REFERENCES spectra(id) ON DELETE CASCADE,
  facility TEXT, beamline TEXT, source_type TEXT, monochromator TEXT, resolving_power REAL,
  detection_mode TEXT, polarisation TEXT, polarisation_angle_deg REAL,
  calibration_reference TEXT, i0_normalisation TEXT
);

CREATE TABLE treatment (
  spectrum_id INTEGER PRIMARY KEY REFERENCES spectra(id) ON DELETE CASCADE,
  dark_current INTEGER, gain_variation INTEGER, calibration TEXT, zeroloss_deconv TEXT,
  thickness_t_lambda REAL, thickness_source TEXT,
  deconv_fourier_log INTEGER, deconv_fourier_ratio INTEGER, deconv_stephens INTEGER,
  deconv_richardson_lucy INTEGER, deconv_maximum_entropy INTEGER, deconv_other TEXT,
  background_subtracted INTEGER      -- of the main file: 1, 0, or NULL when not stated (every legacy spectrum)
);

CREATE TABLE reference (
  spectrum_id INTEGER PRIMARY KEY REFERENCES spectra(id) ON DELETE CASCADE,
  doi TEXT, url TEXT, authors TEXT, journal TEXT, volume TEXT, issue TEXT, page TEXT,
  year TEXT, title TEXT, freetext TEXT
);

CREATE TABLE processing (
  spectrum_id INTEGER NOT NULL REFERENCES spectra(id) ON DELETE CASCADE,
  tool TEXT NOT NULL,
  version TEXT,
  run_at TEXT NOT NULL DEFAULT (datetime('now')),
  warnings_json TEXT
);

CREATE TABLE files (
  id INTEGER PRIMARY KEY,
  spectrum_id INTEGER NOT NULL REFERENCES spectra(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('original', 'lowloss', 'companion', 'variant', 'msa', 'hspy', 'metadata', 'legacy')),
  r2_key TEXT UNIQUE NOT NULL,
  filename TEXT NOT NULL,
  media_type TEXT,
  bytes INTEGER,
  sha256 TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  variant TEXT CHECK ((role = 'variant') = (variant IS NOT NULL)),
  note TEXT,                         -- the contributor's comment; required for 'other' variants
  UNIQUE (spectrum_id, variant)
);
CREATE INDEX files_spectrum ON files(spectrum_id);
CREATE INDEX files_sha256 ON files(sha256);

CREATE TABLE favourites (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  spectrum_id INTEGER NOT NULL REFERENCES spectra(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, spectrum_id)
);
CREATE INDEX favourites_spectrum ON favourites(spectrum_id);

CREATE TABLE submissions (
  id INTEGER PRIMARY KEY,
  spectrum_id INTEGER NOT NULL REFERENCES spectra(id) ON DELETE CASCADE,
  submitted_by INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('pending', 'changes_requested', 'approved', 'rejected')),
  browser_checks_json TEXT,
  moderator_notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  decided_at TEXT,
  decided_by INTEGER REFERENCES users(id),
  resubmitted_at TEXT,               -- last return to the queue after "changes requested"
  kind TEXT NOT NULL DEFAULT 'new' CHECK (kind IN ('new', 'edit')),
  change_json TEXT                   -- what a pending edit of a published spectrum changes, applied on approval
);
CREATE INDEX submissions_status ON submissions(status);
CREATE INDEX submissions_by ON submissions(submitted_by, created_at);

CREATE TABLE history (
  id INTEGER PRIMARY KEY,
  spectrum_id INTEGER NOT NULL REFERENCES spectra(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id),
  at TEXT NOT NULL DEFAULT (datetime('now')),
  change_json TEXT NOT NULL
);
CREATE INDEX history_spectrum ON history(spectrum_id);

-- Instrument profiles: an edit adds a version that a moderator approves.

CREATE TABLE instruments (
  id INTEGER PRIMARY KEY,
  facility TEXT, name TEXT NOT NULL, manufacturer TEXT, spectrometer TEXT,
  voltages_kv_json TEXT,
  created_by INTEGER REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'retired')),
  current_version INTEGER,
  created_at TEXT
);

CREATE TABLE instrument_versions (
  instrument_id INTEGER NOT NULL REFERENCES instruments(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  name TEXT NOT NULL,
  facility TEXT,
  manufacturer TEXT,
  spectrometer TEXT,
  voltages_kv_json TEXT,
  notes TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT,
  PRIMARY KEY (instrument_id, version)
);

CREATE TABLE instrument_calibrations (
  instrument_id INTEGER NOT NULL REFERENCES instruments(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('convergence', 'collection')),
  settings_json TEXT,
  value_mrad REAL,
  uncertainty_mrad REAL
);
CREATE INDEX instrument_calibrations_version ON instrument_calibrations(instrument_id, version);

-- News

CREATE TABLE news (
  id INTEGER PRIMARY KEY,            -- legacy WordPress post ID
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  published_at TEXT NOT NULL,
  body_html TEXT,                    -- archived posts; new and edited articles use body_md
  legacy_rank INTEGER,
  legacy_v1 TEXT,
  body_md TEXT,
  summary TEXT,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published')),
  created_by INTEGER REFERENCES users(id),
  updated_at TEXT
);

CREATE TABLE news_authors (
  news_id INTEGER NOT NULL REFERENCES news(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  user_id INTEGER REFERENCES users(id),  -- empty for a name without an account
  name TEXT NOT NULL,
  PRIMARY KEY (news_id, position)
);

CREATE TABLE news_history (
  id INTEGER PRIMARY KEY,
  news_id INTEGER NOT NULL REFERENCES news(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id),
  saved_at TEXT NOT NULL DEFAULT (datetime('now')),
  title TEXT NOT NULL,
  summary TEXT,
  body_md TEXT  -- empty for the archived HTML version
);
CREATE INDEX news_history_news ON news_history (news_id, id);

-- Summary emails (ADR 0039)

CREATE TABLE email_summaries (
  month TEXT PRIMARY KEY,
  data_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE email_summary_sends (
  month TEXT NOT NULL REFERENCES email_summaries(month) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sent_at TEXT,
  PRIMARY KEY (month, user_id)
);

-- Christmas card (ADR 0043)

CREATE TABLE christmas_cards (
  year INTEGER PRIMARY KEY,
  data_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE christmas_card_sends (
  year INTEGER NOT NULL REFERENCES christmas_cards(year) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  data_json TEXT NOT NULL,
  sent_at TEXT,
  PRIMARY KEY (year, user_id)
);

-- Site administration and housekeeping

CREATE TABLE admin_actions (
  id INTEGER PRIMARY KEY,
  admin_id INTEGER NOT NULL REFERENCES users(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  action TEXT NOT NULL,
  details_json TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX admin_actions_user ON admin_actions (user_id, at);

CREATE TABLE site_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE site_settings_log (
  id INTEGER PRIMARY KEY,
  changed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  changed_at TEXT NOT NULL DEFAULT (datetime('now')),
  changes_json TEXT NOT NULL,
  details_json TEXT
);

CREATE TABLE contact_messages (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  topic TEXT NOT NULL,
  message TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id),
  page TEXT,
  status TEXT NOT NULL,
  recipients INTEGER NOT NULL DEFAULT 0,
  delivered INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX contact_messages_created ON contact_messages (created_at);

CREATE TABLE rate_events (
  kind TEXT NOT NULL,
  key TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX rate_events_lookup ON rate_events(kind, key, at);

CREATE TABLE usage_daily (
  dimension TEXT NOT NULL,
  surface TEXT NOT NULL,
  value TEXT NOT NULL,
  day TEXT NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (dimension, surface, value, day)
) WITHOUT ROWID;
