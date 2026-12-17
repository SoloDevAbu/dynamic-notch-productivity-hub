-- Disposable empty profiles only. Pin records to test retention-independent idle cost.
BEGIN;
WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<50000)
INSERT INTO clipboard SELECT 'c'||x,'h'||x,'Synthetic '||x,'text',32,1,x FROM n;
INSERT INTO notes SELECT 'n'||rowid,'Title '||rowid,'Fixture '||rowid,0,0,rowid,rowid FROM clipboard WHERE rowid<=10000;
INSERT INTO shelf SELECT 's'||rowid,(SELECT prefix FROM fixture_root)||rowid,0,'File '||rowid,'txt',12,1,rowid FROM clipboard WHERE rowid<=10000;
INSERT INTO launcher SELECT 'a'||rowid,'App '||rowid,'https://example.invalid/'||rowid,'web',1,1 FROM clipboard WHERE rowid<=10000;
COMMIT;
