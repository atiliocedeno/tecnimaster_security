"""Run after npm run build with Python Playwright and Chromium. No external traffic."""
from pathlib import Path
from urllib.parse import urlparse,parse_qs
from playwright.sync_api import sync_playwright,expect
import re
from os import getenv

def exercise(browser,width):
    page=browser.new_page(viewport={'width':width,'height':820},service_workers='block')
    page.set_default_timeout(3500)
    page.clock.install()
    errors=[]
    page.on("pageerror",lambda error:errors.append(str(error)))
    calls=[]
    mode='lock'
    def route(r):
        u=urlparse(r.request.url)
        if u.hostname!='test.invalid':
            return r.abort()
        if u.path.startswith('/cobranza/'):
            return r.fulfill(path=Path('dist')/(u.path.lstrip('/')+('index.html' if u.path.endswith('/') else '')))
        action=parse_qs(u.query).get('action',['data'])[0]
        calls.append(action)
        if action=='session' and mode in ('lock','reload'):
            return r.fulfill(status=401,json={'authenticated':False,'retryAfter':899 if mode=='reload' else 0})
        if action=='login' and mode in ('lock','reload'):
            return r.fulfill(status=429,headers={'Retry-After':'900'},json={'retryAfter':900})
        if action in ('session','activity','login'):
            return r.fulfill(json={'authenticated':True,'serverTime':0,'idleUntil':900000,'expiresAt':900000 if mode=='cap' else 28800000})
        return r.fulfill(json=dict(clients=[],vehicles=[],invoices=[],payments=[],events=[],contactWarnings=[],settings={},imported=True))
    page.route('**/*',route)
    page.goto('https://test.invalid/cobranza/')
    page.locator('[name=username]').fill('fixture')
    page.locator('[name=password]').fill('fixture')
    button=page.locator('.login-card button')
    button.click()
    expect(button).to_be_disabled()
    expect(page.get_by_role('timer')).to_be_visible()
    mode='reload'
    page.reload()
    expect(button).to_be_disabled()
    page.clock.fast_forward(61000)
    expect(page.get_by_role('timer')).to_have_text(re.compile(r'13:5[5-8]'))
    page.clock.fast_forward(840000)
    expect(button).to_be_enabled()
    mode='ok'
    page.locator('[name=username]').fill('fixture')
    page.locator('[name=password]').fill('fixture')
    button.click()
    page.get_by_text('Nuevo cliente',exact=True).first.click()
    field=page.get_by_label('Nombre',exact=True)
    field.fill('Prueba')
    page.clock.fast_forward(12000)
    page.wait_for_timeout(300)
    before=calls.count('activity')
    assert before>0
    page.clock.fast_forward(841000)
    dialog=page.locator('dialog.session-warning')
    expect(dialog).to_be_visible()
    assert dialog.evaluate('d=>d.getBoundingClientRect().width<=innerWidth')
    dialog.get_by_text('Continuar sesión').click()
    expect(dialog).to_have_count(0)
    assert calls.count('activity')==before+1
    assert field.input_value()=='Prueba'
    page.clock.fast_forward(901000)
    expect(page.locator('.login-card')).to_be_visible()
    expect(page.locator('.shell')).to_have_count(0)
    mode='cap'
    page.reload()
    expect(page.locator('.shell')).to_be_visible()
    page.clock.fast_forward(841000)
    expect(dialog).to_be_visible()
    expect(dialog.get_by_text('Continuar sesión')).to_have_count(0)
    dialog.get_by_text('Volver al formulario').click()
    page.clock.fast_forward(61000)
    expect(page.locator('.login-card')).to_be_visible()
    assert not errors,errors
    print(width,'OK')
    page.close()

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=getenv('CHROMIUM_PATH'))
    for width in [1366,390]:
        exercise(browser,width)
    browser.close()
