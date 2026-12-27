"""Drives the production build in Chromium the way a person would. Run after `npm run build`."""
import json, os, re, subprocess
from playwright.sync_api import sync_playwright, expect
U = os.environ.get('URL', 'http://localhost:4173/tally/'); S = os.environ.get('SHOTS', '/tmp/s')
ok = 0
def check(name, cond):
    global ok
    print(('PASS ' if cond else 'FAIL ') + name); ok += bool(cond)
    assert cond, name
with sync_playwright() as p:
    b = p.chromium.launch(args=['--headless=new'], channel='chromium')
    c = b.new_context(viewport=dict(width=390, height=844), has_touch=True, is_mobile=True, device_scale_factor=2, timezone_id='Europe/London', accept_downloads=True, permissions=['notifications'])
    pg = c.new_page(); errs = []; pg.set_default_timeout(6000)
    pg.on('console', lambda m: errs.append(m.text) if m.type in ('error', 'warning') else None); pg.on('pageerror', lambda e: errs.append('PE ' + str(e)))
    today = lambda: pg.evaluate("(()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`})()")
    row = lambda label: pg.locator('main').get_by_role('link', name=re.compile('^' + label)).first.inner_text()
    btn = lambda n, exact=True: pg.get_by_role('button', name=n, exact=exact)
    dlg = lambda: pg.locator('dialog[open]').last
    save = lambda: dlg().locator('button[type=submit]').click()
    gone = lambda: expect(pg.locator('dialog[open]')).to_have_count(0)
    pg.goto(U); pg.wait_for_selector('h1')
    check('first launch is empty, with no sample data', pg.get_by_text('Nothing recorded yet').is_visible() and '£0.00' in pg.locator('.hero').inner_text())
    pg.screenshot(path=f'{S}/empty.png')

    for amt, src in (('450', 'Salary'), ('120', 'Freelance'), ('50', 'Other income')):
        btn('Add income').first.click(); dlg().get_by_label('Amount').fill(amt); btn(src).click(); save(); gone()
    check('income 450 + 120 + 50 = 620', '£620.00' in row('Income'))

    btn('Add expense').click(); save()
    check('empty form explains what is missing', dlg().get_by_text('Enter an amount above zero.').is_visible() and dlg().get_by_text('Add a title').is_visible())
    dlg().get_by_label('Amount').fill('42.15'); dlg().get_by_label('Title').fill('Aldi'); btn('Food & Groceries').click(); btn('Cash').click()
    pg.wait_for_timeout(500); pg.screenshot(path=f'{S}/sheet-expense.png'); save(); gone()
    check('expense updates total and balance', '£42.15' in row('Expenses') and '£577.85' in pg.locator('.hero').inner_text())

    pg.locator('main').get_by_role('button', name=re.compile('Aldi')).click()
    check('edit keeps every field', dlg().get_by_label('Amount').input_value() == '42.15' and btn('Cash').get_attribute('aria-pressed') == 'true')
    dlg().get_by_label('Amount').fill('40'); save(); gone()
    check('edit recalculates', '£580.00' in pg.locator('.hero').inner_text())
    pg.locator('main').get_by_role('button', name=re.compile('Aldi')).click(); btn('Delete').click(); gone()
    check('delete recalculates', '£620.00' in pg.locator('.hero').inner_text())
    btn('Undo').click(); pg.wait_for_timeout(300)
    check('undo restores', '£580.00' in pg.locator('.hero').inner_text())

    btn('Add expense').click(); pg.wait_for_timeout(400); pg.go_back(); gone()
    check('Back closes the sheet and stays on Home', pg.url in (U, U + '#/'))
    btn('Add expense').click(); pg.wait_for_timeout(400); pg.keyboard.press('Escape'); gone(); check('Escape closes the sheet', pg.url in (U, U + '#/'))

    nav = lambda n: pg.get_by_role('navigation').get_by_role('link', name=re.compile(n)).click()
    nav('Budget')
    for cat, amt in (('Rent & Housing', '150'), ('Food & Groceries', '30'), ('Savings', '65')):
        btn('Plan a category').click(); dlg().get_by_label('How much').fill(amt); dlg().get_by_role('button', name=cat).click(); save(); gone()
    t = pg.locator('main').inner_text()
    check('budget allocates 245 of 620', '£375.00' in t and '£245.00 of £620.00 allocated · 40%' in t)
    check('over-limit category shows a quiet warning', '£10.00 over' in t)
    btn('Add category').click(); check('a planned category is not offered twice', dlg().get_by_role('button', name='Savings').count() == 0)
    btn('New').click(); dlg().get_by_label('Name').fill('Tithe'); btn('gift').click(); pg.wait_for_timeout(400); pg.screenshot(path=f'{S}/sheet-category.png'); save()
    dlg().get_by_label('How much').fill('20'); check('new category is selected', btn('Tithe').get_attribute('aria-pressed') == 'true'); save(); gone()
    check('new category is in the plan', 'Tithe' in pg.locator('main').inner_text())
    btn('Next month').click(); btn(re.compile('^Copy'), False).click(); pg.wait_for_timeout(300); check('copies the plan to next month', 'Rent & Housing' in pg.locator('main').inner_text())
    pg.locator('main select').select_option('unspent'); pg.wait_for_timeout(300); check('carryover adds unspent money', '+£150 carried over' in pg.locator('main').inner_text())
    btn('Previous month').click()
    btn('Custom periods').click(); btn('New period').click(); dlg().get_by_label('Name').fill('Lisbon'); dlg().get_by_label('Money to plan with').fill('300'); save(); gone()
    pg.get_by_role('button', name=re.compile('Lisbon')).click(); btn('Add category').click(); dlg().get_by_label('How much').fill('100'); btn('Food & Groceries').click(); save(); gone()
    check('custom period counts spending in its dates', '£40' in pg.locator('main').inner_text() and '£200.00' in pg.locator('main').inner_text())

    nav('Bills'); btn('Add a bill').click(); dlg().get_by_label('Amount').fill('11.99'); btn('Spotify').click(); pg.wait_for_timeout(400); pg.screenshot(path=f'{S}/sheet-bill.png'); save(); gone()
    check('bill due today is listed', 'Due today' in pg.locator('main').inner_text())
    btn('Mark Spotify as paid').click(); pg.wait_for_timeout(300); t = pg.locator('main').inner_text()
    check('paying moves the due date on', 'Paid this month' in t and 'Due today' not in t)
    btn('Mark Spotify as unpaid').click(); pg.wait_for_timeout(300); check('unpaying moves it back', 'Due today' in pg.locator('main').inner_text())
    pg.get_by_role('link', name=re.compile('Spotify')).click(); btn('Mark as paid').click(); pg.wait_for_timeout(400); save(); gone()
    check('payment history is kept', 'Payment history' in pg.locator('main').inner_text()); pg.screenshot(path=f'{S}/bill.png')
    btn('Edit bill').click(); dlg().get_by_label('Repeats').select_option('custom'); dlg().get_by_label('Every').fill('2'); dlg().get_by_label('Unit').select_option('week'); save(); gone()
    check('custom frequency', 'Every 2 weeks' in pg.locator('main').inner_text() and '£25.98' in pg.locator('main').inner_text())
    btn('Back').click()

    pg.goto(U + '#/goals'); btn('Add a goal').click(); dlg().get_by_label('Target', exact=True).fill('1000'); dlg().get_by_label('Name').fill('Laptop'); dlg().get_by_label('Already saved').fill('100'); save(); gone()
    pg.get_by_role('link', name=re.compile('Laptop')).click(); btn('Add').click(); dlg().get_by_label('Laptop').fill('50'); save(); gone()
    check('goal progress 150 of 1000', '£150.00' in pg.locator('main').inner_text() and '15%' in pg.locator('main').inner_text())
    btn('Take out').click(); dlg().get_by_label('Laptop').fill('900'); save(); check('cannot take out more than saved', dlg().get_by_text("You've only saved").is_visible()); btn('Close').click(); gone()

    nav('Activity'); pg.get_by_label('Search transactions').fill('aldi'); pg.wait_for_timeout(200); check('search', '1 transaction' in pg.locator('main').inner_text())
    pg.get_by_label('Search transactions').fill(''); btn('Expenses').click(); pg.wait_for_timeout(200); check('type filter', '3 transactions' in pg.locator('main').inner_text())
    pg.get_by_label('Category').select_option(label='Savings'); pg.wait_for_timeout(200); check('category filter', '1 transaction' in pg.locator('main').inner_text())
    pg.get_by_label('Category').select_option('all'); btn('All').click(); pg.get_by_label('Month', exact=True).select_option(index=1); pg.get_by_label('Sort by').select_option('highest'); pg.wait_for_timeout(200)
    check('month filter and sort by amount', 'Salary' in pg.locator('main .rows button').first.inner_text())
    pg.locator('main .rows button').first.click(); pg.wait_for_timeout(300); btn('Close').click(); gone(); check('filters survive opening an item', 'sort=highest' in pg.url)

    pg.goto(U + '#/reports'); pg.wait_for_timeout(500); t = pg.locator('main').inner_text(); check('report insights come from the data', 'Food & Groceries is your biggest cost at £40.00' in t)

    pg.goto(U + '#/settings/data')
    with pg.expect_download() as d: btn(re.compile('Save a backup'), False).click()
    d.value.save_as('/tmp/backup.json'); snap = json.load(open('/tmp/backup.json')); check('JSON backup', len(snap['data']['transactions']) == 6)
    with pg.expect_download() as d: btn(re.compile('Export transactions'), False).click()
    d.value.save_as('/tmp/tx.csv'); check('CSV export', len(open('/tmp/tx.csv').read().splitlines()) == 7)
    btn('Erase all data').click(); check('reset needs confirmation', btn('Erase').is_disabled())
    pg.wait_for_timeout(300); pg.screenshot(path=f'{S}/confirm.png'); dlg().get_by_label('Type reset').fill('reset'); btn('Erase').click(); gone()
    pg.goto(U + '#/'); check('reset clears everything', '£0.00' in pg.locator('.hero').inner_text())
    pg.goto(U + '#/settings/data'); pg.set_input_files('input[type=file]', '/tmp/tx.csv'); btn("Add to what's here").click(); gone(); pg.goto(U + '#/activity'); pg.wait_for_timeout(300); check('CSV import', '6 transactions' in pg.locator('main').inner_text())
    pg.goto(U + '#/settings/data'); pg.set_input_files('input[type=file]', '/tmp/backup.json'); btn('Replace everything').click(); gone(); pg.goto(U + '#/bills'); pg.wait_for_timeout(300); check('JSON restore', 'Spotify' in pg.locator('main').inner_text())
    pg.goto(U + '#/settings/data'); pg.set_input_files('input[type=file]', dict(name='x.json', mimeType='application/json', buffer=b'{"a":1}')); pg.wait_for_timeout(300); check('bad file is refused', pg.get_by_text("This isn't a Tally backup.").is_visible())

    pg.goto(U + '#/settings'); btn('Light').click(); pg.get_by_label('Currency').select_option('USD'); pg.wait_for_timeout(150); pg.reload(); pg.wait_for_selector('h1')
    check('theme and currency persist after reload', pg.evaluate('document.documentElement.dataset.theme') == 'light' and pg.get_by_label('Currency').input_value() == 'USD')
    btn('Dark').click(); pg.get_by_label('Currency').select_option('GBP')
    pg.close(); pg = c.new_page(); pg.set_default_timeout(6000); pg.on('console', lambda m: errs.append(m.text) if m.type in ('error', 'warning') else None); pg.on('pageerror', lambda e: errs.append('PE ' + str(e)))
    pg.goto(U); pg.wait_for_selector('.hero'); check('data persists after closing', '£0.00' not in pg.locator('.hero').inner_text())

    # notifications: one bill due today, allowed at any hour
    pg.goto(U + '#/bills'); btn('Add bill').click(); dlg().get_by_label('Amount').fill('5'); dlg().get_by_label('Name', exact=True).fill('Phone'); save(); gone()
    pg.goto(U + '#/settings/notifications'); sw = pg.get_by_role('switch', name='Notifications'); check('notifications start off', sw.get_attribute('aria-checked') == 'false')
    sw.click(); expect(sw).to_have_attribute('aria-checked', 'true'); pg.get_by_label('Not before').fill('00:00'); pg.get_by_role('switch', name='Quiet hours').click(); pg.wait_for_timeout(300)
    pg.reload(); pg.wait_for_timeout(1500)
    notes = lambda: pg.evaluate('navigator.serviceWorker.ready.then(r=>r.getNotifications()).then(n=>n.map(x=>x.title))')
    n1 = notes(); pg.reload(); pg.wait_for_timeout(1200); check(f'real notification shown once {n1}', n1.count('Phone is due today') == 1 and notes().count('Phone is due today') <= 1)
    btn('Send a test').click(); pg.wait_for_timeout(500); check('test notification', 'Notifications are working' in notes())
    with pg.expect_download() as d: btn(re.compile('Add bills to your calendar'), False).click()
    d.value.save_as('/tmp/bills.ics'); check('calendar file', open('/tmp/bills.ics').read().count('BEGIN:VEVENT') == 2)

    # PWA
    check('service worker scope', pg.evaluate('navigator.serviceWorker.ready.then(r=>r.scope)') == U)
    cdp = c.new_cdp_session(pg); e = cdp.send('Page.getInstallabilityErrors')['installabilityErrors']; check(f'browser reports installable {e}', not [x for x in e if x['errorId'] != 'in-incognito'])
    man = cdp.send('Page.getAppManifest'); check(f"manifest parses {man['errors']}", not man['errors'])
    c.set_offline(True); pg.goto(U + '#/reports'); pg.reload(); pg.wait_for_selector('.recharts-surface'); check('offline reload of a nested screen', pg.get_by_role('heading', name='Report').is_visible())
    btn('Add transaction').click(); dlg().get_by_label('Amount').fill('3'); dlg().get_by_label('Title').fill('Offline coffee'); save(); gone(); pg.goto(U + '#/activity'); pg.wait_for_timeout(300); check('saves while offline', 'Offline coffee' in pg.locator('main').inner_text()); c.set_offline(False)

    pg.goto(U + '?x=1#/?add=expense') ; pg.wait_for_selector('dialog[open]'); btn('Close').click(); gone(); check('home screen shortcut opens the form', '#/' in pg.url)

    for w, h in ((320, 640), (360, 740), (390, 844), (768, 1024), (1280, 800)):
        pg.set_viewport_size(dict(width=w, height=h))
        for r in ('/', '/activity', '/budget', '/bills', '/reports', '/goals', '/income', '/settings', '/settings/notifications', '/settings/data', '/settings/categories'):
            pg.goto(U + '#' + r); pg.wait_for_timeout(180)
            assert pg.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), (w, r)
    check('no sideways scrolling, 320 to 1280 px', True)
    check(f'no console errors {errs}', not errs)
    b.close(); print(ok, 'checks passed')
