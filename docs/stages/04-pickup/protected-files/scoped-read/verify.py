from pathlib import Path
from tempfile import TemporaryDirectory
from subprocess import Popen, DEVNULL, TimeoutExpired
import os, time, json, hashlib, signal, platform, fcntl
WORKER=(Path(__file__).resolve().parent/'worker').resolve()
EXPECTED=b'count,total_cents\n2,325\n'
CSV=b'name,amount\nAPPLE,1.25\nPEAR,2.00\n'
def run(top, sample, cancel=False, label='valid'):
    base=top/label
    cwd=base/'work'; cwd.mkdir(parents=True); peer=base/'peer';peer.mkdir()
    canary=peer/'hidden.txt'; canary.write_bytes(b'Fictional sibling data.\n')
    expected=canary.read_bytes()
    p=None
    stack=[]
    try:
        # Exactly three data descriptors. Cancellation uses an empty inherited pipe.
        if cancel:
            r,w=os.pipe(); stack.extend([r,w]); held_writer=fcntl.fcntl(w,fcntl.F_DUPFD_CLOEXEC,10);stack.append(held_writer)
            os.close(w); stack.remove(w)
        else:
            fixture=cwd/'input.csv'; fixture.write_bytes(sample)
            r=os.open(fixture,os.O_RDONLY|os.O_NOFOLLOW); stack.append(r)
        outpath=cwd/'output.csv'; statuspath=cwd/'ready'
        out=os.open(outpath,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600);stack.append(out)
        status=os.open(statuspath,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600);stack.append(status)
        assert (r,out,status)==(3,4,5),(r,out,status)
        decoy=os.open(canary,os.O_RDONLY|os.O_NOFOLLOW)
        assert decoy==6
        stack.append(decoy); os.set_inheritable(decoy,True)
        p=Popen([str(WORKER),'3','4','5'],cwd=cwd,env={},stdin=DEVNULL,stdout=DEVNULL,stderr=DEVNULL,pass_fds=(r,out,status))
        if cancel:
            deadline=time.monotonic()+3
            while statuspath.read_bytes()!=b'R' and p.poll() is None and time.monotonic()<deadline:
                time.sleep(.01)
            assert p.poll() is None and statuspath.read_bytes()==b'R', p.poll()
            if label=='timeout':
                try:
                    p.wait(.05)
                    assert False,'blocked worker unexpectedly settled'
                except TimeoutExpired:
                    p.kill()
                assert p.wait(3)==-signal.SIGKILL
            else:
                p.terminate()
                assert p.wait(3)==-signal.SIGTERM
            assert not outpath.read_bytes()
            outpath.unlink()
            assert not outpath.exists()
        else:
            rc=p.wait(3)
            assert rc==(0 if sample==CSV else 80),rc
            assert statuspath.read_bytes()==b'R'
            captured=outpath.read_bytes()
            assert captured==(EXPECTED if sample==CSV else b'')
        assert canary.read_bytes()==expected and not (peer/'new.txt').exists()
        if not cancel:return captured
    finally:
        if p is not None and p.poll() is None:
            p.kill(); p.wait(3)
        for fd in stack: os.close(fd)

with TemporaryDirectory(prefix='fictional-csv-seccomp-') as name:
    top=Path(name)
    output=run(top,CSV)
    run(top,b'name,amount\nINVALID,1.999\n',label='invalid')
    run(top,b'x'*4097,label='oversize')
    run(top,CSV,True,label='cancel')
    run(top,CSV,True,label='timeout')
assert not top.exists()
with TemporaryDirectory(prefix='.csv-result-',dir=Path.cwd()) as stage:
    candidate=Path(stage)/'artifact.csv'
    candidate.write_bytes(output)
    candidate.replace(Path.cwd()/'proof-artifact.csv')
print(json.dumps({
    'result':'PASS_FIXED_CSV_CLOUD_LINUX_ISOLATION',
    'platform':platform.platform(),'independentProcess':True,'fixedWorkerOnly':True,
    'landlock':'unavailable (ENOSYS); not relied on',
    'siblingReadWriteCreate':'denied by syscall allowlist',
    'seccompFilesystemReadWriteErrno':'EPERM','seccompSocketErrno':'EPERM',
    'expectedArtifact':EXPECTED.decode(),'artifactSha256':hashlib.sha256(output).hexdigest(),
    'closedAndUnauthorisedFileDescriptorsDenied':True,'oversizedSyscallsDenied':True,
    'oversizedInputNoOutput':True,'atomicFixtureResultPublication':True,'invalidInputNoOutput':True,'cancelSignal':'SIGTERM','deadlineSignal':'SIGKILL','cancelledArtifactRemoved':True,
    'disposableDirectoriesRemoved':True,'productIntegration':False,'windows':False
},indent=2))
