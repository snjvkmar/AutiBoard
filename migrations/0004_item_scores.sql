-- Skill items (Skill Mapper, e.g. Collaborative Engagement) are scored 0..4, parent questions 1..3.
-- SQLite can't change a CHECK in place, so the table is rebuilt with its rows kept.
CREATE TABLE checkin_answers_new (
  checkin_id  TEXT NOT NULL REFERENCES checkins(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,                   -- framework.json question id
  level       INTEGER CHECK (level IS NULL OR level BETWEEN 0 AND 4),   -- NULL = not sure
  answered_by TEXT NOT NULL,
  answered_at INTEGER NOT NULL,
  PRIMARY KEY (checkin_id, question_id)
);
INSERT INTO checkin_answers_new SELECT checkin_id, question_id, level, answered_by, answered_at FROM checkin_answers;
DROP TABLE checkin_answers;
ALTER TABLE checkin_answers_new RENAME TO checkin_answers;
