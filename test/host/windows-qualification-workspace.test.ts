import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,dirname,join} from 'node:path';
import test from 'node:test';
import {openWindowsQualificationWorkspace} from '../../src/host/windows-qualification-workspace.ts';

test('qualification can reopen the same Windows-protected workspace key and fails closed on damaged state',
  {skip:process.platform!=='win32'},()=>{
  const temp=realpathSync(tmpdir());
  const base=mkdtempSync(join(temp,'tori-windows-protected-test-'));
  try{
    const a=openWindowsQualificationWorkspace(base,'qa-workspace');
    const sealed=join(a.directory,'workspace-key.dpapi');
    const b=openWindowsQualificationWorkspace(base,'qa-workspace');
    try{
      assert.equal(a.directory,b.directory);
      assert.deepEqual(a.key,b.key);
      assert.equal(a.key.length,32);
      assert.ok(existsSync(sealed));
      assert.equal(readFileSync(sealed).includes(a.key),false);
      writeFileSync(sealed,Buffer.from('damaged'));
      assert.throws(()=>openWindowsQualificationWorkspace(base,'qa-workspace'),/TORI_RESTART_WORKSPACE_UNAVAILABLE/);
      rmSync(sealed);
      writeFileSync(join(a.directory,'workspace-state.fixture'),'existing state');
      assert.throws(()=>openWindowsQualificationWorkspace(base,'qa-workspace'),/TORI_RESTART_WORKSPACE_UNAVAILABLE/);
      assert.equal(existsSync(sealed),false);
    }finally{a.key.fill(0);b.key.fill(0);}
  }finally{
    const resolved=realpathSync(base);
    if(dirname(resolved)===temp&&basename(resolved).startsWith('tori-windows-protected-test-'))
      rmSync(resolved,{recursive:true,force:true});
  }
});
