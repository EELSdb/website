-- Finds spectra whose file is byte-for-byte the same as a pending submission's.
CREATE INDEX files_sha256 ON files(sha256);
