from pathlib import Path
from urllib.parse import urlsplit
import json,os,subprocess,tempfile
from playwright.sync_api import expect,sync_playwright

root=Path(__file__).resolve().parents[2]
app=root
with tempfile.TemporaryDirectory(prefix='fictional-context-browser-') as d, sync_playwright() as p:
    tmp=Path(d)
    (tmp/'workspace').mkdir(mode=0o700)
    v=tmp/'fixture.key';v.write_bytes(os.urandom(32));v.chmod(0o600)
    fixture=tmp/'fixture.json';report=tmp/'report.json'
    fixture.write_text(json.dumps({'settings':{'workspaceDirectory':str(tmp/'workspace'),
        'assetsDirectory':str(app/'var/browser-build'),'vaultKeyFile':str(v)},'report':str(report),'pdfMode':True}))
    with tempfile.TemporaryFile() as errs:
        host=subprocess.Popen(['node','--disable-warning=ExperimentalWarning','test/host/stage04-context-browser-fixture.mts',str(fixture)],
            cwd=app,stdout=subprocess.PIPE,stderr=errs,text=True)
        browser=None
        try:
            start=host.stdout.readline()
            if not start:
                errs.seek(0);raise RuntimeError(errs.read().decode()[-2300:])
            config=json.loads(start);name,value=config['cookie'].split('=',1)
            browser=p.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'],args=['--no-sandbox'])
            page=browser.new_page(viewport={'width':1280,'height':900})
            page.set_default_timeout(9000)
            page.context.add_cookies([{'url':config['origin'],'name':name,'value':value,'httpOnly':True,'sameSite':'Strict'}])
            page.route('**/*',lambda route:route.continue_() if urlsplit(route.request.url).hostname=='127.0.0.1' else route.abort())
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.goto(config['origin'],wait_until='domcontentloaded')
            def send(text,i):
                page.get_by_role('textbox',name='Message',exact=True).fill(text)
                page.get_by_role('button',name='Send',exact=True).click()
                expect(page.get_by_text('Fictional PDF browser reply '+str(i)+'.',exact=True)).to_be_visible()
            pdf=b'%PDF-1.4\n'
            objects=[b'<< /Type /Catalog /Pages 2 0 R >>',b'<< /Type /Pages /Count 1 /Kids [3 0 R] >>',b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] >>']
            offsets=[]
            for i, content in enumerate(objects,1):
                offsets.append(len(pdf))
                pdf+=f'{i} 0 obj\n'.encode()+content+b'\nendobj\n'
            xref=len(pdf)
            pdf+=b'xref\n0 4\n0000000000 65535 f \n'+b''.join(f'{o:010d} 00000 n \n'.encode() for o in offsets)
            pdf+=b'trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n'+str(xref).encode()+b'\n%%EOF\n'
            page.get_by_role('button',name='Open conversation files').click()
            dialog=page.get_by_role('dialog',name='Conversation files')
            dialog.get_by_label('Upload PDF').set_input_files(dict(name='Fictional.pdf',mimeType='application/pdf',buffer=pdf))
            dialog.get_by_role('checkbox',name='Send Fictional.pdf to OpenAI for the next reply only',exact=True).check()
            dialog.get_by_role('button',name='Done').click()
            send('Read this one selected document.',1)
            expect(page.get_by_role('button',name='Clear file selection')).to_have_count(0)
            send('Plain reply without a document.',2)
            attachment=page.get_by_role('link',name='Download recorded revision of Fictional.pdf',exact=True)
            expect(attachment).to_be_visible()
            with page.expect_download() as action:
                attachment.click()
            downloaded=action.value
            assert downloaded.suggested_filename=='Fictional.pdf'
            assert downloaded.path().read_bytes()==pdf
            assert json.loads(report.read_text())==[{"file":False,"note":False,"pdf":True},{"file":False,"note":False}]
            assert not errors,errors
            print('PASS stock Chromium: local PDF upload, explicit one-reply selection, exact OpenAI Responses with no storage requested, no next-reply PDF, and exact recorded PDF download.')
        finally:
            if browser:browser.close()
            host.terminate()
            try:host.wait(timeout=8)
            except subprocess.TimeoutExpired:host.kill();host.wait()
