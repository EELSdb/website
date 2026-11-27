-- 0 when the file's energy steps are uneven, so the step shows as "variable"; NULL for spectra not measured at review.
ALTER TABLE spectra ADD COLUMN step_uniform INTEGER;
