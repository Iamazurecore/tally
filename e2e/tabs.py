"""Samples every painted frame while switching tabs. Nothing may move that shouldn't."""
import os
from playwright.sync_api import sync_playwright
U = os.environ.get('URL', 'http://localhost:4173/tally/'); SEED = os.environ.get('SEED', '/tmp/seed.json')
REC = """()=>{window.__f=[];const t0=performance.now();const s=()=>{const nav=[...document.querySelectorAll('nav')].find(n=>n.offsetParent!==null||getComputedStyle(n).display!=='none'&&n.getBoundingClientRect().top>300);
const p=nav.querySelector('[data-pill],a>span.absolute.bg-raised')?.getBoundingClientRect(),n=nav.getBoundingClientRect(),h=document.querySelector('main h1')?.getBoundingClientRect();
__f.push({t:Math.round(performance.now()-t0),h1:document.querySelector('main h1')?.textContent.slice(0,9),h1y:h&&Math.round(h.top),y:Math.round(scrollY),pill:p&&Math.round(p.top-n.top),pillx:p&&Math.round(p.left-n.left),nav:Math.round(n.top),op:+getComputedStyle(document.querySelector('main')).opacity});if(performance.now()-t0<900)requestAnimationFrame(s)};requestAnimationFrame(s)}"""
bad = 0
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_context(viewport=dict(width=390, height=844), has_touch=True, is_mobile=True).new_page()
    pg.goto(U + '#/settings/data'); pg.set_input_files('input[type=file]', SEED); pg.get_by_role('button', name='Replace everything').click(); pg.wait_for_timeout(600)
    pg.goto(U + '#/'); pg.wait_for_timeout(800)
    tap = lambda n: pg.get_by_role('navigation').get_by_role('link', name=n).click()
    for n in ('Activity', 'Budget', 'Bills', 'Settings', 'Home', 'Budget'):
        pg.evaluate('scrollTo(0, 700)'); pg.wait_for_timeout(250); before = pg.evaluate("document.querySelector('main h1').textContent.slice(0,9)")
        pg.evaluate(REC); tap(n); pg.wait_for_timeout(1000); f = pg.evaluate('__f'); new = [x for x in f if x['h1'] != before]
        wrong_scroll = [x for x in new if x['y'] != 0]; pill = [x['pill'] for x in f if x['pill'] is not None]; faded = [x for x in new if x['op'] < 0.99]
        ok = not wrong_scroll and max(pill) - min(pill) <= 1 and not faded; bad += not ok
        print('PASS' if ok else 'FAIL', n, '| frames shown at old scroll:', len(wrong_scroll), '| tab highlight vertical travel:', max(pill) - min(pill), 'px | see-through frames:', len(faded))
    b.close()
raise SystemExit(bad > 0)
