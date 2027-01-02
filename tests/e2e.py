import os, subprocess, tempfile, time, re, shutil, json, urllib.request,sys
from playwright.sync_api import sync_playwright
from pathlib import Path
with tempfile.TemporaryDirectory() as d,sync_playwright() as pw:
 env={k:v for k,v in os.environ.items() if not k.startswith(('FEEX','VIBED','FIREBASE','DATABASE','REDIS','SMTP'))}
 env.update(FEEX_DATA_DIR=str(Path(d)/'db'),PORT='3097')
 env.update(NODE_ENV='test',FEEX_TEST_ROLES='true')
 if os.getenv("TEST_REDIS_PORT"):env["FEEX_REDIS_PORT"]=os.environ["TEST_REDIS_PORT"]
 url='http://127.0.0.1:3097'
 def boot():
  global proc
  proc=subprocess.Popen(['node','--import','tsx','apps/api/server.ts'],env=env,stdout=subprocess.PIPE,text=True)
  keys=[]
  for line in proc.stdout:
   if ' code:' in line:keys.append(line.strip().split()[-1])
   if url in line:return keys
  raise RuntimeError('startup failed')
 def login(code,w):
  p=b.new_page(viewport={'width':w,'height':840})
  p.set_default_timeout(15000)
  p.on('pageerror',lambda e:print('page error',e))
  assert p.request.post(url+'/api/v1/workspace/login',data={'code':code}).status==200
  p.goto(url+'/workspace',wait_until='domcontentloaded')
  return p
 def click(p,t): p.get_by_text(t,exact=True).first.click()
 def see(p,t): p.get_by_text(t,exact=True).first.wait_for()
 def check(p):
  assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
 try:
  keys=boot()
  b=pw.chromium.launch(executable_path=os.getenv('CHROME'),args=['--disable-gpu'])
  c=login(keys[0],1280)
  click(c,'Create virtual card');click(c,'Freeze card');click(c,'Unfreeze card')
  click(c,'Get quote');click(c,'Simulate payment');see(c,'Demo funded')
  print('PASS issue freeze unfreeze quote pay')
  click(c,'Get quote');click(c,'Simulate short payment');see(c,'Recovery · Open')
  check(c)
  for width in (320,390,768,1280):
   c.set_viewport_size({'width':width,'height':850})
   check(c)
   if os.getenv('FEEX_CHECK_LAYOUT') and width in (390,1280): c.screenshot(path=f'.feex-data-payments-{width}.png')
  with c.expect_download() as dl:click(c,'Download demo journal')
  assert 'Customer payable,10250' in dl.value.path().read_text()
  see(c,'A payment needs review.');print('PASS alert worker')
  print('PASS underpayment and journal')
  import uuid
  def cmd(page,body,key):
   base=url+'/api/v1/workspace/'
   version=page.request.get(base+'state').json()['version']
   return page.request.post(base+'command',data=body,headers={'If-Match':str(version),'Idempotency-Key':key})
  r=login(keys[1],390)
  r.get_by_label('Case status').select_option('Open')
  r.get_by_label('Evidence outcome').select_option('No credit check')
  see(r,'1 of 1 cases');check(r)
  payments=c.request.get(url+'/api/v1/workspace/payments').json()
  short=next(p for p in payments if p.get('caseState')=='Open')
  proposal={'action':'proposeReturn','id':short['id']}
  assert cmd(r,proposal,str(uuid.uuid4())).status==409
  click(r,'Start review');see(c,'Recovery · Investigating');check(r)
  see(r,'No cases match these filters.')
  click(r,'Clear filters');see(r,'Recovery · Investigating')
  click(r,'Payment evidence');see(r,'Payment quote created');see(r,'Review started')
  r.get_by_label('Add a reviewer note').fill('Compare the received and quoted amounts.')
  click(r,'Save note');see(r,'Compare the received and quoted amounts.')
  r.reload();see(r,'Recovery · Investigating')
  click(r,'Payment evidence');see(r,'Compare the received and quoted amounts.')
  note_cmd={'action':'reviewNote','id':short['id'],'note':'Keep as reviewer-only evidence.'}
  note_key=str(uuid.uuid4())
  assert cmd(r,note_cmd,note_key).status==200
  assert cmd(r,note_cmd,note_key).json()=={'repeat':True}
  evidence_url=url+'/api/v1/workspace/payments/'+short['id']+'/evidence'
  assert len(r.request.get(evidence_url).json()['notes'])==2
  assert c.request.get(evidence_url).json()['notes']==[]
  assert cmd(c,note_cmd,str(uuid.uuid4())).status==403
  check(r)
  assert cmd(c,proposal,str(uuid.uuid4())).status==403
  assert cmd(r,{**proposal,'amount':999},str(uuid.uuid4())).status==400
  click(r,'Propose return of 102.50 USDC');see(c,'Recovery · Awaiting approval')
  assert cmd(r,proposal,str(uuid.uuid4())).status==409
  with c.expect_download() as dl:click(c,'Download case summary')
  summary=json.loads(dl.value.path().read_text())
  assert summary['paymentId']==short['id'] and summary['mode']=='DEMO_FIXTURE'
  assert summary['returnProposal']['amountAtomic']==summary['receivedUsdcAtomic']==102500000
  assert summary['caseState']=='Awaiting approval' and summary['status']=='Short payment'
  assert 'notes' not in summary
  check(r)
  print('PASS proposal permissions, amount, state transitions and export')
  a=login(keys[2],390)
  close={'action':'closeDemo','id':short['id']}
  assert cmd(c,close,str(uuid.uuid4())).status==403
  assert cmd(r,close,str(uuid.uuid4())).status==403
  assert cmd(a,proposal,str(uuid.uuid4())).status==403
  assert cmd(a,note_cmd,str(uuid.uuid4())).status==403
  assert a.request.get(evidence_url).json()['notes']==[]
  click(a,'Approve simulated return');see(c,'Recovery · Closed in demo')
  assert cmd(a,close,str(uuid.uuid4())).status==409
  click(c,'Cases');see(c,'Recovery · Closed in demo')
  assert c.get_by_text('Demo funded',exact=True).count()==0
  with c.expect_download() as dl:click(c,'Download demo journal')
  assert dl.value.path().read_text().count('Customer payable,Demo clearing,10250')==1
  check(a);a.close()
  print('PASS reviewer, independent demo approval, journal reversal and SSE')
  assert r.request.get(url+'/api/v1/workspace/renewals.ics').status==403
  assert r.request.get(url+'/api/v1/workspace/receipts').status==403
  assert 'renewals' not in r.request.get(url+'/api/v1/workspace/state').json()
  assert cmd(r,{'action':'issue'},str(uuid.uuid4())).status==403
  r.close()
  click(c,'Developer');click(c,'Create key');c.wait_for_selector('output:not(:empty)')
  c.context.grant_permissions(['clipboard-read','clipboard-write'],origin=url)
  for shell in ('PowerShell','cURL'):
   c.get_by_label('Terminal').select_option(label=shell)
   click(c,'Copy request');see(c,'Request copied')
   example=c.evaluate('navigator.clipboard.readText()')
   assert url+'/api/v1/workspace/payments' in example and 'FEEX_READ_KEY' in example
   assert c.inner_text('output') not in example
  click(c,'Payments API reference');see(c,'total, received');check(c)
  headers={'Authorization':'Bearer '+c.inner_text('output')}
  click(c,'Test GET payments');see(c,'200 OK · Up to five results')
  endpoint=url+'/api/v1/workspace/payments'
  subprocess.run(["node","--import","tsx","tests/sdk.ts"],env={**env,"FEEX_READ_KEY":headers["Authorization"][7:],"FEEX_URL":url},check=True)
  agent=pw.request.new_context();assert len(agent.get(endpoint,headers=headers).json())==2
  click(c,'Revoke key');c.wait_for_selector('output:empty',state='attached')
  assert agent.get(endpoint,headers=headers).status==401
  assert c.request.get(endpoint,headers=headers).status==401
  print('PASS API key revocation')
  key=str(uuid.uuid4())
  nonce=cmd(c,{'action':'challenge'},key).json()['challenge']
  assert cmd(c,{'action':'challenge'},key).json()['repeat']
  assert cmd(c,{'action':'freeze'},key).status==409
  signed=json.loads(subprocess.check_output(['node','--import','tsx','tests/challenge.ts',nonce],env=env))
  assert cmd(c,{'action':'link',**signed},str(uuid.uuid4())).status==200
  assert cmd(c,{'action':'link',**signed},str(uuid.uuid4())).status==409
  nonce2=cmd(c,{'action':'challenge'},str(uuid.uuid4())).json()['challenge']
  signed2=json.loads(subprocess.check_output(['node','--import','tsx','tests/challenge.ts',nonce2],env=env))
  assert cmd(c,{'action':'link',**signed2},str(uuid.uuid4())).status==200
  assert cmd(c,{'action':'switchWallet','address':signed['address']},str(uuid.uuid4())).status==200
  assert cmd(c,{'action':'unlinkWallet','address':signed2['address']},str(uuid.uuid4())).status==200
  assert cmd(c,{'action':'switchWallet','address':signed2['address']},str(uuid.uuid4())).status==409
  click(c,'Wallet');see(c,'Solana Devnet');see(c,'The Devnet receiving account has not been configured yet.');check(c)
  assert cmd(c,{'action':'proof','signature':'1'*88,'amount':100},str(uuid.uuid4())).status==409
  print('PASS reviewer permissions, operation replay, challenge signature, wallet panel and unbound proof rejection')
  click(c,'Sign out');see(c,'Explore the demo')
  assert c.locator('[name=code]').count()==0
  b.close();proc.terminate();proc.wait(timeout=10)
  keys=boot()
  b=pw.chromium.launch(executable_path=os.getenv('CHROME'),args=['--disable-gpu'])
  c=login(keys[0],390);see(c,'Recovery · Closed in demo');check(c)
  print('PASS persisted across restart, desktop and mobile')
  click(c,'Profile');see(c,'Save profile')
  c.locator('input[type=file]').set_input_files({'name':'test.png','mimeType':'image/png','buffer':c.screenshot(clip={'x':0,'y':0,'width':100,'height':100})})
  see(c,'Remove photo')
  c.fill('[name=name]','Test user')
  c.select_option('[name=avatar]','purple')
  click(c,'Save profile');see(c,'Profile saved.')
  c.reload();see(c,'Test user')
  assert c.locator('img.avatar').get_attribute('src').startswith('data:image/jpeg;base64,')
  c.locator('a[href="#Notifications"]').click()
  click(c,'Mark all as read');see(c,'0 unread')
  c.reload();see(c,'0 unread')
  click(c,'Overview');see(c,'No matching transactions.')
  c.get_by_label('History source').select_option('Feex payments')
  c.get_by_label('Status').select_option('Short payment')
  c.get_by_role('searchbox').fill('Requested')
  c.get_by_label('Order').select_option('Amount')
  with c.expect_download() as dl:click(c,'Download CSV')
  statement=dl.value.path().read_text()
  assert 'Short payment' in statement and 'Demo funded' not in statement and '100.00' in statement
  assert not c.locator('a[href="#Admin"]').count()
  print('PASS profile and read state persistence, account navigation')
  from datetime import datetime, timedelta, timezone
  today=datetime.now(timezone.utc).date()
  def add_renewal(name, amount, date):
   c.fill('[name=name]',name)
   c.fill('[name=amount]',amount)
   c.fill('[name=date]',date.isoformat())
   click(c,'Add renewal')
   if date>=today:
    c.get_by_role('button',name=f'Remove {name} renewal').wait_for()
   else:
    see(c,'Past renewals (1)')
  click(c,'Renewals');see(c,'No upcoming renewals.')
  add_renewal('GitHub','16',today);see(c,'Due today');see(c,'$84.00')
  add_renewal('Storage','5',today+timedelta(days=7));see(c,'Due within 7 days');see(c,'$79.00')
  add_renewal('Hosting','10',today+timedelta(days=8));see(c,'$69.00')
  add_renewal('Old plan','90',today-timedelta(days=1));see(c,'$69.00')
  click(c,'Past renewals (1)');see(c,'Old plan');check(c)
  click(c,'Payments');see(c,'Renewals due soon')
  assert 'GitHub' in c.get_by_role('complementary',name='Renewal reminders').inner_text()
  check(c)
  click(c,'View renewals');see(c,'Upcoming renewals')
  with c.expect_download() as dl:click(c,'Export calendar')
  assert 'SUMMARY:GitHub renewal ($16.00)' in dl.value.path().read_text()
  c.get_by_role('button',name='Remove GitHub renewal').click();see(c,'$85.00')
  c.get_by_role('button',name='Remove Storage renewal').click();see(c,'$90.00')
  click(c,'Payments')
  assert c.get_by_text('Renewals due soon',exact=True).count()==0
  print('PASS renewal reminders, removal, calendar export and forecast')
  click(c,'Renewals')
  c.select_option('[name=frequency]','monthly')
  add_renewal('Monthly plan','8',today)
  see(c,'$82.00')
  with c.expect_download() as dl:click(c,'Export calendar')
  assert 'RRULE:FREQ=MONTHLY;' in dl.value.path().read_text()
  c.reload();see(c,'Monthly plan')
  c.get_by_role('button',name='Remove Monthly plan renewal').click();see(c,'$90.00')
  for tab in ('Payments','Cases','Renewals','Wallet','Developer','Overview','Profile','Notifications'):
   c.locator(f'a[href="#{tab}"]').first.click(); c.get_by_role('heading',name=tab,exact=True).wait_for()
   for width in (320,390,768,1280):
    c.set_viewport_size({'width':width,'height':850});check(c)
  print('PASS all eight customer tabs from 320px to 1280px')
  # Isolate dashboard rendering from the Firebase claim checks in integration.test.ts.
  admin=b.new_page(viewport={'width':320,'height':850})
  admin.set_default_timeout(8000)
  admin.route('**/workspace/config',lambda route:route.fulfill(json={'hosted':True,'firebase':True}))
  admin.route('**/workspace/state',lambda route:route.fulfill(json={'identity':{'admin':True},'payments':[],'notifications':[],'version':1,'mode':'VIBED_SANDBOX'}))
  admin.route('**/workspace/admin',lambda route:route.fulfill(json={'users':[{'id':'a'*64,'name':'Example','sessions':1,'payments':2,'self':False}],'events':[{'received_at':'2026-01-01T00:00:00Z','event_type':'payment.failed','attempts':8}]}))
  admin.goto(url+'/workspace#Admin',wait_until='domcontentloaded')
  see(admin,'Suspend access');see(admin,'Failed · 8 attempts');check(admin)
  admin.close()
  print('PASS admin dashboard rendering with test data')
  public=b.new_page()
  public.set_default_timeout(8000)
  for path in ['/','/check','/workspace','/demo.html#home']:
   public.goto(url+path,wait_until='domcontentloaded')
   for width in (320,390,768,1280):
    public.set_viewport_size({'width':width,'height':850})
    if os.getenv('FEEX_CHECK_LAYOUT') and width in (390,1280) and path=='/':public.screenshot(path=f'.feex-data-home-{width}.png')
    check(public)
  for screen in public.locator('section[id]').evaluate_all('(elements)=>elements.map(el=>el.id)'):
   if screen=='check':continue
   public.goto(url+'/demo.html#'+screen)
   for width in (320,390,768,1280):
    public.set_viewport_size({'width':width,'height':850})
    if public.evaluate('document.documentElement.scrollWidth > innerWidth'):raise AssertionError((screen,width))
  print('PASS landing, lookup, login and all demo layouts')
  b.close()
 finally:
  proc.terminate();proc.wait(timeout=10)
