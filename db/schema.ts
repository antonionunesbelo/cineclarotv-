export const analyticsSchema = {
  pageViews: { table: "page_views", columns: ["id", "viewed_at", "visitor_hash", "session_hash", "page_path", "city", "state", "country", "device"] },
  adminLoginAttempts: { table: "admin_login_attempts", columns: ["id", "attempted_at", "identifier_hash", "succeeded"] },
  curadoriaEditions: { table: "curadoria_editions", columns: ["id", "edition_key", "edition_label", "data_json", "guide_json", "is_active", "created_at"] },
} as const;
