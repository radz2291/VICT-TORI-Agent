import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import type {TrustedWorkspaceExtension} from '../../../src/extensions/ui-contract.ts';

// Available only when a reviewer statically imports this fixture in a disposable stable packed app.
export const fixedMcpReviewedPilot:TrustedWorkspaceExtension={
  directory:fileURLToPath(new URL('./',import.meta.url)),
  implementationDigest:'sha256:'+createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex'),
  title:'Fictional MCP read',description:'Read one fictional marker from an approved host-owned fixed connection.',
  staticRead:{actionId:'tori.mcp-fictional-reviewed-pilot.read-checklist',description:'Check the single fictional local status marker.',
    profiles:['tori','tori.reviewer'],checklist:['fixture-only']},
};
