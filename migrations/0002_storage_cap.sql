-- Counts the space play data takes, so worker/index.ts can stop saving before the database is full.
-- Triggers keep the count, because adding up every row on each save would use up the daily reads.
-- Each row counts 4096 extra, because SQLite stores long rows in whole pages.
CREATE TABLE storage (id INTEGER PRIMARY KEY CHECK (id = 1), bytes INTEGER NOT NULL, most INTEGER NOT NULL);
INSERT INTO storage SELECT 1, coalesce(sum(length(CAST(data AS BLOB)) + 4096), 0), 400000000 FROM (SELECT data FROM visits UNION ALL SELECT data FROM runs);
CREATE TRIGGER visits_added AFTER INSERT ON visits BEGIN UPDATE storage SET bytes = bytes + length(CAST(new.data AS BLOB)) + 4096; END;
CREATE TRIGGER visits_changed AFTER UPDATE ON visits BEGIN UPDATE storage SET bytes = bytes + length(CAST(new.data AS BLOB)) - length(CAST(old.data AS BLOB)); END;
CREATE TRIGGER visits_removed AFTER DELETE ON visits BEGIN UPDATE storage SET bytes = bytes - length(CAST(old.data AS BLOB)) - 4096; END;
CREATE TRIGGER runs_added AFTER INSERT ON runs BEGIN UPDATE storage SET bytes = bytes + length(CAST(new.data AS BLOB)) + 4096; END;
CREATE TRIGGER runs_changed AFTER UPDATE ON runs BEGIN UPDATE storage SET bytes = bytes + length(CAST(new.data AS BLOB)) - length(CAST(old.data AS BLOB)); END;
CREATE TRIGGER runs_removed AFTER DELETE ON runs BEGIN UPDATE storage SET bytes = bytes - length(CAST(old.data AS BLOB)) - 4096; END;
