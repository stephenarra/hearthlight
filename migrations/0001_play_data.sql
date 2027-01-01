-- One row per visit and one per run, replaced as they go on. `data` is the JSON the game sent.
-- `at` is when the first version arrived and `seen` the latest, both by the server's clock.
-- `sent` is the player's clock, only used to ignore versions that arrive out of order.
CREATE TABLE visits (id TEXT PRIMARY KEY, at TEXT NOT NULL, seen TEXT NOT NULL, sent INTEGER NOT NULL, who TEXT NOT NULL, data TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE runs (id TEXT PRIMARY KEY, at TEXT NOT NULL, seen TEXT NOT NULL, sent INTEGER NOT NULL, who TEXT NOT NULL, data TEXT NOT NULL) WITHOUT ROWID;
