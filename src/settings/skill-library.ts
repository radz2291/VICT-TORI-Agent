import type { DatabaseSync } from 'node:sqlite';
import { validateSkillContent } from '@mastra/core/skills';
import type { GovernedSkillPolicy, GovernedSkillScope } from '@victframework/mastra';
import {normalizeSkillBundle,type SkillReference} from './skill-bundle.ts';
import { digestData, freeze, parseData, shape } from '../extensions/data.ts';

const namePattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const digestPattern = /^sha256:[0-9a-f]{64}$/u;

// Bound untrusted native frontmatter parsing separately from package bytes.
const frontmatterBytes = 16 * 1024;

type SkillLibraryCode = 'TORI_SKILL_IMPORT_INVALID' | 'TORI_SKILL_NOT_FOUND' |
  'TORI_SKILL_POLICY_STALE' | 'TORI_SKILL_LIBRARY_UNAVAILABLE';
export class SkillLibraryError extends Error {
  readonly code: SkillLibraryCode;
  constructor(code: SkillLibraryCode) {
    super(code);
    this.code = code;
  }
}

const invalid = () => { throw new SkillLibraryError('TORI_SKILL_IMPORT_INVALID'); };
export type SkillSource = 'owner-authored' | 'imported-text';
export type SkillRevision = Readonly<{
  name: string; description: string; digest: string; source: SkillSource;
  skillMd: string; instructions: string; reference: SkillReference | null; references: readonly SkillReference[];
}>;

function sourceType(value: unknown): SkillSource {
  if (value !== 'owner-authored' && value !== 'imported-text') return invalid();
  return value;
}

/** Inspect only owner-selected text. No filesystem path, symlink, archive, or
 * script enters this port. The reference path is a virtual key, relative to
 * references/, never joined to a host path. */
export function previewSkillImport(value: unknown, source: SkillSource): SkillRevision {
  try {
    sourceType(source);
    const {skillMd,references}=normalizeSkillBundle(value);
    const boundary = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/u.exec(skillMd);
    if (!boundary || Buffer.byteLength(boundary[1]!) > frontmatterBytes) return invalid();
    // Native parser still owns semantics. The existing application safe-data
    // precheck additionally rejects aliases, tags, duplicate keys and merges.
    const metadata = shape(parseData(boundary[1]!, 'skill frontmatter'),
      ['name', 'description', 'license', 'compatibility', 'metadata', 'user-invocable'], 'skill frontmatter');
    const parsed = validateSkillContent({ content: skillMd });
    if (!parsed.valid || typeof parsed.instructions !== 'string' || !parsed.instructions.trim() ||
        typeof metadata.name !== 'string' || !namePattern.test(metadata.name) ||
        typeof metadata.description !== 'string' ||
        parsed.metadata?.name !== metadata.name || parsed.metadata?.description !== metadata.description) return invalid();
    const reference=references.length===1?references[0]!:null;
    // Byte-identical digest identity for previously accepted zero/single-ref records.
    const digest=references.length<=1?digestData({skillMd,reference}):
      digestData({format:'tori.skill-bundle@1',skillMd,references});
    return freeze({name:metadata.name,description:metadata.description,digest,source,
      skillMd,instructions:parsed.instructions,reference,references});
  } catch {
    return invalid();
  }
}

export type SkillLibrary = ReturnType<typeof openSkillLibrary>;

/** Trusted local settings storage; caller must already be authorized for this
 * workspace, and must resolve a real base profile before changing assignments. */
export function openSkillLibrary(db: DatabaseSync, workspaceId: string) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tori_skill_policy_v1 (
      workspace TEXT PRIMARY KEY, revision INTEGER NOT NULL CHECK (revision>=0)
    );
    CREATE TABLE IF NOT EXISTS tori_skill_content_v1 (
      workspace TEXT NOT NULL, name TEXT NOT NULL, digest TEXT NOT NULL, source TEXT NOT NULL,
      skill_md TEXT NOT NULL, reference_path TEXT, reference_text TEXT,
      PRIMARY KEY (workspace,name,digest)
    );
    CREATE TABLE IF NOT EXISTS tori_skill_bundle_references_v1 (
      workspace TEXT NOT NULL, name TEXT NOT NULL, digest TEXT NOT NULL, references_json TEXT NOT NULL,
      PRIMARY KEY (workspace,name,digest),
      FOREIGN KEY (workspace,name,digest) REFERENCES tori_skill_content_v1(workspace,name,digest)
    );
    CREATE TABLE IF NOT EXISTS tori_skill_selection_v1 (
      workspace TEXT NOT NULL, name TEXT NOT NULL, digest TEXT NOT NULL, enabled INTEGER NOT NULL CHECK (enabled IN (0,1)),
      PRIMARY KEY (workspace,name),
      FOREIGN KEY (workspace,name,digest) REFERENCES tori_skill_content_v1(workspace,name,digest)
    );
    CREATE TABLE IF NOT EXISTS tori_skill_assignment_v1 (
      workspace TEXT NOT NULL, name TEXT NOT NULL, digest TEXT NOT NULL, profile_id TEXT NOT NULL,
      PRIMARY KEY (workspace,name,digest,profile_id),
      FOREIGN KEY (workspace,name,digest) REFERENCES tori_skill_content_v1(workspace,name,digest)
    );
  `);
  const head = db.prepare('SELECT revision FROM tori_skill_policy_v1 WHERE workspace=?');
  const bump = db.prepare('INSERT INTO tori_skill_policy_v1 VALUES (?,?) ON CONFLICT(workspace) DO UPDATE SET revision=excluded.revision');
  const exact = db.prepare('SELECT * FROM tori_skill_content_v1 WHERE workspace=? AND name=? AND digest=?');
  const insert = db.prepare('INSERT INTO tori_skill_content_v1 VALUES (?,?,?,?,?,?,?)');
  const exactMulti=db.prepare('SELECT references_json FROM tori_skill_bundle_references_v1 WHERE workspace=? AND name=? AND digest=?');
  const insertMulti=db.prepare('INSERT INTO tori_skill_bundle_references_v1 VALUES (?,?,?,?)');
  const selected = db.prepare('SELECT * FROM tori_skill_selection_v1 WHERE workspace=? AND name=?');
  const choose = db.prepare('INSERT INTO tori_skill_selection_v1 VALUES (?,?,?,?) ON CONFLICT(workspace,name) DO UPDATE SET digest=excluded.digest,enabled=excluded.enabled');
  const unselect = db.prepare('DELETE FROM tori_skill_selection_v1 WHERE workspace=? AND name=?');
  const forgetGrants = db.prepare('DELETE FROM tori_skill_assignment_v1 WHERE workspace=? AND name=?');
  const catalog = db.prepare(`
    SELECT c.*,s.enabled FROM tori_skill_selection_v1 s
    JOIN tori_skill_content_v1 c USING (workspace,name,digest) WHERE s.workspace=? ORDER BY s.name
  `);
  const versions = db.prepare('SELECT digest,source FROM tori_skill_content_v1 WHERE workspace=? AND name=? ORDER BY rowid');
  const assignments = db.prepare('SELECT profile_id FROM tori_skill_assignment_v1 WHERE workspace=? AND name=? AND digest=? ORDER BY profile_id');
  const grant = db.prepare('INSERT OR IGNORE INTO tori_skill_assignment_v1 VALUES (?,?,?,?)');
  const revoke = db.prepare('DELETE FROM tori_skill_assignment_v1 WHERE workspace=? AND name=? AND digest=? AND profile_id=?');
  const effective = db.prepare(`
    SELECT c.* FROM tori_skill_selection_v1 s JOIN tori_skill_content_v1 c USING (workspace,name,digest)
    JOIN tori_skill_assignment_v1 a USING (workspace,name,digest)
    WHERE s.workspace=? AND s.enabled=1 AND a.profile_id=? ORDER BY s.name
  `);
  const revision = () => Number(head.get(workspaceId)?.revision ?? 0);
  const transact = <T>(expectedRevision: number, change: () => { value: T; changed: boolean }): T => {
    db.exec('BEGIN IMMEDIATE');
    try {
      if (expectedRevision !== revision()) throw new SkillLibraryError('TORI_SKILL_POLICY_STALE');
      const { value, changed } = change();
      if (changed) {
        if (!Number.isSafeInteger(expectedRevision + 1)) throw new SkillLibraryError('TORI_SKILL_LIBRARY_UNAVAILABLE');
        bump.run(workspaceId, expectedRevision + 1);
      }
      db.exec('COMMIT');
      return value;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };
  function decode(row: NonNullable<ReturnType<typeof exact.get>>): SkillRevision {
    const multipart=exactMulti.get(workspaceId,row.name,row.digest);
    let references:unknown;
    if(multipart){
      try{references=JSON.parse(String(multipart.references_json));}
      catch{throw new SkillLibraryError('TORI_SKILL_LIBRARY_UNAVAILABLE');}
      if(!Array.isArray(references)||references.length<2||row.reference_path!==null||row.reference_text!==null)
        throw new SkillLibraryError('TORI_SKILL_LIBRARY_UNAVAILABLE');
    }
    const entry=previewSkillImport({skillMd:row.skill_md,
      ...(multipart?{references}:
        row.reference_path===null?{}:{reference:{path:row.reference_path,text:row.reference_text}}),
    },sourceType(row.source));
    if (entry.digest !== row.digest || entry.name !== row.name) throw new SkillLibraryError('TORI_SKILL_LIBRARY_UNAVAILABLE');
    return entry;
  }
  function requireRevision(name: string, digest: string) {
    const row = namePattern.test(name) && digestPattern.test(digest) && exact.get(workspaceId, name, digest);
    if (!row) throw new SkillLibraryError('TORI_SKILL_NOT_FOUND');
    return row;
  }

  return Object.freeze({
    workspaceId, revision,
    inspect: (name: string, digest: string) => decode(requireRevision(name, digest)),
    history: (name: string) => freeze(versions.all(workspaceId, name).map(row =>
      ({ digest: String(row.digest), source: sourceType(row.source) }))),
    list: () => freeze(catalog.all(workspaceId).map(row => {
      const name = String(row.name);
      const digest = String(row.digest);
      const { description, source } = decode(row);
      return { name, digest, description, source, enabled: row.enabled === 1,
        assignedProfiles: assignments.all(workspaceId, name, digest).map(entry => String(entry.profile_id)) };
    })),
    save(expectedRevision: number, bundle: unknown, source: SkillSource, reviewedDigest: string) {
      const candidate = previewSkillImport(bundle, source);
      if (reviewedDigest !== candidate.digest) return invalid();
      return transact(expectedRevision, () => {
        const old = exact.get(workspaceId, candidate.name, candidate.digest);
        const hadSelection = !!selected.get(workspaceId, candidate.name);
        const value = old ? decode(old) : candidate; // first provenance remains immutable
        if(!old){
          insert.run(workspaceId,candidate.name,candidate.digest,source,candidate.skillMd,
            candidate.reference?.path??null,candidate.reference?.text??null);
          if(candidate.references.length>1)insertMulti.run(workspaceId,candidate.name,candidate.digest,JSON.stringify(candidate.references));
        }
        if (!hadSelection) {
          // A previously removed name re-enters as disabled and unassigned.
          forgetGrants.run(workspaceId, candidate.name);
          choose.run(workspaceId, candidate.name, candidate.digest, 0);
        }
        return { value, changed: !old || !hadSelection };
      });
    },
    select(expectedRevision: number, name: string, digest: string) {
      transact(expectedRevision, () => {
        requireRevision(name, digest);
        const previous = selected.get(workspaceId, name);
        if (!previous) throw new SkillLibraryError('TORI_SKILL_NOT_FOUND');
        if (previous.digest === digest) return { value: undefined, changed: false };
        // Changing revision clears all old grants so rollback cannot silently restore them.
        forgetGrants.run(workspaceId, name);
        choose.run(workspaceId, name, digest, 0);
        return { value: undefined, changed: true };
      });
    },
    remove(expectedRevision: number, name: string, digest: string) {
      transact(expectedRevision, () => {
        if (selected.get(workspaceId, name)?.digest !== digest) throw new SkillLibraryError('TORI_SKILL_NOT_FOUND');
        // Removal drops active selection and authority, not immutable text or usage history.
        forgetGrants.run(workspaceId, name);
        unselect.run(workspaceId, name);
        return { value: undefined, changed: true };
      });
    },
    setEnabled(expectedRevision: number, name: string, digest: string, enabled: boolean) {
      transact(expectedRevision, () => {
        if (typeof enabled !== 'boolean') return invalid();
        const row = selected.get(workspaceId, name);
        if (row?.digest !== digest || !row) throw new SkillLibraryError('TORI_SKILL_NOT_FOUND');
        const flag = enabled ? 1 : 0;
        if (row.enabled === flag) return { value: undefined, changed: false };
        choose.run(workspaceId, name, digest, flag);
        return { value: undefined, changed: true };
      });
    },
    setAssignment(expectedRevision: number, name: string, digest: string, profileId: string, enabled: boolean) {
      transact(expectedRevision, () => {
        if (selected.get(workspaceId, name)?.digest !== digest) throw new SkillLibraryError('TORI_SKILL_NOT_FOUND');
        if (typeof profileId !== 'string' || !profileId.trim() || typeof enabled !== 'boolean') return invalid();
        const result = (enabled ? grant : revoke).run(workspaceId, name, digest, profileId);
        return { value: undefined, changed: !!result.changes };
      });
    },
    snapshot(profileId: string) {
      return freeze(effective.all(workspaceId, profileId).map(row => {
        const entry = decode(row);
        return { name: entry.name, description: entry.description, instructions: entry.instructions,
          extensionId: 'tori.owner-skill-library', revision: entry.digest,
          ...(entry.references.length?{references:Object.fromEntries(entry.references.map(({path,text})=>[path,text]))}:{}) };
      }));
    },
  });
}

export const skillHelperNames = Object.freeze(['search_skills', 'load_skill', 'skill_read'] as const);
export type SkillHelper = typeof skillHelperNames[number];
const scopeKeys = ['workspaceId', 'actorId', 'threadId', 'turnId', 'agentProfileVersion', 'activationVersion'] as const;

/** Ordinary host must capture this from the admitted turn, not user/model
 * arguments. Helper authority is mandatory and independent from skill grants.
 * The installed adapter owns search/load/reference execution and checks again
 * at every step. This port cannot grant or invoke any ordinary tool. */
export function skillPolicyForTurn(library: SkillLibrary, binding: Readonly<{
  scope: GovernedSkillScope; profileId: string;
  stillCurrent(): boolean | Promise<boolean>;
  allowsHelper(helper: SkillHelper): boolean | Promise<boolean>;
}>): GovernedSkillPolicy {
  const scope = Object.freeze({ ...binding.scope });
  const profileId = binding.profileId;
  const revision = library.revision();
  let invalidated = false;
  const stillCurrent = async () => {
    if (invalidated) return false;
    try {
      if (library.revision() === revision && await binding.stillCurrent() &&
          (await Promise.all(skillHelperNames.map(helper => binding.allowsHelper(helper)))).every(value => value === true) &&
          await binding.stillCurrent() && !invalidated && library.revision() === revision) return true;
    } catch { /* fail closed */ }
    invalidated = true;
    return false;
  };
  return Object.freeze({
    workspaceId: library.workspaceId,
    async admit(request: GovernedSkillScope) {
      if (scope.workspaceId !== library.workspaceId ||
          scopeKeys.some(key => !scope[key] || scope[key] !== request[key]) ||
          !await stillCurrent()) return;
      try {
        const skills = library.snapshot(profileId);
        if (skills.length && await stillCurrent()) return Object.freeze({ scope, skills, stillCurrent });
      } catch {
        invalidated = true;
      }
    },
  });
}
