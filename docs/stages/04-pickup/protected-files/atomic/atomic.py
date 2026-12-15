"""Fictional single-store publication model. No production dependencies or data."""
import hashlib, json, sqlite3
from tempfile import TemporaryDirectory
from pathlib import Path
sample=b'count,total_cents\n2,325\n'
digest=lambda b:hashlib.sha256(b).hexdigest()
assert digest(sample)=='9b66cc29e370c40850ea51af3a5544c2f133a1ccfb6368b2d55277410bef0117'
binding=('fictional-owner','fixture-work','fixture-chat','fixture-branch','file-1','rev-1',
         '6e4370d73b41f13d315ebd654833d8e264534cca2cd5a3da541fa72cd9e7daf0','sum-cents@1','grant:1')
with TemporaryDirectory(prefix='csv-fixture-transaction-') as directory:
 path=Path(directory)/'only-fixture.sqlite'
 writer=sqlite3.connect(path,isolation_level=None)
 reader=sqlite3.connect(path,isolation_level=None)
 stopper=sqlite3.connect(path,isolation_level=None)
 writer.executescript("""
  PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
  CREATE TABLE run(request TEXT PRIMARY KEY, binding TEXT NOT NULL, current INTEGER NOT NULL);
  CREATE TABLE stage(request TEXT PRIMARY KEY, bytes BLOB NOT NULL);
  CREATE TABLE artifact(request TEXT PRIMARY KEY, binding TEXT NOT NULL, digest TEXT NOT NULL, bytes BLOB NOT NULL);
  CREATE TABLE receipt(request TEXT PRIMARY KEY REFERENCES artifact, binding TEXT NOT NULL, digest TEXT NOT NULL);
 """)
 canon=json.dumps(binding,separators=(',',':'))
 def fixture(r):
  writer.execute('INSERT INTO run VALUES(?,?,1)',(r,canon))
  writer.execute('INSERT INTO stage VALUES(?,?)',(r,sample))
 def visible(r):
  return reader.execute('SELECT a.bytes,b.digest FROM artifact a JOIN receipt b USING(request,binding,digest) WHERE a.request=?',(r,)).fetchone()
 def absent(r):
  assert visible(r) is None
  for table in ('artifact','receipt'):
   assert reader.execute('SELECT count(*) FROM '+table+' WHERE request=?',(r,)).fetchone()==(0,)
 def revoke(r):
  stopper.execute('BEGIN IMMEDIATE')
  stopper.execute('UPDATE run SET current=0 WHERE request=?',(r,))
  stopper.execute('DELETE FROM stage WHERE request=?',(r,))
  stopper.execute('COMMIT')
 def commit(r, effective=canon, injected=None):
  writer.execute('BEGIN IMMEDIATE')
  try:
   if writer.execute('SELECT binding,current FROM run WHERE request=?',(r,)).fetchone()!=(effective,1):
    writer.execute('ROLLBACK')
    return 'REFUSED'
   existing=writer.execute('SELECT binding,digest FROM receipt WHERE request=?',(r,)).fetchone()
   if existing:
    assert existing==(effective,digest(sample))
    writer.execute('COMMIT')
    return 'REPLAY'
   row=writer.execute('SELECT bytes FROM stage WHERE request=?',(r,)).fetchone()
   assert row==(sample,)
   writer.execute('INSERT INTO artifact VALUES(?,?,?,?)',(r,effective,digest(row[0]),row[0]))
   absent(r) # real independent reader cannot see an artifact before its receipt
   if injected=='abort':raise InterruptedError('synthetic failure before receipt')
   if injected=='race':
    try:stopper.execute('BEGIN IMMEDIATE')
    except sqlite3.OperationalError as e:assert 'locked' in str(e)
    else:raise AssertionError('cancellation interleaved inside publishing transaction')
   writer.execute('INSERT INTO receipt VALUES(?,?,?)',(r,effective,digest(row[0])))
   writer.execute('DELETE FROM stage WHERE request=?',(r,))
   absent(r) # even both rows remain invisible before commit
   writer.execute('COMMIT')
   return 'PUBLISHED'
  except BaseException:
   writer.execute('ROLLBACK')
   raise
 stopper.execute('PRAGMA busy_timeout=0')
 for r in ('success','stop-first','revoke-first','wrong-branch','interrupted','publish-first'):fixture(r);absent(r)
 assert commit('wrong-branch',canon.replace('fixture-branch','other-branch'))=='REFUSED';absent('wrong-branch')
 for r in ('stop-first','revoke-first'):
  revoke(r);assert commit(r)=='REFUSED';absent(r)
  assert reader.execute('SELECT count(*) FROM stage WHERE request=?',(r,)).fetchone()==(0,)
 try:commit('interrupted',injected='abort')
 except InterruptedError:absent('interrupted')
 else:raise AssertionError('fault did not run')
 revoke('interrupted')
 assert commit('success')=='PUBLISHED'
 assert visible('success')==(sample,digest(sample))
 assert commit('success')=='REPLAY'
 assert commit('publish-first',injected='race')=='PUBLISHED'
 assert visible('publish-first')==(sample,digest(sample))
 revoke('publish-first') # This late operation cannot pretend publication never happened.
 assert visible('publish-first')==(sample,digest(sample))
 assert reader.execute('SELECT COUNT(*) FROM receipt').fetchone()==(2,)
 writer.close();reader.close();stopper.close()
assert not Path(directory).exists()
print(json.dumps({'status':'PASS_SYNTHETIC_SINGLE_SQLITE_ARTIFACT_RECEIPT_CAS','artifactSha256':digest(sample),
 'wrongBranchRefused':True,'stopAndRevokeBeforeCommitRefused':True,'failureBeforeReceiptRolledBack':True,
 'atomicVisibilityViaIndependentReader':True,'publishAndStopSerialized':True,'replayNoDuplicate':True,
 'lateStopDoesNotUndoCommittedEffect':True,'fictionalDatabaseRemoved':True,'realWorkerRunInSeparateProof':True,
 'productionCrossStoreQualification':False},indent=2))
