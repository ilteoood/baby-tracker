CREATE UNIQUE INDEX idx_single_family ON families((1));

CREATE TABLE email_throttle (
  key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  hits INTEGER NOT NULL
);
