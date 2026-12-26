-- Invented examples, for local development only.
INSERT INTO questions (text, name, city, status, created_at, opened_at) VALUES
  ('Exemple : où déclarer quand on est freelance entre deux pays ?', 'Exemple', 'San Francisco', 'open', 0, unixepoch() * 1000),
  ('Exemple : comment faire reconnaître un diplôme au Québec ?', 'Exemple', 'Québec', 'open', 0, unixepoch() * 1000 - 864000000),
  ('Exemple : une question qui attend la relecture', 'Exemple', 'Boston', 'pending', 0, NULL);
