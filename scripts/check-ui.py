from playwright.sync_api import sync_playwright
import os, json, pathlib, subprocess, time, urllib.request, atexit
root = pathlib.Path(__file__).resolve().parents[1]
process = subprocess.Popen(['node', str(root / 'scripts/preview-fixture.js')], cwd=root)
def cleanup():
 process.terminate()
 try: process.wait(timeout=10)
 except subprocess.TimeoutExpired: process.kill()
atexit.register(cleanup)
for attempt in range(100):
 try:
  urllib.request.urlopen('http://127.0.0.1:5099/healthz', timeout=1)
  break
 except Exception: time.sleep(.1)
else: raise RuntimeError('Preview server did not start')
out=root / 'docs/screenshots';out.mkdir(parents=True,exist_ok=True)
errors=[];results=[]
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True, executable_path=os.getenv('CHROME_PATH'))
 page=browser.new_page(viewport={'width':1440,'height':1000},device_scale_factor=1)
 page.on('pageerror',lambda error:errors.append(str(error)))
 page.goto('http://127.0.0.1:5099/login');page.wait_for_load_state('networkidle')
 page.screenshot(path=str(out/'login.png'),full_page=True)
 page.get_by_label('Panel password').fill('browser-test-password');page.get_by_role('button',name='Sign in',exact=True).click();page.wait_for_url('http://127.0.0.1:5099/');page.wait_for_load_state('networkidle')
 for width in [1440,768,390,360]:
  page.set_viewport_size({'width':width,'height':900})
  for route in ['/','/console','/worlds','/players','/backups','/files','/settings']:
   r=page.goto('http://127.0.0.1:5099'+route);page.wait_for_load_state('networkidle')
   assert r.status==200,(width,route,r.status)
   if route=='/players':
    assert page.get_by_role('button',name='Join farm').is_disabled()
    assert page.get_by_role('button',name='Leave',exact=True).is_disabled()
    assert page.get_by_label('Farm session length').input_value()=='30'
   overflow=page.evaluate('document.documentElement.scrollWidth > innerWidth')
   assert not overflow,(width,route,'horizontal overflow')
   forms=page.locator('form[method="POST"]');assert forms.count()==page.locator('form[method="POST"] input[name="_csrf"]').count(),route
   results.append({'width':width,'route':route,'status':r.status,'overflow':overflow})
   if width==1440 and route=='/': page.screenshot(path=str(out/'overview-desktop.png'),full_page=True)
   if width==390 and route=='/': page.screenshot(path=str(out/'overview-mobile.png'),full_page=True)
   if width==390 and route=='/settings': page.screenshot(path=str(out/'settings-mobile.png'),full_page=True)
 page.goto('http://127.0.0.1:5099/');page.wait_for_load_state('networkidle')
 page.get_by_role('button',name='Menu',exact=True).click();assert page.locator('#main-nav').is_visible()
 page.get_by_role('link',name='Console',exact=True).click();page.wait_for_load_state('networkidle')
 page.get_by_role('button',name='Pause logs').click();assert page.get_by_role('button',name='Resume logs').get_attribute('aria-pressed')=='true'
 page.get_by_label('Filter logs').fill('Update available');assert 'Update available' in page.locator('#console-log').inner_text()
 with page.expect_download() as info:page.get_by_role('button',name='Download logs').click()
 assert info.value.suggested_filename=='bedrock-console.txt'
 page.get_by_role('button',name='list',exact=True).click();assert page.get_by_label('Server command').input_value()=='list'
 page.emulate_media(reduced_motion='reduce');page.screenshot(path=str(out/'console-mobile.png'),full_page=True)
 page.goto('http://127.0.0.1:5099/settings');page.wait_for_load_state('networkidle')
 page.get_by_role('button',name='Check for updates',exact=True).click();page.wait_for_load_state('networkidle');assert 'Latest stable release: 1.26.71.1' in page.locator('.flash-stack').inner_text()
 page.get_by_role('button',name='Menu',exact=True).click();page.get_by_role('button',name='Sign out',exact=True).click();page.wait_for_url('**/login')
 assert not errors, errors
 browser.close()
print(json.dumps({'pages_checked':len(results),'widths':[1440,768,390,360],'errors':errors,'actions':'login, menu, navigation, log filter, pause, download, quick command, update check, logout'},indent=2))
