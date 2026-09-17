CREATE TABLE IF NOT EXISTS curadoria_editions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    edition_key TEXT NOT NULL,
    edition_label TEXT NOT NULL,
    data_json TEXT NOT NULL,
    guide_json TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_curadoria_editions_single_active
ON curadoria_editions(is_active)
WHERE is_active = 1;
CREATE INDEX IF NOT EXISTS idx_curadoria_editions_created_at
ON curadoria_editions(created_at);
PRAGMA optimize;
