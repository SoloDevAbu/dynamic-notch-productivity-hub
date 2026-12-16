-- Only reclaim known application-owned objects. Unknown directories may contain recoverable data.
CREATE TABLE pending_cleanup (id TEXT PRIMARY KEY NOT NULL);
CREATE TRIGGER release_shelf AFTER DELETE ON shelf WHEN old.managed=1 BEGIN
  INSERT OR IGNORE INTO pending_cleanup VALUES(old.id);
END;
CREATE TRIGGER release_attachment AFTER DELETE ON attachments BEGIN
  INSERT OR IGNORE INTO pending_cleanup VALUES(old.id);
END;
CREATE TRIGGER retain_shelf AFTER INSERT ON shelf WHEN new.managed=1 BEGIN
  DELETE FROM pending_cleanup WHERE id=new.id;
END;
CREATE TRIGGER retain_attachment AFTER INSERT ON attachments BEGIN
  DELETE FROM pending_cleanup WHERE id=new.id;
END;
PRAGMA user_version=4;
