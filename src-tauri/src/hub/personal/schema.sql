CREATE TABLE planner(
 id TEXT PRIMARY KEY, event INTEGER NOT NULL, start INTEGER NOT NULL,
 recurring INTEGER NOT NULL, completed INTEGER NOT NULL, pinned INTEGER NOT NULL,
 list TEXT NOT NULL, search TEXT NOT NULL, data TEXT NOT NULL,
 occurrence INTEGER NOT NULL, alarm INTEGER, stage INTEGER NOT NULL
);
CREATE INDEX planner_dates ON planner(event,recurring,start);
CREATE INDEX task_dates ON planner(event,completed,start);
CREATE INDEX task_order ON planner(event,completed,pinned DESC,start,id);
CREATE INDEX alarms ON planner(alarm) WHERE alarm IS NOT NULL;
CREATE INDEX agenda ON planner(event,stage,occurrence);
CREATE TABLE task_lists(name TEXT PRIMARY KEY COLLATE NOCASE);
PRAGMA user_version=5;
