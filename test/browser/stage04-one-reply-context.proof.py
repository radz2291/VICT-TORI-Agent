from pathlib import Path
from urllib.parse import urlsplit
import json,os,struct,subprocess,tempfile,zlib
from playwright.sync_api import expect,sync_playwright

root=Path(__file__).resolve().parents[2]
app=root
with tempfile.TemporaryDirectory(prefix='fictional-context-browser-') as d, sync_playwright() as p:
    tmp=Path(d)
    (tmp/'workspace').mkdir(mode=0o700)
    v=tmp/'fixture.key';v.write_bytes(os.urandom(32));v.chmod(0o600)
    fixture=tmp/'fixture.json';report=tmp/'report.json'
    fixture.write_text(json.dumps({'settings':{'workspaceDirectory':str(tmp/'workspace'),
        'assetsDirectory':str(app/'var/browser-build'),'vaultKeyFile':str(v)},'report':str(report)}))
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
                expect(page.get_by_text('Fictional browser reply '+str(i)+'.',exact=True)).to_be_visible()
            page.get_by_role('button',name='Open conversation files').click()
            dialog=page.get_by_role('dialog',name='Conversation files')
            dialog.get_by_label('Upload a UTF-8 .txt, .md or .csv file').set_input_files(dict(
                name='Continuity.txt',mimeType='text/plain',buffer=b'Browser fictional file 45.'))
            dialog.get_by_role('checkbox',name='Attach Continuity.txt to next reply').check()
            dialog.get_by_role('button',name='Done').click()
            expect(page.get_by_text('Next reply only:',exact=False)).to_be_visible()
            send('Read the exact file I selected.',1)
            expect(page.get_by_role('button',name='Clear file selection')).to_have_count(0)
            page.get_by_role('button',name='Settings',exact=True).click()
            page.get_by_role('tab',name='Knowledge & memory').click()
            page.get_by_role('button',name='Turn on local working memory').click()
            page.get_by_label('Local working-memory note').fill('Browser fictional note 91.')
            page.get_by_role('button',name='Save note').click()
            expect(page.get_by_role('status').filter(has_text='Local note saved.')).to_be_visible()
            page.get_by_role('button',name='Back to chat').click()
            choice=page.get_by_role('checkbox',name='Share my local note for this reply only')
            expect(choice).not_to_be_checked()
            send('Plain reply with the note saved locally.',2)
            choice.check()
            send('Use my selected note for this reply.',3)
            expect(choice).not_to_be_checked()
            send('Plain reply after that note.',4)
            assert json.loads(report.read_text())==[{"file":True,"note":False},{"file":False,"note":False},
                {"file":False,"note":True},{"file":False,"note":False}]
            page.get_by_role('button',name='Settings',exact=True).click()
            page.get_by_role('tab',name='Skills',exact=True).click()
            skills=page.get_by_role('region',name='Local skill inventory')
            skills.get_by_label('SKILL.md text').fill('---\nname: browser-camera\ndescription: Prepare a fictional camera setup.\n---\nFind the framing.\n')
            skills.get_by_label('Choose Markdown or text references').set_input_files(
                dict(name='framing.md',mimeType='text/markdown',buffer=b'Fictional framing reference.'))
            skills.get_by_role('button',name='Review bundle').click()
            skills.get_by_role('button',name='Save reviewed bundle locally').click()
            skills.get_by_role('button',name='Enable browser-camera',exact=True).click()
            skills.get_by_role('button',name='Assign Tori for browser-camera',exact=True).click()
            expect(skills.get_by_role('button',name='Revoke Tori for browser-camera',exact=True)).to_be_visible()
            expect(skills.get_by_role('button',name='Assign Reviewer for browser-camera',exact=True)).to_be_visible()
            page.get_by_role('tab',name='Tools',exact=True).click()
            tools=page.get_by_role('region',name='Tool permissions')
            grant=tools.get_by_role('button',name='Grant Search skills to Tori',exact=True)
            expect(grant).to_be_enabled()
            grant.click()
            tools.get_by_role('button',name='Revoke Search skills from Tori',exact=True).click()
            expect(grant).to_be_enabled()
            page.get_by_role('tab',name='Skills',exact=True).click()
            skills.get_by_role('button',name='Revoke Tori for browser-camera',exact=True).click()
            expect(skills.get_by_role('button',name='Assign Tori for browser-camera',exact=True)).to_be_visible()
            assert len(json.loads(report.read_text()))==4
            page.get_by_role('button',name='Back to chat').click()
            attachment=page.get_by_role('link',name='Download recorded revision of Continuity.txt',exact=True)
            expect(attachment).to_be_visible()
            page.get_by_role('button',name='Edit message',exact=True).first.click()
            page.get_by_role('textbox',name='Edit message',exact=True).fill('Edit the first message without reusing its file.')
            page.get_by_role('button',name='Save',exact=True).click()
            expect(page.get_by_text('Fictional browser reply 5.',exact=True)).to_be_visible()
            expect(attachment).to_have_count(0)
            page.get_by_role('button',name='Previous version',exact=True).first.click()
            expect(attachment).to_be_visible()
            with page.expect_download() as action:
                attachment.click()
            downloaded=action.value
            assert downloaded.suggested_filename=='Continuity.txt'
            assert downloaded.path().read_bytes()==b'Browser fictional file 45.'
            assert json.loads(report.read_text())[-1]=={"file":False,"note":False}
            assert len(json.loads(report.read_text()))==5
            def chunk(kind,data):
                return struct.pack('>I',len(data))+kind+data+struct.pack('>I',zlib.crc32(kind+data))
            png=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',1,1,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(b'\x00\x19\x54\x73\xff'))+chunk(b'IEND',b'')
            page.get_by_role('button',name='Open conversation files').click()
            dialog=page.get_by_role('dialog',name='Conversation files')
            dialog.get_by_label('Upload PNG').set_input_files(dict(name='Fictional.png',mimeType='image/png',buffer=png))
            dialog.get_by_role('checkbox',name='Share Fictional.png for next reply',exact=True).check()
            dialog.get_by_role('button',name='Done').click()
            send('Use the one selected PNG.',6)
            expect(page.get_by_role('button',name='Clear file selection')).to_have_count(0)
            send('No image this time.',7)
            attachment=page.get_by_role('link',name='Download recorded revision of Fictional.png',exact=True)
            expect(attachment).to_be_visible()
            with page.expect_download() as action:
                attachment.click()
            downloaded=action.value
            assert downloaded.suggested_filename=='Fictional.png'
            assert downloaded.path().read_bytes()==png
            assert json.loads(report.read_text())[-2:]==[{"file":False,"note":False,"png":True},{"file":False,"note":False}]
            csv=b'item,quantity\nFictionalCSV-2026,7\n'
            page.get_by_role('button',name='Open conversation files').click()
            dialog.get_by_label('Upload a UTF-8 .txt, .md or .csv file').set_input_files(
                dict(name='Rushes.csv',mimeType='text/csv',buffer=csv))
            dialog.get_by_role('checkbox',name='Attach Rushes.csv to next reply').check()
            dialog.get_by_role('button',name='Done').click()
            page.get_by_role('button',name='Clear file selection').click()
            send('A reply after clearing the draft CSV.',8)
            page.get_by_role('button',name='Open conversation files').click()
            dialog.get_by_role('checkbox',name='Attach Rushes.csv to next reply').check()
            dialog.get_by_role('button',name='Done').click()
            send('Use the explicitly selected data table.',9)
            page.reload(wait_until='domcontentloaded')
            csv_record=page.get_by_role('link',name='Download recorded revision of Rushes.csv',exact=True)
            expect(csv_record).to_be_visible()
            with page.expect_download() as action:
                csv_record.click()
            assert action.value.path().read_bytes()==csv
            send('A plain reply after reopening.',10)
            assert json.loads(report.read_text())[-3:]==[
                {"file":False,"note":False},{"file":False,"note":False,"csv":True},{"file":False,"note":False}]
            assert not errors,errors
            print('PASS stock Chromium: text, CSV, PNG and note one-reply consent; independent skill/helper settings; first-message branch and exact old and PNG download.')
        finally:
            if browser:browser.close()
            host.terminate()
            try:host.wait(timeout=8)
            except subprocess.TimeoutExpired:host.kill();host.wait()
