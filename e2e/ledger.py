"""Adds, removes and pays things with impatient taps, then checks every screen against the database."""
import os, re
from playwright.sync_api import sync_playwright
U = os.environ.get('URL', 'http://localhost:4173/tally/'); fails = 0; c = None
ROWS = """async()=>{const d=await new Promise(r=>{const q=indexedDB.open('tally:data');q.onsuccess=()=>r(q.result)});const all=s=>new Promise(r=>{const q=d.transaction(s).objectStore(s).getAll();q.onsuccess=()=>r(q.result)});const o={tx:await all('transactions'),pay:await all('payments'),bills:await all('bills'),goals:await all('contributions')};d.close();return o}"""
with sync_playwright() as p:
    b = p.chromium.launch()
    def fresh():
        global pg, c
        if c: c.close()
        c = b.new_context(viewport=dict(width=390, height=844), has_touch=True, is_mobile=True); pg = c.new_page(); pg.set_default_timeout(8000); pg.goto(U); pg.wait_for_selector('.hero')
        c.new_cdp_session(pg).send('Emulation.setCPUThrottlingRate', dict(rate=6))
    btn = lambda n: pg.get_by_role('button', name=n, exact=True)
    def twice(loc):
        x = loc.bounding_box(); x, y = x['x'] + x['width'] / 2, x['y'] + x['height'] / 2; pg.touchscreen.tap(x, y); pg.wait_for_timeout(GAP); pg.touchscreen.tap(x, y); pg.wait_for_timeout(1500)
    def add(title, amt, kind='Add expense'):
        btn(kind).first.tap(); pg.wait_for_timeout(900); pg.get_by_label('Amount').fill(amt); pg.get_by_label('Title').fill(title)
    def verify(name, n, total):
        global fails
        if not pg.url.startswith(U): print('FAIL', f'[{GAP}ms] {name}: threw the person out of the app'); fails += 1; pg.goto(U); pg.wait_for_selector('.hero')
        d = pg.evaluate(ROWS); real = sum(t['amount'] * (1 if t['type'] == 'income' else -1) for t in d['tx']) / 100
        pg.goto(U + '#/activity'); pg.wait_for_timeout(500); act = len(pg.locator('main .rows button').all()); pg.goto(U + '#/'); pg.wait_for_timeout(500)
        shown = float(re.sub('[£,]', '', pg.locator('.hero .figure').inner_text()).replace('−', '-'))
        ok = len(d['tx']) == n and real == total and shown == total and act == n; fails += not ok
        print('PASS' if ok else 'FAIL', f'[{GAP}ms] {name}: stored {len(d["tx"])} (want {n}), activity {act}, balance {shown} (want {total})'); return d
    for GAP in (60, 150, 300):
        fresh(); add('Lunch', '16'); twice(pg.locator('dialog button[type=submit]')); verify('double tap Save on a new expense', 1, -16)
        fresh(); add('Lunch', '16'); pg.locator('dialog button[type=submit]').tap(); pg.wait_for_timeout(900); add('Hair', '15'); pg.locator('dialog button[type=submit]').tap(); pg.wait_for_timeout(1200)
        pg.locator('main').get_by_role('button', name=re.compile('Lunch')).tap(); pg.wait_for_timeout(900); twice(btn('Delete')); verify('double tap Delete', 1, -15)
        fresh(); pg.goto(U + '#/bills'); btn('Add a bill').tap(); pg.wait_for_timeout(900); pg.get_by_label('Amount').fill('16'); pg.get_by_label('Name', exact=True).fill('Claude'); pg.locator('dialog button[type=submit]').tap(); pg.wait_for_timeout(1200)
        twice(btn('Mark Claude as paid')); d = verify('double tap the bill tick', 1, -16); print('     payments', len(d['pay']))
        # two bills due together: the second must not be paid by the tap that paid the first
    GAP = 150; fresh()
    for n in ('Alpha', 'Beta'):
        pg.goto(U + '#/bills'); pg.wait_for_timeout(400); btn('Add bill').tap(); pg.wait_for_timeout(900); pg.get_by_label('Amount').fill('16'); pg.get_by_label('Name', exact=True).fill(n); pg.locator('dialog button[type=submit]').tap(); pg.wait_for_timeout(1200)
    twice(btn('Mark Alpha as paid')); d = verify('double tap with another bill underneath', 1, -16)
    # the screenshot: typed in by hand, then the bill is ticked
    fresh(); add('Claude Subscription', '16'); pg.locator('dialog button[type=submit]').tap(); pg.wait_for_timeout(900)
    pg.goto(U + '#/bills'); btn('Add a bill').tap(); pg.wait_for_timeout(900); pg.get_by_label('Amount').fill('16'); pg.get_by_label('Name', exact=True).fill('Claude Subscription'); pg.locator('dialog button[type=submit]').tap(); pg.wait_for_timeout(1200)
    btn('Mark Claude Subscription as paid').tap(); pg.wait_for_timeout(1000); pg.screenshot(path='/tmp/s/pay-warning.png'); assert pg.get_by_text('You already recorded £16.00').is_visible(); pg.locator('dialog button[type=submit]').tap(); pg.wait_for_timeout(1200); verify('bill already typed in by hand counts once', 1, -16)
    add('Claude Subscription', '16'); pg.wait_for_timeout(300); assert pg.get_by_text('You already have Claude Subscription').is_visible(); pg.locator('dialog button[type=submit]').tap(); pg.wait_for_timeout(900); add('Hair Cut', '15'); pg.locator('dialog button[type=submit]').tap(); pg.wait_for_timeout(900); verify('same as the screenshot', 3, -47)
    pg.goto(U + '#/activity'); pg.wait_for_timeout(500); pg.locator('main .rows button').filter(has_text='Claude').first.tap(); pg.wait_for_timeout(900); btn('Delete').tap(); pg.wait_for_timeout(1200); verify('remove one Claude entry from Activity', 2, -31)
    for r in ('/reports', '/activity'):
        pg.goto(U + '#' + r); pg.wait_for_timeout(500); good = '£31.00' in pg.locator('main').inner_text(); fails += not good; print('PASS' if good else 'FAIL', r, 'shows £31.00 too')
    # data changed while live updates were cut off, as iOS can do in the background
    pg.goto(U + '#/'); pg.wait_for_timeout(500)
    pg.evaluate("async()=>{const d=await new Promise(r=>{const q=indexedDB.open('tally:data');q.onsuccess=()=>r(q.result)});await new Promise(r=>{const t=d.transaction('transactions','readwrite');t.objectStore('transactions').clear();t.oncomplete=r});d.close();document.dispatchEvent(new Event('visibilitychange'))}"); pg.wait_for_timeout(700)
    good = pg.locator('.hero .figure').inner_text() == '£0.00'; fails += not good; print('PASS' if good else 'FAIL', 'balance catches up when the app comes back:', pg.locator('.hero .figure').inner_text())
    b.close()
raise SystemExit(fails > 0)
