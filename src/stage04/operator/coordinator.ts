import {DatabaseSync} from 'node:sqlite';
import type {TrustedWorkspaceExtension} from '../../extensions/ui-contract.ts';
import type {Candidate,Reference,Stage04OperatorOptions,Stage04Review} from './index.ts';
import type {Stage04OwnerReviewView} from './owner-port.ts';

export type Stage04SelectedMaterial=Readonly<{
  snapshot:Candidate['snapshot'];
  /** Resolve only checked immutable bytes; adapter implemented by trusted host. */
  definition?:TrustedWorkspaceExtension;
  /** Exact offered directory package fingerprint, bound below into approval. */
  packageDigest?:string;
  /** Rollback reuses an existing published and resolvable package selection. */
  targetRelease?:string;
}>;
export type Stage04ActivationInput=Readonly<{
  occupantKey:string;
  approvalValidityMs:number;
  readMaterial(reference:Reference):Promise<Stage04SelectedMaterial|undefined>;
  readEvidence:Stage04OperatorOptions['readEvidence'];
  readAuthority:Stage04OperatorOptions['readAuthority'];
  /** Trusted boot resolver for previously selected bytes; no adapter eval. */
  restoreDefinitions?():Promise<readonly TrustedWorkspaceExtension[]>;
}>;
type OwnerReceipt=Readonly<{review:Stage04Review;view:Stage04OwnerReviewView}>;
export function openStage04ReviewLedger(file:string,occupantKey:string){
  const db=new DatabaseSync(file);
  db.exec(`CREATE TABLE IF NOT EXISTS stage04_owner_review (
    sequence INTEGER PRIMARY KEY, occupant TEXT NOT NULL, id TEXT NOT NULL UNIQUE, payload TEXT NOT NULL
  )`);
  const insert=db.prepare('INSERT INTO stage04_owner_review(occupant,id,payload) VALUES (?,?,?)');
  const all=db.prepare('SELECT payload FROM stage04_owner_review WHERE occupant=? ORDER BY sequence DESC');
  const get=db.prepare('SELECT payload FROM stage04_owner_review WHERE occupant=? AND id=?');
  const read=(row:unknown)=>row?JSON.parse((row as {payload:string}).payload) as OwnerReceipt:undefined;
  return {
    create(row:OwnerReceipt){insert.run(occupantKey,row.review.id,JSON.stringify(row));},
    list():readonly OwnerReceipt[]{return all.all(occupantKey).map(row=>read(row)!);},
    get(id:string){return read(get.get(occupantKey,id));},
    close(){db.close();},
  };
}
