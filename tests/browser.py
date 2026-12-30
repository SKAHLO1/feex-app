import os
from playwright.sync_api import sync_playwright
with sync_playwright() as m:
 b=m.chromium.launch(executable_path=os.getenv("CHROME"),args=["--disable-gpu"])
 p=b.new_page()
 p.set_default_timeout(5000)
 p.on('pageerror',lambda e:print(e))
 p.on('console',lambda msg:print(msg.text[:150]) if msg.type=='error' else None)
 for w in [390,1280]:
  p.set_viewport_size({'width':w,'height':840})
  p.goto('http://127.0.0.1:3000/',wait_until='networkidle')
  p.get_by_text('Successful',exact=True).click()
  p.get_by_text('Card funded').wait_for()
  assert p.evaluate('document.documentElement.scrollWidth')==w
  p.get_by_text('Open Feex').click()
  p.get_by_text('Open your workspace',exact=True).wait_for()
  p.goto('http://127.0.0.1:3000/check',wait_until='networkidle')
  p.fill('#sig','bad')
  p.click('button')
  p.get_by_text('Enter a valid public transaction signature.').wait_for()
  print(w,'passed')
