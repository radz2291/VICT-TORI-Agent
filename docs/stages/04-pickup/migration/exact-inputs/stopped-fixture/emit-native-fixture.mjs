import {readFileSync,writeFileSync,mkdirSync,existsSync,symlinkSync,copyFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
// Retained native donor only, no source mutation. Inject a private method beside the closure
// that already implements the authentic VICT selection CAS.
const [donor,output]=process.argv.slice(2).map(p=>resolve(p));
if(existsSync(output))throw Error('new output required');
const from=join(donor,'packages/store-sqlite/dist');
const adapter=readFileSync(join(from,'agent-control-adapter.js'),'utf8');
const anchors=['const control = {','releaseOccurrenceGuard: true,','function selectReleaseInTransaction(command) {'];
for (const a of anchors) if(adapter.split(a).length!==2)throw Error('unexpected native adapter closure');
const bound=adapter.replace(anchors[2],`const reviewedInstallerPermit=Symbol('fixture-only reviewed native transaction');
  function selectReleaseInTransaction(command, permit) {
    const reviewedTarget=db.prepare('SELECT id FROM reviewed_attempt_fixture WHERE app=? AND target_release=?')
      .get(command.applicationId,command.releaseVersion);
    if(reviewedTarget&&permit!==reviewedInstallerPermit)throw Error('REVIEWED_INSTALL_LEGACY_SELECTION_FORBIDDEN');
  `).replace(anchors[1],anchors[1]+`
  installReviewedFixture(request,lease,installer,ticket,now){
    return inTransaction(db,()=>dedicatedNativeInstall(db,(command)=>selectReleaseInTransaction(command,reviewedInstallerPermit),request,lease,installer,ticket,now));
  },`);
mkdirSync(output,{recursive:true});
writeFileSync(join(output,'package.json'),'{"type":"module","private":true}');
symlinkSync(join(donor,'node_modules'),join(output,'node_modules'),'dir');
writeFileSync(join(output,'agent-control-adapter.js'),"import {dedicatedNativeInstall} from './stopped-installer.mjs';\n"+bound);
for(const f of ['driver.js','migrations.js'])copyFileSync(join(from,f),join(output,f));
copyFileSync(new URL('./stopped-installer.mjs',import.meta.url),join(output,'stopped-installer.mjs'));
