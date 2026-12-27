"""Times forms opening on a processor slowed 6x, about a mid-range phone."""
import os
from playwright.sync_api import sync_playwright
U = os.environ.get('URL', 'http://localhost:4173/tally/'); SEED = os.environ.get('SEED', '/tmp/seed.json')
REC = """()=>{window.__g=[];window.__lt=0;new PerformanceObserver(l=>l.getEntries().forEach(e=>__lt+=e.duration)).observe({type:'longtask'});
addEventListener('click',()=>{const t0=performance.now();let last=t0;const s=()=>{const n=performance.now(),d=document.querySelector('dialog [data-panel]')?.getBoundingClientRect();__g.push({t:n-t0,gap:n-last,top:d?d.top:null});last=n;if(n-t0<1500)requestAnimationFrame(s)};requestAnimationFrame(s)},{once:true,capture:true})}"""
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_context(viewport=dict(width=390, height=844), has_touch=True, is_mobile=True, device_scale_factor=2).new_page()
    pg.goto(U + '#/settings/data'); pg.set_input_files('input[type=file]', SEED); pg.get_by_role('button', name='Replace everything').click(); pg.wait_for_timeout(600)
    pg.context.new_cdp_session(pg).send('Emulation.setCPUThrottlingRate', dict(rate=6))
    for route, name in (('/bills', 'Add bill'), ('/', 'Add bill'), ('/', 'Add expense'), ('/budget', 'Plan a category')):
        res = []
        for _ in range(3):
            pg.goto(U + '#/settings'); pg.wait_for_timeout(500); pg.goto(U + '#' + route); pg.wait_for_timeout(1800); pg.evaluate(REC); pg.get_by_role('button', name=name, exact=True).first.tap(); pg.wait_for_timeout(2600)
            g = pg.evaluate('__g'); seen = [x for x in g if x['top'] is not None]; rest = seen[-1]['top']; moving = [x for x in seen if x['top'] > rest + 2]
            res.append((seen[0]['t'], max(x['gap'] for x in g), len(moving), pg.evaluate('__lt'))); pg.keyboard.press('Escape'); pg.wait_for_timeout(700)
        res.sort(); m = res[1]; print(f'{route:8}{name:16} appears after {m[0]:4.0f} ms | longest freeze {m[1]:4.0f} ms | frames showing the slide {m[2]:3} | blocked {m[3]:4.0f} ms')
    b.close()
