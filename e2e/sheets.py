"""Films forms opening, with an iPhone-style keyboard, and closing. iOS keeps the page the same
size and moves the visible area instead, so that is what the fake visualViewport does."""
import os
from playwright.sync_api import sync_playwright
U = os.environ.get('URL', 'http://localhost:4173/tally/'); SEED = os.environ.get('SEED', '/tmp/seed.json'); S = os.environ.get('SHOTS', '/tmp/s')
VV = """(()=>{const e=new EventTarget();let s={height:innerHeight,offsetTop:0};Object.defineProperty(e,'height',{get:()=>s.height});Object.defineProperty(e,'offsetTop',{get:()=>s.offsetTop});Object.defineProperty(e,'width',{get:()=>innerWidth});Object.defineProperty(e,'scale',{get:()=>1});
Object.defineProperty(window,'visualViewport',{value:e});window.__kb=(h,o)=>{s={height:h,offsetTop:o};e.dispatchEvent(new Event('resize'));e.dispatchEvent(new Event('scroll'))}})()"""
REC = """()=>{window.__f=[];const t0=performance.now();const s=()=>{const d=[...document.querySelectorAll('dialog [data-panel]')].at(-1)?.getBoundingClientRect(),h=document.querySelector('main h1')?.getBoundingClientRect(),v=document.querySelector('nav [data-pill]').parentElement.getBoundingClientRect();
__f.push({t:Math.round(performance.now()-t0),top:d&&Math.round(d.top),bottom:d&&Math.round(d.bottom),h1:h&&Math.round(h.top),nav:Math.round(v.top),y:Math.round(scrollY),focus:document.activeElement?.tagName});if(performance.now()-t0<1100)requestAnimationFrame(s)};requestAnimationFrame(s)}"""
fails = 0
def check(name, cond, info=''):
    global fails; fails += not cond; print('PASS' if cond else 'FAIL', name, info)
with sync_playwright() as p:
    b = p.chromium.launch(); c = b.new_context(viewport=dict(width=390, height=844), has_touch=True, is_mobile=True, device_scale_factor=2); c.add_init_script(VV); pg = c.new_page()
    pg.goto(U + '#/settings/data'); pg.set_input_files('input[type=file]', SEED); pg.get_by_role('button', name='Replace everything').click(); pg.wait_for_timeout(600)
    for route, opener, y in (('/bills', 'Add bill', 0), ('/', 'Add bill', 260), ('/', 'Add expense', 260), ('/', 'Add income', 260), ('/', 'Add budget', 260), ('/', 'Add transaction', 700), ('/activity', 'Add transaction', 0), ('/budget', 'Plan a category', 0), ('/budget?view=custom', 'New budget period', 0), ('/goals', 'Add goal', 0), ('/income', 'Add income', 0), ('/settings/categories', 'Add category', 0)):
        pg.goto(U + '#' + route); pg.wait_for_timeout(700); pg.evaluate(f'scrollTo(0,{y})'); pg.wait_for_timeout(200); who = f'{route} {opener}:'
        pg.evaluate(REC); pg.get_by_role('button', name=opener, exact=True).first.tap(); pg.wait_for_timeout(1300); f = pg.evaluate('__f'); tops = [x['top'] for x in f if x['top'] is not None]
        check(who, len({x['h1'] for x in f}) == 1 and len({x['nav'] for x in f}) == 1, f"page behind stays still {sorted({x['h1'] for x in f})}")
        check(who, len(set(tops)) >= 10 and tops[0] > 700 and all(a >= b - 1 for a, b in zip(tops, tops[1:])), f'slides up smoothly in {len(set(tops))} steps: {tops[::4][:7]}')
        check(who, f[-1]['focus'] != 'INPUT', f"keyboard isn't forced up while sliding (focus {f[-1]['focus']})")
        check(who, pg.evaluate("[...document.querySelectorAll('dialog *')].filter(e=>e.scrollWidth>e.clientWidth+1&&['auto','scroll'].includes(getComputedStyle(e).overflowX)&&!e.classList.contains('scroll-x')).length") == 0, 'form cannot slide sideways')
        # keyboard opens: 336 px tall, and iOS pans the view by 180 px
        pg.locator('dialog input').first.tap(); pg.evaluate('__kb(508,180)'); pg.wait_for_timeout(500); r = pg.evaluate("(()=>{const r=document.querySelector('dialog [data-panel]').getBoundingClientRect(),s=document.querySelector('dialog button[type=submit]').getBoundingClientRect(),c=document.querySelector('dialog button[aria-label=Close]').getBoundingClientRect();return [r.top,r.bottom,s.bottom,c.top].map(Math.round)})()")
        check(who, r[0] >= 180 and r[3] >= 180 and r[1] <= 689 and r[2] <= 688, f'with keyboard, visible area is 180-688: form {r[0]}-{r[1]}, Close at {r[3]}, Save ends {r[2]}')
        pg.evaluate('__kb(844,0)'); pg.wait_for_timeout(500); pg.evaluate(REC); pg.get_by_role('button', name='Close').tap(); pg.wait_for_timeout(1300); f = pg.evaluate('__f'); tops = [x['top'] for x in f if x['top'] is not None]; check(who, len({x['h1'] for x in f}) == 1 and len(set(tops)) >= 6 and pg.locator('dialog').count() == 0, f'closes smoothly in {len(set(tops))} steps')
    # swipe the header down to close, and a short pull springs back
    cdp = c.new_cdp_session(pg); t = lambda k, y: cdp.send('Input.dispatchTouchEvent', dict(type=k, touchPoints=[] if k == 'touchEnd' else [dict(x=120, y=y)]))
    for dist, closes in ((60, False), (260, True)):
        if not pg.locator('dialog').count(): pg.goto(U + '#/bills'); pg.wait_for_timeout(400); pg.get_by_role('button', name='Add bill', exact=True).first.tap(); pg.wait_for_timeout(700)
        t('touchStart', 45); [(t('touchMove', 45 + dist * i / 10), pg.wait_for_timeout(25)) for i in range(1, 11)]; t('touchEnd', 0); pg.wait_for_timeout(600)
        check('swipe', (pg.locator('dialog').count() == 0) == closes, f'{dist}px pull ' + ('closes' if closes else 'springs back'))
    pg.goto(U + '#/settings/data'); pg.wait_for_timeout(300); pg.get_by_role('button', name='Erase all data').tap(); pg.wait_for_timeout(400); pg.get_by_role('button', name='Cancel').tap(); pg.wait_for_timeout(500); check('confirm box', pg.locator('dialog').count() == 0, 'opens and closes')
    b.close()
raise SystemExit(fails > 0)
