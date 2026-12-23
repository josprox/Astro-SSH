BEGIN IMMEDIATE;
CREATE TABLE IF NOT EXISTS sealed_credentials (
    id TEXT PRIMARY KEY NOT NULL,
    nonce BLOB NOT NULL CHECK(length(nonce)=12),
    ciphertext BLOB NOT NULL
);
PRAGMA user_version=2;
COMMIT;
