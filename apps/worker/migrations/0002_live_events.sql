-- Live event measurement (EventWorkflow). One row per release, one per release × ETF.
-- event_key is "<RELEASE>:<YYYY-MM-DD>", e.g. "NFP:2027-01-08". All times epoch ms UTC.

CREATE TABLE event_results (
  event_key        TEXT PRIMARY KEY,
  release          TEXT NOT NULL,                  -- CPI | NFP | FOMC
  release_date     TEXT NOT NULL,                  -- New York date
  scheduled_ts_utc INTEGER NOT NULL,
  consensus        REAL,                           -- FairEconomy forecast as of T−30m
  consensus_ts     INTEGER,                        -- when that forecast was captured
  previous         REAL,
  unit             TEXT,
  ref_month        TEXT,
  actual           REAL,                           -- unrounded, first-release vintage
  actual_published REAL,                           -- rounded as the agency publishes it
  surprise         REAL,                           -- actual_published − consensus, in `unit`
  status           TEXT NOT NULL,                  -- scheduled | armed | measuring | complete | failed
  note             TEXT,
  workflow_id      TEXT,
  updated_at       INTEGER NOT NULL
);
CREATE INDEX event_results_by_time ON event_results (scheduled_ts_utc);

-- Same definitions as the historical study (packages/quant/src/reaction.ts). Returns/vols in bp.
CREATE TABLE event_reactions (
  event_key   TEXT NOT NULL,
  symbol      TEXT NOT NULL,
  pre         REAL,
  r1m         REAL,
  r5m         REAL,
  r30m        REAL,
  r_close     REAL,
  r_next      REAL,
  rv30        REAL,
  rv30_ctrl   REAL,
  rv_pre      REAL,
  rv_pre_ctrl REAL,
  decay_json      TEXT,                          -- 24 five-minute RVs after T
  decay_ctrl_json TEXT,
  n_ctrl      INTEGER,
  source      TEXT NOT NULL,                       -- alpaca-sip
  measured_at INTEGER NOT NULL,
  PRIMARY KEY (event_key, symbol)
);
