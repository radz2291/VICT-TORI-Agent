import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {canonical, digest, fail, shape} from './program.mjs';
import {requireWorkerResult} from './isolate.mjs';

const identity = ['workspaceId', 'actorId', 'extensionId', 'actionId', 'actionRevision',
  'selection', 'activationId', 'operationId', 'nativeRunId', 'programDigest', 'inputDigest',
  'effect', 'resource'];
const optional = ['originSessionId', 'proposalId', 'candidateRevision'];

function checkBinding(binding) {
  shape(binding, [...identity, ...optional], identity);
  shape(binding.selection, ['release','occurrence']);
  for (const [key, value] of Object.entries({...binding, selection: undefined,
      ...binding.selection})) {
    if (key !== 'selection' && (typeof value !== 'string' || !value.trim() || !value.isWellFormed())) fail('INVALID');
  }
  if (!['artifact.append','candidate.prepare'].includes(binding.effect) ||
      !/^sha256:[a-f0-9]{64}$/u.test(binding.programDigest) ||
      !/^sha256:[a-f0-9]{64}$/u.test(binding.inputDigest) ||
      (binding.effect === 'candidate.prepare' && (!binding.proposalId || !binding.candidateRevision))) fail('INVALID');
}

function checkAuthority(authorize, binding, signal, verb) {
  if (signal?.aborted) fail('CANCELLED');
  // Mandatory server adapter: synchronize with the selected VICT activation and native
  // admitted run in the same commit fence. No asynchronous verdict or worker assertions.
  const verdict = authorize(binding, verb);
  if (signal?.aborted) fail('CANCELLED');
  if (verdict !== 'allow') fail(verdict === 'stale' ? 'STALE' : 'DENIED');
}

export class Stage04WorkerBroker {
  #db;
  constructor(databasePath) {
    this.#db = new DatabaseSync(databasePath);
    this.#db.exec(`
      CREATE TABLE IF NOT EXISTS tori_worker_commit_v1 (
        actor TEXT NOT NULL, workspace TEXT NOT NULL, extension TEXT NOT NULL,
        action TEXT NOT NULL, operation TEXT NOT NULL,
        kind TEXT NOT NULL, resource TEXT NOT NULL, record_id TEXT NOT NULL UNIQUE,
        fingerprint TEXT NOT NULL, binding TEXT NOT NULL, payload TEXT NOT NULL,
        receipt TEXT NOT NULL,
        PRIMARY KEY (actor, workspace, extension, action, operation)
      ) STRICT;
      CREATE INDEX IF NOT EXISTS tori_worker_scope_v1
        ON tori_worker_commit_v1 (actor, workspace, extension, kind, resource);
    `);
  }
  close() { this.#db.close(); }

  commitStage04Intent({invocation, result, authorize, signal}) {
    requireWorkerResult(result);
    // Snapshot trusted metadata before consulting authority, to remove reference aliasing.
    const binding = JSON.parse(canonical(invocation));
    checkBinding(binding);
    Object.freeze(binding.selection);
    Object.freeze(binding);
    const intent = JSON.parse(result.normalized);
    if (binding.programDigest !== result.programDigest || binding.inputDigest !== result.inputDigest ||
        binding.effect !== intent.kind || binding.resource !== intent.resource) fail('DENIED');
    const key = [binding.actorId, binding.workspaceId, binding.extensionId, binding.actionId, binding.operationId];
    const fingerprint = digest({binding, intentDigest: result.intentDigest});
    try {
      this.#db.exec('BEGIN IMMEDIATE');
      checkAuthority(authorize, binding, signal, 'commit');
      const existing = this.#db.prepare(`
        SELECT fingerprint, receipt FROM tori_worker_commit_v1
        WHERE actor=? AND workspace=? AND extension=? AND action=? AND operation=?
      `).get(...key);
      if (existing) {
        if (existing.fingerprint !== fingerprint) fail('REQUEST_CONFLICT');
        this.#db.exec('COMMIT');
        return JSON.parse(existing.receipt);
      }
      const receipt = {
        receiptId: randomUUID(), recordId: randomUUID(), version: 1, kind: intent.kind,
        resource: intent.resource, selection: binding.selection, nativeRunId: binding.nativeRunId,
        committedAt: new Date().toISOString(), fingerprint,
      };
      const statement = this.#db.prepare(`
        INSERT INTO tori_worker_commit_v1
        (actor,workspace,extension,action,operation,kind,resource,record_id,fingerprint,binding,payload,receipt)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
      `);
      checkAuthority(authorize, binding, signal, 'commit');
      statement.run(...key, intent.kind, intent.resource, receipt.recordId, fingerprint,
        canonical(binding), canonical(intent.data), canonical(receipt));
      this.#db.exec('COMMIT');
      return receipt;
    } catch (error) {
      try { this.#db.exec('ROLLBACK'); } catch {}
      if (['REQUEST_CONFLICT','STALE','CANCELLED','DENIED'].includes(error?.code)) throw error;
      fail('UNAVAILABLE');
    }
  }

  list({scope, afterCursor, limit, authorize, signal, orderBy, summarize}){
    shape(scope,['actorId','workspaceId','extensionId','effect','resource']);
    if(!Number.isSafeInteger(limit)||limit<1||limit>=Number.MAX_SAFE_INTEGER||
      (afterCursor!==undefined&&(typeof afterCursor!=='string'||!afterCursor)))fail('INVALID');
    const field=value=>{
      if(typeof value!=='string'||!/^[a-z][a-zA-Z0-9]*$/u.test(value))fail('INVALID');
      return '$.'+value;
    };
    if(summarize!==undefined)shape(summarize,['distinct','latest'],[]);
    const ordering=orderBy===undefined?undefined:field(orderBy);
    const distinct=summarize?.distinct===undefined?undefined:field(summarize.distinct);
    const latest=summarize?.latest===undefined?undefined:field(summarize.latest);
    const view=Object.freeze(JSON.parse(canonical(scope)));
    checkAuthority(authorize,view,signal,'read');
    const scopeKey=[view.actorId,view.workspaceId,view.extensionId,view.effect,view.resource];
    const where='actor=? AND workspace=? AND extension=? AND kind=? AND resource=?';
    const table='tori_worker_commit_v1';
    // Cursor tokens are opaque record IDs resolved only under the exact same scope.
    const sorted=ordering?"COALESCE(json_extract(payload,?), '')":'rowid';
    const sortKey=orderBy===undefined?[]:[ordering];
    const boundary=afterCursor===undefined?undefined:this.#db.prepare(`
      SELECT rowid,${sorted} AS sort_value FROM ${table} WHERE ${where} AND record_id=?`
    ).get(...sortKey,...scopeKey,afterCursor);
    if(afterCursor!==undefined&&!boundary)fail('DENIED');
    const cursor=boundary?'WHERE (sort_value < ? OR (sort_value = ? AND rowid < ?))':'';
    const cursorValues=boundary?[boundary.sort_value,boundary.sort_value,boundary.rowid]:[];
    const rows=this.#db.prepare(`SELECT payload,receipt,record_id FROM (
        SELECT rowid,payload,receipt,record_id,${sorted} AS sort_value FROM ${table} WHERE ${where}
      ) ${cursor} ORDER BY sort_value DESC,rowid DESC LIMIT ?`).all(...sortKey,...scopeKey,...cursorValues,limit+1);
    const summary={};
    if(distinct)summary.distinctCount=this.#db.prepare(`
      SELECT COUNT(DISTINCT json_extract(payload,?)) AS value FROM ${table} WHERE ${where}`
    ).get(distinct,...scopeKey).value;
    if(latest)summary.latest=this.#db.prepare(`
      SELECT json_extract(payload,?) AS value FROM ${table} WHERE ${where}
      AND json_type(payload,?)='text' ORDER BY ${sorted} DESC,rowid DESC LIMIT 1`
    ).get(latest,...scopeKey,latest,...sortKey)?.value??null;
    checkAuthority(authorize,view,signal,'read');
    const more=rows.length>limit;if(more)rows.pop();
    return {rows:rows.map(row=>({payload:JSON.parse(row.payload),receipt:JSON.parse(row.receipt)})),
      nextCursor:more?rows.at(-1).record_id:null,...(summarize===undefined?{}:{summary})};
  }

  read({scope, recordId, authorize, signal}) {
    shape(scope, ['actorId','workspaceId','extensionId','effect','resource']);
    const view = Object.freeze(JSON.parse(canonical(scope)));
    checkAuthority(authorize, view, signal, 'read');
    const row = this.#db.prepare(`
      SELECT payload, receipt FROM tori_worker_commit_v1
      WHERE actor=? AND workspace=? AND extension=? AND kind=? AND resource=? AND record_id=?
    `).get(view.actorId, view.workspaceId, view.extensionId, view.effect, view.resource, recordId);
    return row ? {payload: JSON.parse(row.payload), receipt: JSON.parse(row.receipt)} : null;
  }
}
