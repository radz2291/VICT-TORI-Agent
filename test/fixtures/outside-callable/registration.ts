import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import type {TrustedWorkspaceExtension} from '../../../src/extensions/ui-contract.ts';

export const outsideRushesChecklist:TrustedWorkspaceExtension={
  directory:fileURLToPath(new URL('./',import.meta.url)),
  implementationDigest:'sha256:'+createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex'),
  title:'Rushes checklist',description:'Check what to do before organizing fictional rushes.',
  staticRead:{actionId:'outside.rushes.read-checklist',description:'Read the fixed checklist for fictional Harbor Lights rushes.',
    profiles:['tori','tori.reviewer'],checklist:['Harbor Lights: verify both copies of camera originals.','Organize clips by day and camera.']},
};
