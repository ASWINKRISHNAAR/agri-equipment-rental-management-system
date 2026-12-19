ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE users ADD COLUMN phone text;
ALTER TABLE users
  ADD CONSTRAINT users_phone_key UNIQUE (phone),
  ADD CONSTRAINT users_phone_format_check
    CHECK (phone IS NULL OR phone ~ '^\+?[1-9][0-9]{7,14}$');

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
UPDATE users SET role = 'manager' WHERE role = 'coordinator';
ALTER TABLE users
  ADD CONSTRAINT users_role_check
    CHECK (role IN ('admin', 'manager', 'operator', 'farmer'));