CREATE TABLE IF NOT EXISTS page_views (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    viewed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    visitor_hash TEXT NOT NULL,
    session_hash TEXT NOT NULL,
    page_path TEXT NOT NULL,
    city TEXT,
    state TEXT,
    country TEXT,
    device TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_page_views_viewed_at ON page_views(viewed_at);
CREATE INDEX IF NOT EXISTS idx_page_views_page_path_viewed_at ON page_views(page_path, viewed_at);
CREATE INDEX IF NOT EXISTS idx_page_views_state_city ON page_views(state, city);
CREATE TABLE IF NOT EXISTS admin_login_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    attempted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    identifier_hash TEXT NOT NULL,
    succeeded INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_admin_login_attempts_identifier_time ON admin_login_attempts(identifier_hash, attempted_at);
PRAGMA optimize;
