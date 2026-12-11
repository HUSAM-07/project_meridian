-- MERIDIAN D1: small, hot, relational state. High-volume series live in R2 Parquet.
-- All timestamps are epoch milliseconds, UTC.

CREATE TABLE events (
  event_id             TEXT PRIMARY KEY,           -- country|name|scheduled ISO time
  name                 TEXT NOT NULL,
  country              TEXT NOT NULL,
  scheduled_ts_utc     INTEGER NOT NULL,
  importance           TEXT,
  unit                 TEXT,
  forecast             REAL,                       -- latest consensus seen
  previous             REAL,
  actual               REAL,
  forecast_snapshot_ts INTEGER,                    -- when `forecast` was captured
  source               TEXT NOT NULL,
  updated_at           INTEGER NOT NULL
);
CREATE INDEX events_by_time ON events (scheduled_ts_utc);

-- Every distinct forecast we have seen, with the time we saw it (the forward-built consensus archive).
CREATE TABLE forecast_snapshots (
  event_id     TEXT NOT NULL,
  snapshot_ts  INTEGER NOT NULL,
  forecast     REAL,
  forecast_raw TEXT,
  previous     REAL,
  previous_raw TEXT,
  PRIMARY KEY (event_id, snapshot_ts)
);

-- Price/vol snapshots around each release: T-30m, T-5m, T+1m, T+5m, T+30m, T+24h.
CREATE TABLE event_windows (
  event_id     TEXT NOT NULL,
  symbol       TEXT NOT NULL,
  window       TEXT NOT NULL,
  ts_utc       INTEGER NOT NULL,
  price        REAL,
  ret          REAL,
  realized_vol REAL,
  PRIMARY KEY (event_id, symbol, window)
);

CREATE TABLE levels (
  level_id     TEXT PRIMARY KEY,
  symbol       TEXT NOT NULL,
  timeframe    TEXT NOT NULL,
  price        REAL NOT NULL,
  kde_density  REAL,
  touches      INTEGER,
  prominence   REAL,
  first_seen   INTEGER,
  last_touched INTEGER,
  strength     REAL,
  status       TEXT,                               -- active | broken | retired
  computed_at  INTEGER NOT NULL
);
CREATE INDEX levels_by_symbol ON levels (symbol, timeframe, computed_at);

CREATE TABLE runs (
  run_id        TEXT NOT NULL,
  config_hash   TEXT NOT NULL,
  split_id      TEXT NOT NULL,
  model_version TEXT,
  metric_name   TEXT NOT NULL,
  metric_value  REAL,
  created_at    INTEGER NOT NULL,
  PRIMARY KEY (run_id, split_id, metric_name)
);

-- Audit trail for every LLM call (model, prompt version, inputs hash, output).
CREATE TABLE ai_calls (
  call_id        TEXT PRIMARY KEY,
  ts_utc         INTEGER NOT NULL,
  model          TEXT NOT NULL,
  prompt_version TEXT NOT NULL,
  purpose        TEXT NOT NULL,
  input_hash     TEXT NOT NULL,
  output_json    TEXT,
  gateway_log_id TEXT
);

CREATE TABLE archive_log (
  job    TEXT NOT NULL,
  ts_utc INTEGER NOT NULL,
  ok     INTEGER NOT NULL,
  detail TEXT,
  r2_key TEXT
);
CREATE INDEX archive_log_by_job ON archive_log (job, ts_utc);
