"""Private fixture only. Apply to clean disposable old 3834a9e source."""
from pathlib import Path
import subprocess,sys
root=Path(sys.argv[1]).resolve()
def git(*args): return subprocess.check_output(['git','-C',str(root),*args],text=True).strip()
if git('rev-parse','HEAD')!='3834a9e4fcbbddf8735d827e45c17752a6b422a9' or git('status','--porcelain'):
    raise SystemExit('exact clean old source required')
local=root/'src/host/local-http.ts'
module=local.with_name('private-approve-only-qualification.ts')
if module.exists(): raise SystemExit('module exists')
s=local.read_text()
points={
"import {stage02Endpoint} from '../browser/stage02-port.ts';":"""import {stage02Endpoint} from '../browser/stage02-port.ts';
import {qualificationPath,parseQualification,hasQualification,type QualificationPort} from './private-approve-only-qualification.ts';""",
"  stage02?:Stage02Port;":"""  stage02?:Stage02Port;
  // Test composition only. No ordinary launcher supplies this capability.
  privateQualification?:QualificationPort;""",
"    if(raw===stage02Endpoint){":"""    if(raw===qualificationPath){
      const approval=options.privateQualification;
      if(!hasQualification(approval)){respond(res,404,{error:'NOT_FOUND'});return;}
      if(req.method!=='POST'){res.setHeader('Allow','POST');respond(res,405,{error:'INVALID_METHOD'});return;}
      if(req.headers.origin!==origin){respond(res,403,{error:'INVALID_ORIGIN'});return;}
      if(!/^application\\/json(?:\\s*;\\s*charset=utf-8)?$/i.test(req.headers['content-type']??'')){
        respond(res,415,{error:'JSON_REQUIRED'});return;
      }
      const parsed=await readJson(req,512);
      if(parsed.kind==='too-large'){res.setHeader('Connection','close');respond(res,413,{error:'BODY_TOO_LARGE'});return;}
      const input=parsed.kind==='valid'&&parseQualification(parsed.value);
      if(!input){respond(res,400,{error:'INVALID'});return;}
      const token=supplied[0]?.slice(cookieName.length+1);
      const stillOwner=(workspacePort:object)=>workspacePort===port&&token!==undefined&&!closed&&
        session.expires>Date.now()&&sessions.get(token)===session;
      if(!stillOwner(port)){respond(res,401,{error:'LOCAL_SESSION_REQUIRED'});return;}
      try{
        await approval.approveOnly(input,stillOwner);
        if(!stillOwner(port)){respond(res,401,{error:'LOCAL_SESSION_REQUIRED'});return;}
        respond(res,200,{status:'approved-not-installed'});
      }catch{respond(res,409,{error:'MIGRATION_APPROVAL_NOT_CONFIRMED'});}
      return;
    }
    if(raw===stage02Endpoint){""",
}
for k,v in points.items():
    if s.count(k)!=1: raise SystemExit('old source anchor mismatch')
    s=s.replace(k,v)
module.write_text(Path(__file__).with_name('private-approve-only-qualification.ts').read_text())
local.write_text(s)
