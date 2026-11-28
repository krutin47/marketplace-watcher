-- Option A: work in ChatGPT; the app prepares briefs, stores pasted replies and keeps durable research.
ALTER TABLE conversations ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
ALTER TABLE conversations ADD COLUMN last_brief_at REAL;
ALTER TABLE chat_messages ADD COLUMN origin TEXT NOT NULL DEFAULT 'app';
ALTER TABLE chat_messages ADD COLUMN request_key TEXT;
CREATE UNIQUE INDEX message_request_key ON chat_messages(conversation_id, request_key) WHERE request_key IS NOT NULL;
CREATE INDEX conversation_retention ON conversations(pinned, updated);

-- Research notes persist until the user deletes them (not subject to chat retention).
CREATE TABLE research_notes (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
 listing_id INTEGER REFERENCES listings(id) ON DELETE SET NULL,
 title TEXT NOT NULL,
 content TEXT NOT NULL,
 source TEXT NOT NULL,
 version INTEGER NOT NULL DEFAULT 1,
 created REAL NOT NULL,
 updated REAL NOT NULL
);
CREATE INDEX research_scope ON research_notes(project_id, listing_id, updated);
