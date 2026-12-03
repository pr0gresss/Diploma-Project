CREATE TABLE user_openai_settings (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  ciphertext text NOT NULL,
  nonce text NOT NULL,
  tag text NOT NULL,
  key_version text NOT NULL,
  key_last4 varchar(4) NOT NULL,
  model text NOT NULL,
  credential_version integer NOT NULL DEFAULT 1 CHECK (credential_version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Credentials are not available to the reporting role, including default grants.
REVOKE ALL ON user_openai_settings FROM PUBLIC, app_read;
GRANT SELECT, INSERT, UPDATE, DELETE ON user_openai_settings TO app_write;
GRANT ALL ON user_openai_settings TO admin;
CREATE TRIGGER user_openai_settings_set_updated_at
  BEFORE UPDATE ON user_openai_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
