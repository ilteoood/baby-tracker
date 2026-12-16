ALTER TABLE events ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;

CREATE TRIGGER events_close_other_timers_on_insert
AFTER INSERT ON events
WHEN NEW.ended_at IS NULL
BEGIN
  UPDATE events
  SET ended_at = MAX(started_at, NEW.started_at), updated_at = NEW.updated_at
  WHERE family_id = NEW.family_id AND ended_at IS NULL AND id != NEW.id;
END;

CREATE TRIGGER events_close_other_timers_on_reopen
AFTER UPDATE OF ended_at ON events
WHEN NEW.ended_at IS NULL
BEGIN
  UPDATE events
  SET ended_at = MAX(started_at, NEW.started_at), updated_at = NEW.updated_at
  WHERE family_id = NEW.family_id AND ended_at IS NULL AND id != NEW.id;
END;
