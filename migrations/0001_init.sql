-- A voter is a keyed hash of an email address. The address itself is never stored here.
CREATE TABLE voters (
  id INTEGER PRIMARY KEY,
  email_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);

-- One pending code per address. `code_hash` is keyed too, so a leaked table reveals no code.
CREATE TABLE codes (
  email_hash TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  voter_id INTEGER NOT NULL REFERENCES voters(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE questions (
  id INTEGER PRIMARY KEY,
  voter_id INTEGER REFERENCES voters(id) ON DELETE SET NULL,
  text TEXT NOT NULL,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'open', 'answered', 'refused')),
  created_at INTEGER NOT NULL,
  opened_at INTEGER
);
CREATE INDEX questions_status ON questions(status);

-- The primary key is the rule: one vote per person per question.
CREATE TABLE votes (
  voter_id INTEGER NOT NULL REFERENCES voters(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  value INTEGER NOT NULL CHECK (value IN (-1, 1)),
  PRIMARY KEY (voter_id, question_id)
) WITHOUT ROWID;
CREATE INDEX votes_question ON votes(question_id, value);

-- Newsletter only, and only with explicit consent. The one table that holds an address.
CREATE TABLE subscribers (
  voter_id INTEGER PRIMARY KEY REFERENCES voters(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  postcode TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  consent_text TEXT NOT NULL,
  consented_at INTEGER NOT NULL
);

CREATE TABLE hits (
  key TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX hits_key ON hits(key, at);
