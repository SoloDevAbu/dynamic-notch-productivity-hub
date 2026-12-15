-- External content keeps the editable text in the notes table.
CREATE VIRTUAL TABLE note_search USING fts5(
 title, body, content='notes', content_rowid='rowid', tokenize='trigram'
);
CREATE TRIGGER notes_insert AFTER INSERT ON notes BEGIN
 INSERT INTO note_search(rowid,title,body) VALUES(new.rowid,new.title,new.body);
END;
CREATE TRIGGER notes_delete AFTER DELETE ON notes BEGIN
 INSERT INTO note_search(note_search,rowid,title,body) VALUES('delete',old.rowid,old.title,old.body);
END;
CREATE TRIGGER notes_update AFTER UPDATE OF title,body ON notes BEGIN
 INSERT INTO note_search(note_search,rowid,title,body) VALUES('delete',old.rowid,old.title,old.body);
 INSERT INTO note_search(rowid,title,body) VALUES(new.rowid,new.title,new.body);
END;
INSERT INTO note_search(note_search) VALUES('rebuild');
INSERT INTO note_search(note_search,rank) VALUES('secure-delete',1);
PRAGMA user_version=2;
