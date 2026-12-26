"""Clicks through the whole page in Microsoft Edge and writes tests/page-check.json.

  python -X utf8 tests/page.py --work DIR [--axe PATH/axe.min.js] [--shots DIR]

--work   a folder outside the project for the made-up test recordings and the downloads
--axe    a copy of axe-core that is already on this computer; without it axe is not run, and the result says so
Needs Playwright with Microsoft Edge, NumPy and ffmpeg. The page is opened from a file and over http on this computer only.
The sound is muted, but the calls play in real time, so a run takes a few minutes.
"""
import argparse, functools, http.server, json, os, re, subprocess, threading, time, wave
import numpy as np
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))).replace('\\', '/')
done, bad, facts = [], [], {}


def check(ok, name, more=''):
    (done if ok else bad).append(name + ('' if ok else ': ' + str(more)[:600]))
    if not ok:
        print('NOT OK', name, str(more)[:600], flush=True)


# ---------- made-up recordings ----------
def speech(ms, parts, sr, noise=0.0003, seed=1):
    r = np.random.default_rng(seed)
    x = noise * r.standard_normal(int(ms * sr / 1000))
    for a, b in parts:
        t = a
        while t < b:
            w = min(120 + r.random() * 200, b - t)
            i, n = int(t * sr / 1000), int(w * sr / 1000)
            k = np.arange(n)
            env = np.minimum(1, np.minimum(k, n - k) / (sr * 0.004))
            x[i:i + n] += 0.2 * env * (0.6 * r.standard_normal(n) + 0.5 * np.sin(2 * np.pi * 140 * k / sr))[:len(x[i:i + n])]
            t += w + 40
    return np.clip(x, -1, 1)


def wav(path, chans, sr):
    y = (np.stack(chans, 1) * 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(len(chans)); w.setsampwidth(2); w.setframerate(sr); w.writeframes(y.tobytes())


def recordings(work):
    f = lambda n: os.path.join(work, n).replace('\\', '/')
    sr = 8000
    caller, bot = [[2000, 4000], [6000, 8000]], [[300, 1300], [4600, 7000]]
    c, b = speech(10000, caller, sr), speech(10000, bot, sr, seed=2)
    wav(f('good.wav'), [c, b], sr)
    wav(f('mono.wav'), [c], sr)
    wav(f('twice.wav'), [c, c], sr)
    wav(f('noisy.wav'), [speech(10000, caller, sr, 0.25), b], sr)
    wav(f('some-noise.wav'), [speech(10000, caller, sr, 0.03), b], sr)
    wav(f('silent.wav'), [np.zeros(sr * 10), b], sr)
    wav(f('three.wav'), [c, b, c], sr)
    wav(f('long.wav'), [np.zeros(sr * 660)] * 2, sr)
    wav(f('quiet.wav'), [c * 10 ** (-30 / 20), b * 10 ** (-30 / 20)], sr)
    wav(f('leak.wav'), [np.clip(c + b * 10 ** (-10 / 20), -1, 1), np.clip(b + c * 10 ** (-10 / 20), -1, 1)], sr)
    wav(f('swapped.wav'), [b[:sr * 10], c], sr)
    okay = [[2000, 5000], [7200, 7650]], [[300, 1300], [6000, 10000]]
    wav(f('okay.wav'), [speech(12000, okay[0], sr), speech(12000, okay[1], sr, seed=2)], sr)
    with open(f('too-big.wav'), 'wb') as big: big.truncate(121 * 10 ** 6)
    open(f('text.wav'), 'w').write('This is a text, not a sound.')
    open(f('empty.mp3'), 'w').close()
    wav(f('no-samples.wav'), [np.zeros(0)] * 2, sr)
    # nine minutes: 45 times a caller turn with a pause, a cut-in in every third
    cs, bs = [], []
    for k in range(45):
        t = k * 12000
        cs += [[t + 1000, t + 3000], [t + 5000, t + 6500]]
        bs += [[t + 3600, t + 6000]] if k % 3 == 0 else []
        bs += [[t + 7300, t + 10000]]
    wav(f('nine-minutes.wav'), [speech(540000, cs, sr), speech(540000, bs, sr, seed=3)], sr)
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', f('good.wav'), '-c:a', 'libmp3lame', '-b:a', '64k', f('good.mp3')], check=True)
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', f('good.wav'), '-c:a', 'adpcm_ms', f('adpcm.wav')], check=True)
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'lavfi', '-i', 'anoisesrc=d=720:a=0.01:r=44100', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '128k', f('twelve-minutes.mp3')], check=True)
    return f


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


CONTRAST = """() => {
  const rgb = s => (s.match(/[\\d.]+/g) || []).map(Number), lum = c => { const f = c.slice(0, 3).map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
  const back = e => { for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length === 3 || c[3] > 0) return c; } return [255, 255, 255]; };
  const out = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { const n = w.currentNode, e = n.parentElement; if (!n.data.trim() || !e.getClientRects().length || e.closest('svg,script,noscript,.unseen')) continue;
    const a = lum(rgb(getComputedStyle(e).color)), b = lum(back(e)); out.push([(Math.max(a, b) + .05) / (Math.min(a, b) + .05), n.data.trim().slice(0, 40)]); }
  out.sort((x, y) => x[0] - y[0]); return { count: out.length, lowest: out[0] };
}"""
SMALL = """() => [...document.querySelectorAll('button, select, input:not(.unseen), .file .button, nav a, .next a, summary, .check label')].filter(e => e.getClientRects().length).map(e => { const b = (e.type === 'checkbox' ? e.closest('label') : e).getBoundingClientRect(); return [e.id || e.textContent.trim().slice(0, 30), Math.round(b.width * 10) / 10, Math.round(b.height * 10) / 10]; })"""
WIDE = """() => { const W = document.documentElement.clientWidth; return { scroll: document.documentElement.scrollWidth, W, out: [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > W + 1 || r.left < -1) && !e.closest('.unseen, .skip, .rows thead, .stack thead th:first-child, svg') && !(e.closest('.scroll') && getComputedStyle(e.closest('.scroll')).overflowX === 'auto' && !e.matches('.scroll')); }).slice(0, 5).map(e => e.tagName + '#' + e.id + '.' + e.className + ' ' + Math.round(e.getBoundingClientRect().right)) }; }"""
CUT = """() => [...document.querySelectorAll('button, .button, h1, h2, h3, h4, p, dd, td, th, label, legend, select, li')].filter(e => e.getClientRects().length && !e.closest('.unseen, .rows thead, .stack thead th:first-child') && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).display !== 'inline').slice(0, 5).map(e => e.tagName + '#' + e.id + ' ' + e.textContent.trim().slice(0, 30) + ' ' + e.scrollWidth + '>' + e.clientWidth)"""

INSIDE = """s => s.map(q => [...document.querySelectorAll(q)].filter(e => e.getClientRects().length).map(e => { const r = e.getBoundingClientRect(); return [q, Math.round(r.top), Math.round(r.bottom), r.top >= 0 && r.bottom <= innerHeight]; })).flat()"""
FLAGS = """() => [...document.querySelectorAll('.lanes .mark')].filter(g => g.getClientRects().length).map(g => [g.querySelector('text').getBBox(), g.querySelector('rect').getBBox(), g.textContent]).filter(([t, r]) => t.x < r.x - .5 || t.x + t.width > r.x + r.width + .5).map(x => x[2])"""
TABLES = """() => [...document.querySelectorAll('.sheet table, .step table')].filter(t => t.getClientRects().length).filter(t => { const box = t.closest('.sheet') || t.closest('.step'), s = getComputedStyle(box); return t.getBoundingClientRect().right > box.getBoundingClientRect().right - parseFloat(s.paddingRight) - parseFloat(s.borderRightWidth) + 1; }).map(t => t.caption && t.caption.textContent)"""
OPEN = "() => { document.querySelectorAll('details').forEach(e => { e.open = true; }); }"
WARNING = 'Experimental. In our test on real recorded speech this rule found 120 of 140 cut-ins, and 7 of its 127 alarms were wrong. That is below the mark that we had set before the test.'
SECTION_11 = 'No person with a speech disability has tested this yet. We did not imitate anyone’s speech. The numbers about people who stutter come from published research, not from us. Before any operator uses this, people who stutter and people with dysarthria should be paid to test it and should be able to change the rules.'


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--work', required=True)
    p.add_argument('--axe')
    p.add_argument('--shots')
    a = p.parse_args()
    os.makedirs(a.work, exist_ok=True)
    f = recordings(a.work)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    urls = {'file': 'file:///' + ROOT + '/index.html', 'http': 'http://127.0.0.1:%d/index.html' % srv.server_port}
    with sync_playwright() as pw:
        br = pw.chromium.launch(channel='msedge', args=['--mute-audio'])
        facts['browser'] = 'Microsoft Edge ' + br.version

        def new(url, w=1280, h=800, ready=True, **k):
            ctx = br.new_context(viewport=dict(width=w, height=h), accept_downloads=True, **k)
            pg = ctx.new_page()
            pg.log, pg.net = [], []
            pg.on('console', lambda m: pg.log.append(m.type + ': ' + m.text) if m.type in ('error', 'warning') else None)
            pg.on('pageerror', lambda e: pg.log.append('error: ' + str(e)))
            pg.on('request', lambda r: pg.net.append(r.url[:120]))
            pg.goto(url)
            pg.wait_for_selector('html[data-ready=yes]')
            return pg

        text = lambda pg, s: pg.locator(s).inner_text()

        def until(pg, js, arg=None, limit=60):      # not wait_for_function: it uses eval, which the page's security rule blocks
            t = time.time()
            while not pg.evaluate(js, arg):
                if time.time() - t > limit: raise SystemExit('waited too long for ' + js)
                pg.wait_for_timeout(30)

        # ---------- the main path, from a file and over http, with the network switched off after loading ----------
        for mode, url in urls.items():
            pg = new(url)
            loaded = list(pg.net)
            check(all(u.startswith(url.rsplit('/', 1)[0]) or u.startswith('data:') for u in loaded), mode + ': loads only its own files', loaded)
            pg.net.clear()
            pg.context.set_offline(True)
            # screen 1
            check(text(pg, '#hear-length') == '15', mode + ': length of the call is measured')
            pg.click('#hear-play')
            check(text(pg, '#hear-play') == 'Stop', mode + ': Play becomes Stop')
            seen, t0 = set(), time.time()
            while pg.locator('#hear-question').is_hidden() and time.time() - t0 < 25:
                seen.add((pg.locator('#cap-caller').text_content(), pg.locator('#cap-bot').text_content()))
                pg.wait_for_timeout(60)
            check(('four one seven, two two nine.', 'Sorry, I did not catch that.') in seen, mode + ': captions show both speakers at once', seen)
            check(any('looks for the letter' in s[0] for s in seen), mode + ': the pause has a caption')
            pg.wait_for_timeout(150)
            check('question is ready' in text(pg, '#status'), mode + ': status message says the question is ready', text(pg, '#status'))
            check(pg.evaluate('document.activeElement.id') == 'hear-play', mode + ': focus stays on Play')
            pg.click('[data-answer=caller]')
            ans = text(pg, '#hear-answer')
            check(ans.startswith('The bot spoke after 0.6 seconds of silence, while the caller was in the middle of a sentence. We call that a cut-in.'), mode + ': answer with the measured silence', ans)
            check(text(pg, '#hear-rule') == 'A public rule for testing voice bots records it the other way round: the caller interrupted. In our 140 calls with a cut-in it recorded the caller in 34, nobody in 97 and the bot in 9. See the rule' and 'DeepEval 4.3.7' in text(pg, '#rule-status'), mode + ': the public rule, from the run of the real package', text(pg, '#hear-rule'))
            check('A free test that shows when a phone bot jumps into a caller’s pause.' in text(pg, '#hear .lead'), mode + ': the first screen says what this is')
            check(pg.locator('#hear-lanes .mark').count() == 1, mode + ': one cut-in mark')
            pg.click('#hear-patient')
            pg.wait_for_selector('#hear-price:not([hidden])', timeout=30000)
            check(text(pg, '#hear-price') == 'The caller finished. The price: 2.4 seconds more silence after every answer.', mode + ': price of the patient bot', text(pg, '#hear-price'))
            check('23.8 percent' in text(pg, '#hear-why') and 'organisations that want proof' in text(pg, '#hear-why') and pg.locator('#hear-why a').count() == 1, mode + ': why it matters and who it is for, with the source', text(pg, '#hear-why'))
            check(pg.locator('#hear-lanes .mark').count() == 0, mode + ': no cut-in mark for the patient bot')
            # screen 2
            pg.click('#try-toggle')
            pg.wait_for_timeout(300)
            pg.evaluate("document.querySelector('#status').textContent = ''")
            pg.click('#try-toggle')
            pg.wait_for_timeout(2330)
            check(text(pg, '#status') == '', mode + ': nothing is announced during the pause', text(pg, '#status'))
            pg.click('#try-toggle')
            res = text(pg, '#try-result')
            m = re.match(r'You paused for (\d\.\d) seconds\. (\d) of 5 settings would have cut in: (.+)\.$', res)
            check(bool(m) and 2.2 <= float(m[1]) <= 2.7 and m[2] == '3' and m[3] == '0.5, 0.6 and 1.5', mode + ': result of the pause', res)
            pg.wait_for_timeout(150)
            check(text(pg, '#status') == res, mode + ': the result is announced after the pause')
            pg.click('#try-finish')
            check(text(pg, '#try-result').startswith('You finished. You paused 1 time.'), mode + ': finished', text(pg, '#try-result'))
            # screen 3
            for sid, head, rows in (('sample-middle', 'Cut in 1 time in this recording', 4), ('sample-patient', 'No cut-ins found in this recording', 3), ('sample-hurried', 'Cut in 1 time in this recording', 4)):
                pg.click('#' + sid)
                pg.wait_for_selector('#%s[aria-pressed=true]' % sid)
                pg.wait_for_timeout(100)
                check(text(pg, '#result-headline') == head and pg.locator('#rows tbody tr').count() == rows, mode + ': ' + sid, (text(pg, '#result-headline'), pg.locator('#rows tbody tr').count()))
            pg.set_input_files('#file', f('good.wav'))
            until(pg, "() => document.querySelector('#result-name').textContent.includes('good.wav')")
            check(text(pg, '#result-headline') == 'Cut in 1 time in this recording', mode + ': own recording is judged')
            check(text(pg, '#result-caution').startswith(WARNING) and 'We take the first (left) channel as the caller. Is that right?' in text(pg, '#channels'), mode + ': own recording: the warning and the question about the channels', text(pg, '#result-caution'))
            check([u for u in pg.net if not u.startswith('blob:')] == [], mode + ': no request after loading', pg.net)
            check(pg.log == [], mode + ': no errors in the console', pg.log)
            facts['requestsWhileLoading_' + mode] = len([u for u in loaded if not u.startswith('data:')])
            facts['requestsAfterLoading_' + mode] = len(pg.net)
            pg.context.close()

        # ---------- details of screens 2 and 3 ----------
        pg = new(urls['file'])
        pg.click('#try-finish')
        check(text(pg, '#try-result') == 'Press Start talking first.', 'finish before start')
        pg.click('#try-toggle'); pg.click('#try-toggle'); pg.wait_for_timeout(200); pg.click('#try-toggle')
        check('None of the 5 settings would have cut in.' in text(pg, '#try-result'), 'short pause', text(pg, '#try-result'))
        pg.click('#try-toggle'); pg.wait_for_timeout(10300)
        check(text(pg, '#try-result') == 'Longer than every setting here.' and text(pg, '#try-count') == '10.0', 'a pause over 10 seconds stops the counter', text(pg, '#try-count'))
        pg.click('#try-toggle')
        check('more than 10 seconds' in text(pg, '#try-result') and '5 of 5' in text(pg, '#try-result'), 'after a pause over 10 seconds', text(pg, '#try-result'))

        cells = lambda n: pg.locator('#rows tbody tr').nth(n).locator('td').all_text_contents()
        check('Cut in on a pause' in ' '.join(cells(2)) and '0.6 s' in ' '.join(cells(2)), 'row of the cut-in', cells(2))
        check('Opening line' in ' '.join(cells(0)), 'row of the opening line', cells(0))
        check(text(pg, '#advice') == 'A wait of 2.1 seconds would leave no cut-ins in this call. Every finished answer would then cost 1.5 seconds more silence.' and pg.input_value('#wait-number') == '2.1' and (text(pg, '#left'), text(pg, '#extra')) == ('0', '+1.5 s'), 'step 3 starts with what would help', text(pg, '#advice'))
        now = pg.evaluate("() => { const r = s => document.querySelector(s).getBoundingClientRect(), a = r('#ruler'); return (r('#ruler-now span').left - a.left) / a.width * 6; }")
        check(abs(now - 0.6) < 0.06, 'the wait of now is marked on the scale', now)
        pg.fill('#wait-number', '0,6')
        check((text(pg, '#left'), text(pg, '#extra')) == ('1', 'none'), 'what-if at the current wait, typed with a comma', (text(pg, '#left'), text(pg, '#extra')))
        pg.fill('#wait-number', '3')
        check((text(pg, '#left'), text(pg, '#extra')) == ('0', '+2.4 s') and pg.input_value('#wait-range') == '3', 'what-if with 3 seconds', (text(pg, '#left'), text(pg, '#extra'), pg.input_value('#wait-range')))
        pg.wait_for_timeout(1000)
        check(text(pg, '#status') == 'Bot waits 3.0 seconds. Cut-ins left: 0. Extra silence: +2.4 s.', 'what-if is announced once', text(pg, '#status'))
        pg.fill('#wait-number', '2')
        check(text(pg, '#left') == '1', 'a pause as long as the wait is a cut-in')
        pg.fill('#wait-number', '99'); pg.press('#wait-number', 'Tab')
        check(pg.input_value('#wait-number') == '6.0', 'the number field stays in its range', pg.input_value('#wait-number'))
        pg.fill('#wait-number', '3')
        pg.check('#wait-patient')
        check((text(pg, '#left'), text(pg, '#extra')) == ('1', 'none before the first cut-in, then +2.4 s'), 'patient after the first cut-in', (text(pg, '#left'), text(pg, '#extra')))
        pg.uncheck('#wait-patient')
        pick = pg.locator('#rows tbody tr').nth(2).locator('select')
        pick.select_option('not')
        check(text(pg, '#result-headline') == 'No cut-ins found in this recording' and 'changed by tester' in ' '.join(cells(2)) and '1 row changed by tester.' in text(pg, '#result-note') and pg.locator('#test-lanes .mark').count() == 0, 'the tester has the last word')
        pg.wait_for_timeout(120)
        check(text(pg, '#status') == 'Row at 0:12.5: Not a cut-in. No cut-ins found in this recording.', 'a change is announced', text(pg, '#status'))
        pick.select_option('unsure')
        check('1 row marked' in text(pg, '#result-note'), 'cannot tell')
        go = pg.locator('#rows tbody tr').nth(2).locator('button')
        go.click(); pg.wait_for_timeout(700)
        check(go.inner_text() == 'Stop' and pg.locator('#test-lanes .playhead:not([display])').count() == 1, 'play from here')
        check(pg.locator('#hear-play').inner_text() == 'Play the call', 'only one sound at a time')
        check(pg.locator('#rows .piece svg.line').count() == 1 and pg.locator('#rows .piece .playhead:not([display])').count() == 1, 'a piece of the lanes in the row that is playing')
        pg.wait_for_timeout(3600)
        go.click()
        check(go.inner_text() == 'Play from here' and pg.locator('#rows .piece').count() == 0, 'stop')
        check('played' in cells(2)[2] and 'played' not in cells(1)[2], 'the row that was really played is marked', cells(2))
        # report
        pg.fill('#bot-name', 'Line <b>7</b>')
        pg.select_option('#route-person', 'Works'); pg.fill('#note-person', 'After "agent" & a wait'); pg.fill('#person-min', '2'); pg.fill('#person-sec', '30')
        pg.click('#report-open')
        rep = text(pg, '#report')
        for want in ('No cut-ins found in this recording', 'Line <b>7</b>', 'Hurried bot (0.6 s), 21.5 s', 'Cannot tell, changed by tester. The rule said: Cut-in', 'Works, 2 min 30 s', 'After "agent" & a wait', 'Not tested', 'Version of the rules', 'The tester also looked at a wait of 3.0 seconds', WARNING, 'Bot starts played by tester', '1 of 4', 'first (left) channel', 'No law we found sets a number of seconds'):
            check(want in rep, 'report has: ' + want, rep[:300])
        check(not re.search(r'compliant|certified|cut-ins in \d+ percent|hopMs', rep, re.I), 'report has no forbidden words and no percentage below 20 bot starts')
        with pg.expect_download() as d: pg.click('#report-html')
        d.value.save_as(f('report.html'))
        with pg.expect_download() as d: pg.click('#report-json')
        d.value.save_as(f('report.json'))
        j = json.load(open(f('report.json'), encoding='utf-8'))
        check(j['headline'] == 'No cut-ins found in this recording' and len(j['rows']) == 4 and j['rows'][2]['changedByTester'] and len(j['otherWaysIn']) == 4 and j['rulesVersion'] == '1.0', 'JSON report')
        check(j['experimental'] is True and j['warning'].startswith(WARNING) and j['ourTestOfTheRule']['found'] == 120 and j['playedByTester'] == 1 and j['rows'][2]['playedByTester'] and j['recording']['callerChannel'] == 'first', 'JSON report: the warning, the rows played and the channel of the caller', j['warning'])
        r = br.new_page(); rl = []
        r.on('console', lambda m: rl.append(m.text)); r.goto('file:///' + f('report.html'))
        check(r.locator('h1').inner_text() == 'No cut-ins found in this recording' and r.locator('svg.line').count() >= 1 and rl == [], 'downloaded report opens by itself', rl)
        check(WARNING in r.locator('body').inner_text(), 'downloaded report has the warning')
        r.pdf(path=f('report-file.pdf'), prefer_css_page_size=True)
        r.set_viewport_size(dict(width=320, height=600))
        check(r.evaluate("document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('table')].every(t => t.getBoundingClientRect().right <= innerWidth - 15)"), 'downloaded report fits 320 px')
        r.set_viewport_size(dict(width=1280, height=720))
        if a.shots: r.screenshot(path=os.path.join(a.shots, 'report-file.png'), full_page=True)
        r.close()
        # print: the report alone, then the script alone, as A4 PDF
        pg.evaluate("() => { window.printed = 0; window.print = () => { window.printed++; }; }")
        for btn, name in (('#report-print', 'print-report'), ('#card-print', 'print-script')):
            pg.click(btn)
            pg.emulate_media(media='print')
            vis = pg.evaluate("[...document.querySelectorAll('main > section, #test > *, header, footer')].filter(e => e.getClientRects().length).map(e => e.id)")
            check(vis == ['test', 'report' if 'report' in name else 'card'], name + ': only this part is printed', vis)
            pg.emulate_media(media='null')
            pg.pdf(path=f(name + '.pdf'), prefer_css_page_size=True)      # this also sends the afterprint event
        check(pg.evaluate('window.printed') == 2 and pg.evaluate("document.documentElement.dataset.print === undefined"), 'print is called and the page comes back')

        # ---------- files that must be refused, each with the right message ----------
        def load(name):
            pg.evaluate("document.querySelector('#file-error').textContent = ''")
            before = pg.evaluate("document.querySelector('#result-name').textContent")
            pg.set_input_files('#file', f(name))
            until(pg, "b => document.querySelector('#file-error').textContent || document.querySelector('#result-name').textContent !== b", before)
            pg.wait_for_timeout(120)
            return text(pg, '#file-error') if pg.locator('#file-error').is_visible() else None
        for name, want in (('mono.wav', 'only one channel'), ('text.wav', 'cannot read this kind of sound file'), ('empty.mp3', 'cannot read this kind of sound file'), ('adpcm.wav', 'WAV (16-bit PCM)'), ('too-big.wav', '121 MB. The limit is 120 MB'), ('no-samples.wav', ''), ('twice.wav', 'the same sound'),
                           ('silent.wav', 'no sound on the caller channel'), ('three.wav', 'has 3 channels'), ('long.wav', '11.0 minutes long. The limit is 10 minutes'), ('twelve-minutes.mp3', '12.0 minutes long')):
            msg = load(name)
            check(bool(msg) and want in msg and text(pg, '#status') == msg and '“Hurried bot (0.6 s)” is still open below.' in msg and pg.locator('#result').is_visible() and '1 row marked' in text(pg, '#result-note'), 'refused, and the open recording stays with its decisions: ' + name, msg)
            facts.setdefault('messages', {})[name] = msg
        # the notes about one bot do not slip into the report of the next one
        load('good.wav')
        check(pg.locator('#same-bot').is_visible() and 'Your 1 change to “Hurried bot (0.6 s)” is kept' in text(pg, '#kept') and pg.input_value('#bot-name') == 'Line <b>7</b>', 'another recording: the page asks if it is the same bot, and keeps the changes', text(pg, '#kept'))
        check('Nobody has confirmed that it is the same bot' in pg.locator('#report').text_content(), 'until then the report says so')
        pg.click('#same-clear')
        check(pg.input_value('#bot-name') == '' and pg.input_value('#note-person') == '' and pg.locator('#same-bot').is_hidden() and text(pg, '#route-person') and pg.evaluate("document.querySelector('#route-person').selectedIndex") == 0, 'the notes are cleared')
        leaves = "() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; }"
        check(pg.evaluate(leaves) is False, 'leaving without unsaved work: no question')
        pg.locator('#rows tbody tr').nth(1).locator('select').select_option('unsure')
        check(pg.evaluate(leaves) is True, 'leaving with unsaved work on an own recording: the browser asks')
        pg.click('#swap')
        check('Your 1 change is kept. Swap back' in text(pg, '#kept') and 'Cannot tell”.' not in text(pg, '#result-note'), 'swap keeps the changes', text(pg, '#kept'))
        pg.click('#swap')
        check('1 row marked “Cannot tell”.' in text(pg, '#result-note'), 'and swapping back brings them again', text(pg, '#result-note'))
        pg.click('#sample-hurried'); until(pg, "() => document.querySelector('#result-name').textContent.includes('Hurried')")
        check('1 row marked' in text(pg, '#result-note'), 'the changes to the first recording are back too', text(pg, '#result-note'))
        pg.fill('#person-min', '3')
        check(pg.locator('#person-hint').is_visible() and '3 min' not in pg.locator('#report').text_content(), 'a time without a result is not in the report')
        pg.once('dialog', lambda d: d.accept())
        pg.click('#new-test')
        check(pg.locator('#result').is_hidden() and pg.input_value('#person-min') == '', 'Start a new test clears everything')
        pg.click('#report-open')
        check(text(pg, '#report-error') == 'Choose a recording first.', 'no report without a recording')
        load('noisy.wav')
        check(text(pg, '#result-headline') == 'Not judged: too noisy' and 'We need at least 12 dB' in text(pg, '#result-note') and text(pg, '#rows-not') == text(pg, '#help-not') == 'Not available, because the recording is too noisy.' and pg.locator('#rows-body').is_hidden() and pg.locator('#help-body').is_hidden(), 'too noisy to judge', text(pg, '#result-note'))
        facts['messages']['noisy.wav'] = text(pg, '#result-headline') + '. ' + text(pg, '#result-note')
        pg.click('#report-open')
        check('Not judged: too noisy' in text(pg, '#report') and 'Every bot start' not in text(pg, '#report'), 'report of a noisy file')
        pg.click('#report-open')
        load('leak.wav')
        check(text(pg, '#result-headline') == 'Not judged: both channels carry the same voices' and 'Record each side separately.' in text(pg, '#result-note') and pg.locator('#rows-body').is_hidden(), 'voices on both channels: not judged', text(pg, '#result-headline'))
        load('quiet.wav')
        check(text(pg, '#result-headline') == 'Cut in 1 time in this recording' and 'The caller channel is very quiet. We made it' in text(pg, '#result-note') and '0.6 s' in ' '.join(cells(1)), 'a quiet recording gives the same answer, with a remark', text(pg, '#result-note'))
        load('swapped.wav')
        check('The caller speaks first here.' in text(pg, '#channel-hint'), 'swapped channels: the page asks', text(pg, '#channels'))
        for i, side in enumerate(('caller', 'bot')):
            pg.click('#hear-' + side); pg.wait_for_timeout(200)
            check(text(pg, '#hear-' + side) == 'Stop', 'hear one channel alone: ' + side)
            pg.click('#hear-' + side)
        pg.click('#swap')
        if pg.locator('#report').is_hidden(): pg.click('#report-open')
        check(text(pg, '#channel-hint') == '' and 'second (right) channel' in text(pg, '#channel-now') and 'swapped by tester' in pg.locator('#report').text_content(), 'after the swap the question is gone, and the report names the channel', text(pg, '#channels'))
        load('okay.wav')
        check('Short sound: listen' in ' '.join(cells(1)) and 'This cut-in rests on a caller sound shorter than 1 second.' in text(pg, '#result-note'), 'a short sound during a reply is marked', text(pg, '#result-note'))
        load('some-noise.wav')
        check('some noise on the caller channel' in text(pg, '#result-note') and pg.locator('#rows-body').is_visible(), 'some noise: judged with a warning', text(pg, '#result-note'))
        load('good.mp3')
        check(text(pg, '#result-headline') == 'Cut in 1 time in this recording', 'own MP3')
        pg.click('#swap')
        check('channels swapped' in text(pg, '#result-name') and 'Spoke over the caller' in text(pg, '#rows') and 'Cut in on a pause' not in text(pg, '#rows'), 'swap', text(pg, '#rows'))
        pg.click('#swap')
        check('Cut in on a pause' in text(pg, '#rows'), 'swap back')
        t0 = time.time()
        load('nine-minutes.wav')
        facts['nineMinuteFileSeconds'] = round(time.time() - t0, 1)
        check(text(pg, '#result-headline') == 'Cut in 15 times in this recording' and pg.locator('#rows tbody tr').count() == 60, 'nine-minute recording', (text(pg, '#result-headline'), pg.locator('#rows tbody tr').count()))
        check('60 bot starts checked, cut-ins in 25 percent of them.' in text(pg, '#result-note'), 'a percentage from 20 bot starts on', text(pg, '#result-note'))
        shown = lambda: pg.evaluate("[...document.querySelectorAll('#rows tr[data-row]')].filter(e => e.getClientRects().length).length")
        check(shown() == 15 and text(pg, '#rows-all') == 'Show all 60 bot starts', 'long recording: the rows that need an ear come first', (shown(), text(pg, '#rows-all')))
        pg.click('#rows-all')
        check(shown() == 60 and text(pg, '#rows-all') == 'Show only the 15 rows that need an ear', 'and all rows after a click', (shown(), text(pg, '#rows-all')))
        late = pg.locator('#rows tr[data-row]').nth(50).locator('button'); late.scroll_into_view_if_needed(); late.click(); pg.wait_for_timeout(500)
        q = pg.evaluate("() => { const r = document.querySelector('.piece svg').getBoundingClientRect(); return [r.top, r.bottom, innerHeight, r.width / document.querySelector('#rows table').getBoundingClientRect().width]; }")
        check(q[1] > 0 and q[0] < q[2] and q[3] > 0.95, 'the lanes move along next to a late row', q)
        if a.shots: pg.screenshot(path=os.path.join(a.shots, 'late-row.png'))
        late.click()
        pg.evaluate("() => { if (document.querySelector('#report').hidden) document.querySelector('#report-open').click(); }")
        heads = pg.locator('#report h5').all_text_contents()
        check(heads[:2] == ['The call', 'Cut-ins and changed rows'] and heads[-1] == 'Every bot start', 'long report: cut-ins first, the full table at the end', heads)
        few, more = pg.locator('#test-lanes svg').count(), text(pg, '#test-more')
        check(re.match(r'\d+ more cut-ins: show all \d+ lines$|Show the whole call', more) is not None, 'the button says how many cut-ins are hidden', more)
        pg.click('#test-more')
        check(few == 6 and pg.locator('#test-lanes svg').count() > 6, 'long recording: some lines first, then all', (few, pg.locator('#test-lanes svg').count()))
        if a.shots: pg.locator('#result').screenshot(path=os.path.join(a.shots, 'nine-minutes.png'))
        check(pg.log == [], 'details: no errors in the console', pg.log)
        pg.context.close()

        # ---------- evidence: what is shown is what data-results.js says ----------
        pg = new(urls['file'], 1440, 900)
        R = pg.evaluate('LMF_RESULTS')
        ch = R['parts']['partA']['chart']
        got = pg.evaluate("[...document.querySelectorAll('.blame tbody tr')].map(tr => [...tr.querySelectorAll('td')].map(td => [+td.textContent, td.querySelector('.bar') ? td.querySelector('.bar').getBoundingClientRect().width : 0]))")
        check([[c[0] for c in r] for r in got] == [r['n'] for r in ch['rows'] + [ch['other']]], 'chart: the numbers of the results file', got)
        scale = [c[1] / c[0] for r in got for c in r if c[0]]
        check(max(scale) - min(scale) < 0.02 * max(scale) and all((c[1] > 0) == (c[0] > 0) for r in got for c in r), 'chart: all bars have the same scale', got)
        words = lambda d: '%d %s %s' % (int(d[8:]), time.strftime('%B', time.strptime(d, '%Y-%m-%d')), d[:4])
        order = [p_['title'] for p_ in R['parts'].values()]
        check(pg.locator('#parts h4').all_text_contents()[:3] == order, 'evidence: the three parts in order')
        ev = text(pg, '#evidence')
        for p_ in R['parts'].values():
            check(all(s in ev for s in [p_['finding'], p_['question']] + p_['summary'] + p_['notes']) and (p_['status'].capitalize() + ', ' + words(p_['date'])) in ev, 'evidence: ' + p_['title'], p_['title'])
        check('These numbers describe the grid we chose, not how often it happens in real calls.' in ev and 'Mark not reached' in ev and R['protocol']['sha256'] in ev, 'evidence: the grid sentence, the missed mark and the plan')
        check(SECTION_11 in ev, 'evidence: the exact text about people with speech disabilities')
        check('Claude, an AI tool by Anthropic, wrote most of the code' in ev and 'Gennadiy Kozlov chose the task, set the rules and is responsible for it.' in ev, 'evidence: how this was made')
        check(all(s['text'] in ev for s in R['settings'] + R['research'] + R['rule'] + [R['standard']]) and words(R['settingsOpened']) in ev, 'evidence: settings, research, rule and the state of the standard')
        links = pg.evaluate("[...document.querySelectorAll('#evidence a')].map(a => a.getAttribute('href'))")
        check(all(s['url'] in links for s in R['settings'] + R['research'] + R['rule'] + [R['standard']]), 'evidence: every outside claim has its link', links)
        check(all(h.startswith(('https://', '#')) or os.path.exists(os.path.join(ROOT, h)) for h in links) and all(pg.locator(h).count() == 1 for h in links if h[0] == '#'), 'evidence: links inside the page and the folder have a target', links)
        raw = dict(re.findall(r'data-live="(\w+)">([^<]*)<', open(ROOT + '/index.html', encoding='utf-8').read()))
        live = pg.evaluate("Object.fromEntries([...document.querySelectorAll('[data-live]')].map(e => [e.dataset.live, e.textContent]))")
        check(live == raw and len(live) == 8, 'numbers inside sentences are those the page uses', (live, raw))
        pg.click('.whole summary')
        cells = pg.evaluate("[...document.querySelectorAll('.grid tbody td')].map(td => ['bot', 'caller', 'nobody'].map(w => td.querySelectorAll('i.' + w).length))")
        want = [c or [0, 0, 0] for h_ in R['parts']['partA']['grid']['halves'] for t_ in h_['tools'] for row in t_['cells'] for c in row]
        check(cells == want and pg.locator('.grid').first.is_visible(), 'grid: one mark for each call', cells)
        check(pg.log == [], 'evidence: no errors in the console', pg.log)
        pg.context.close()

        # ---------- other results: made-up numbers, only in this test ----------
        def fake(route):
            s = open(ROOT + '/data-results.js', encoding='utf-8').read()
            route.fulfill(content_type='text/javascript', body=s + "\nLMF_RESULTS.ruleCheck={status:'not run',tool:null,recorded:null};['partA','partC'].forEach(k=>{LMF_RESULTS.parts[k].tables=[];delete LMF_RESULTS.parts[k].chart;delete LMF_RESULTS.parts[k].grid;});LMF_RESULTS.protocol={file:'measure/protocol.json',all:'measure/RESULTS.md',sha256:'ab'.repeat(32),date:'2026-12-27'};LMF_RESULTS.deviations=['TEST'];Object.assign(LMF_RESULTS.parts.partB,{status:'done',date:'2026-12-27',pass:false,summary:['TEST 1 of 2.'],tables:[{caption:'TEST',columns:['A','B'],rows:[['x','1']],note:'TEST note'}],notes:['TEST weak']});")
        ctx = br.new_context(viewport=dict(width=390, height=800)); pg = ctx.new_page(); pg.route('**/data-results.js', fake); pg.goto(urls['http']); pg.wait_for_selector('html[data-ready=yes]')
        check('Done, 27 December 2026' in text(pg, '#parts') and pg.locator('#parts table').count() == 1 and 'TEST weak' in text(pg, '#parts') and 'We have not run the real package yet' in text(pg, '#rule-status'), 'filled results are shown')
        check(text(pg, '#file-check').startswith('Experimental'), 'a failed pass mark marks the upload as experimental')
        pg.click('#hear-skip'); pg.click('[data-answer=bot]')
        check('A public rule for testing voice bots, as we read it, records it the other way round: the caller interrupted.' in text(pg, '#hear-rule'), 'without a run of the real package, the rule is marked as our reading')
        check(pg.evaluate(WIDE)['out'] == [], 'filled results at 390 px: no sideways scrolling', pg.evaluate(WIDE))
        ctx.close()

        # ---------- keyboard only ----------
        pg = new(urls['file'], 1280, 720, reduced_motion='reduce')
        order, hidden, no_ring = [], [], []
        pg.keyboard.press('Tab')
        check(pg.evaluate('document.activeElement.className') == 'skip', 'the skip link is first')
        while len(order) < 120:
            pg.wait_for_timeout(15)
            e = pg.evaluate("""() => { const e = document.activeElement; if (!e || e === document.body) return null; const v = e.id === 'file' ? document.querySelector('#file-word') : e, r = v.getBoundingClientRect(), s = getComputedStyle(v);
              const mid = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)));
              return { name: e.id || e.getAttribute('aria-label') || e.textContent.trim().slice(0, 40), seen: r.bottom > 0 && r.top < innerHeight && !!mid && (v.contains(mid) || mid.contains(v)), ring: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 }; }""")
            if e is None:
                break
            order.append(e['name'])
            if not e['seen']: hidden.append(e['name'])
            if not e['ring']: no_ring.append(e['name'])
            pg.keyboard.press('Tab')
        total = pg.evaluate("[...document.querySelectorAll('a[href], button, input, select, summary')].filter(e => (e.getClientRects().length) && !e.disabled).length")
        facts['tabStops'] = len(order)
        check(len(order) == total, 'Tab reaches every control once', (len(order), total, order))
        check(hidden == [], 'the focused control is always in view', hidden)
        check(no_ring == [], 'the focus is always visible', no_ring)
        # the whole first screen, the trial, the slider and the report without a mouse
        pg.focus('#hear-play'); pg.keyboard.press('Enter'); pg.wait_for_timeout(500)
        check(text(pg, '#hear-play') == 'Stop', 'keyboard: play'); pg.keyboard.press('Space')
        check(text(pg, '#hear-play') == 'Play the call', 'keyboard: stop')
        pg.focus('#hear-skip'); pg.keyboard.press('Enter')
        check(pg.evaluate("document.activeElement.dataset.answer") == 'bot', 'keyboard: read the transcript, then answer')
        pg.keyboard.press('Space')
        check(pg.locator('#hear-answer').is_visible() and pg.evaluate("document.activeElement.dataset.answer") == 'bot', 'keyboard: answer, focus stays')
        pg.keyboard.press('Tab'); pg.keyboard.press('Tab'); pg.keyboard.press('Tab')
        check(pg.evaluate("document.activeElement.id") == 'hear-patient', 'keyboard: the next button follows', pg.evaluate("document.activeElement.id"))
        pg.focus('#try-toggle'); pg.keyboard.press('Space'); pg.keyboard.press('Space'); pg.wait_for_timeout(700); pg.keyboard.press('Space')
        check('2 of 5 settings would have cut in: 0.5 and 0.6.' in text(pg, '#try-result') and pg.evaluate("document.activeElement.id") == 'try-toggle', 'keyboard: try it', text(pg, '#try-result'))
        pg.focus('#wait-range')
        for _ in range(5): pg.keyboard.press('ArrowRight')
        check(pg.input_value('#wait-number') == '2.6' and pg.get_attribute('#wait-range', 'aria-valuetext') == '2.6 seconds', 'keyboard: slider', pg.input_value('#wait-number'))
        pg.keyboard.press('End')
        check(text(pg, '#left') == '0', 'keyboard: slider to the end')
        pg.focus('#report-open'); pg.keyboard.press('Enter')
        check(pg.locator('#report').is_visible() and pg.get_attribute('#report-open', 'aria-expanded') == 'true', 'keyboard: report')

        # ---------- structure ----------
        s = pg.evaluate("""() => { const h = [...document.querySelectorAll('h1,h2,h3,h4,h5')].filter(e => e.getClientRects().length).map(e => +e.tagName[1]);
          return { lang: document.documentElement.lang, h1: h.filter(x => x === 1).length, jumps: h.filter((x, i) => i && x > h[i - 1] + 1).length, live: document.querySelectorAll('[aria-live], [role=status], [role=alert], output').length,
            landmarks: ['header', 'nav', 'main', 'footer'].map(t => document.querySelectorAll('body > ' + t + ', body > header > ' + t).length), title: document.title,
            ids: [...document.querySelectorAll('[id]')].map(e => e.id).filter((x, i, a) => a.indexOf(x) !== i),
            noname: [...document.querySelectorAll('input, select')].filter(e => !e.labels?.length && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby')).map(e => e.id),
            th: [...document.querySelectorAll('th')].filter(e => !e.scope).length, autoplay: document.querySelectorAll('audio, video').length }; }""")
        check(s['h1'] == 1 and s['jumps'] == 0, 'headings in order', s)
        check(s['live'] == 1, 'one live region', s)
        check(s['landmarks'] == [1, 1, 1, 1] and s['lang'] == 'en', 'landmarks and language', s)
        check(s['ids'] == [] and s['noname'] == [] and s['th'] == 0, 'unique ids, names for all fields, scope on all table heads', s)
        pg.context.close()

        # ---------- sizes, contrast, reflow, axe ----------
        axe = open(a.axe, encoding='utf-8').read() if a.axe else None
        if axe:
            facts['axe'] = 'axe-core ' + re.search(r'axe v([\d.]+)', axe)[1]
            facts['axeRuns'] = []
        else:
            facts['axe'] = 'axe was not run'
        for w, h in ((320, 568), (390, 700), (768, 1024), (1024, 768), (1440, 900)):
            pg = new(urls['file'], w, h)
            fold = pg.evaluate("Math.round(document.querySelector('#hear-lanes').getBoundingClientRect().bottom)")
            facts.setdefault('lanesEndAtPx', {})['%dx%d' % (w, h)] = fold
            check(fold <= h, '%d x %d: heading, line, button and lanes fit on the first screen' % (w, h), fold)
            pg.click('#hear-skip'); pg.click('[data-answer=bot]'); pg.click('#report-open')
            pg.evaluate(OPEN)
            v = pg.evaluate(WIDE)
            check(v['scroll'] <= v['W'] and v['out'] == [], '%d px: no sideways scrolling' % w, v)
            check(pg.evaluate(CUT) == [], '%d px: no text is cut off' % w, pg.evaluate(CUT))
            check(pg.evaluate(TABLES) == [], '%d px: every table ends inside its sheet or step' % w, pg.evaluate(TABLES))
            check(pg.evaluate(FLAGS) == [], '%d px: the time in a red flag fits' % w, pg.evaluate(FLAGS))
            small = [x for x in pg.evaluate(SMALL) if x[1] < 43.9 or x[2] < 43.9]
            check(small == [], '%d px: buttons and fields are at least 44 by 44 px' % w, small)
            c = pg.evaluate(CONTRAST)
            facts.setdefault('lowestTextContrast', {})[str(w)] = [round(c['lowest'][0], 2), c['count']]
            check(c['lowest'][0] >= 4.5, '%d px: text contrast at least 4.5' % w, c)
            if w == 1440:                    # the colours of the pictures, from the style sheet: text 4.5, shapes 3
                lum = lambda c: sum(k * (v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4) for k, v in zip((.2126, .7152, .0722), [int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]))
                css = open(ROOT + '/style.css', encoding='utf-8').read()
                col = dict(re.findall(r'--(bg|ink|soft|cut|sheet): (#[0-9a-f]{6})', css))
                ratio = lambda x, y: round((max(lum(col[x]), lum(col[y])) + .05) / (min(lum(col[x]), lum(col[y])) + .05), 2)
                facts['colourContrast'] = {x + ' on ' + y: ratio(x, y) for x, y in (('ink', 'bg'), ('soft', 'bg'), ('cut', 'bg'), ('ink', 'sheet'), ('cut', 'sheet'), ('ink', 'cut'))}
                check(min(v for k, v in facts['colourContrast'].items() if k != 'ink on cut') >= 4.5, 'colours of text and shapes', facts['colourContrast'])
            if axe and w in (390, 1440):
                pg.evaluate(axe + '; undefined')
                r = pg.evaluate("axe.run(document, { resultTypes: ['violations', 'incomplete'] }).then(r => ({ v: r.violations.map(x => [x.id, x.impact, x.nodes.length, x.nodes[0].html.slice(0, 160)]), i: r.incomplete.map(x => [x.id, x.impact, x.nodes.length, x.nodes[0].any.concat(x.nodes[0].all).map(y => y.message).join(' ').slice(0, 200), x.nodes.slice(0, 4).map(n => n.target.join(' '))]), p: r.passes.length }))")
                facts['axeRuns'].append({'width': w, 'violations': r['v'], 'toCheckByHand': r['i'], 'rulesPassed': r['p']})
                check(r['v'] == [], '%d px: axe finds no violations' % w, r['v'])
            pg.context.close()
        for w in (1280, 640, 320):      # text at 200 percent, by the text size setting of the browser
            pg = new(urls['file'], w, 800)
            pg.context.new_cdp_session(pg).send('Page.setFontSizes', {'fontSizes': {'standard': 32, 'fixed': 26}})
            pg.reload()
            pg.wait_for_selector('html[data-ready=yes]')
            check(pg.evaluate("getComputedStyle(document.documentElement).fontSize") == '32px', 'text size is 200 percent')
            pg.click('#hear-skip'); pg.click('[data-answer=bot]'); pg.click('#report-open'); pg.evaluate(OPEN)
            pg.wait_for_timeout(200)
            v = pg.evaluate(WIDE)
            check(v['scroll'] <= v['W'] and v['out'] == [] and pg.evaluate(CUT) == [], 'text at 200 percent, %d px: nothing lost, no sideways scrolling' % w, (v, pg.evaluate(CUT)))
            if a.shots: pg.screenshot(path=os.path.join(a.shots, 'text200-%d.png' % w), full_page=True)
            pg.context.close()

        # ---------- a low window: captions, question and answer are inside it without scrolling by hand ----------
        for w, h in ((1366, 650), (1536, 730), (1440, 765), (390, 664), (360, 560)):
            pg = new(urls['file'], w, h, reduced_motion='reduce')
            size, seen = '%d x %d: ' % (w, h), {}
            def inside(step, *s):
                pg.wait_for_timeout(250)
                seen[step] = pg.evaluate(INSIDE, list(s))
                check(len(seen[step]) >= len(s) and all(x[3] for x in seen[step]), size + step, seen[step])
            pg.click('#hear-play'); inside('Stop button and captions while the call plays' if h > 600 else 'captions while the call plays', *(['#hear-play'] if h > 600 else []), '.captions')
            pg.wait_for_selector('#hear-question:not([hidden])', timeout=30000)
            inside('question and both buttons after the call', '#hear-question', '[data-answer=bot]', '[data-answer=caller]')
            check(pg.evaluate('document.activeElement.id') == 'hear-play', size + 'the focus did not move')
            pg.click('[data-answer=bot]'); inside('the whole answer and the next button', '#hear-answer', '#hear-rule', '#hear-patient')
            pg.click('#hear-patient'); pg.wait_for_selector('#hear-price:not([hidden])', timeout=30000)
            inside('the price', '#hear-price')
            if a.shots: pg.screenshot(path=os.path.join(a.shots, 'low-%d.png' % w))
            facts.setdefault('lowWindows', {})['%dx%d' % (w, h)] = seen
            pg.context.close()

        # ---------- on a phone the lanes stay in view while the second call plays ----------
        for w, h in ((390, 700), (320, 568)):
            pg = new(urls['file'], w, h)
            pg.click('#hear-skip'); pg.click('[data-answer=bot]')
            pg.click('#hear-patient'); pg.wait_for_timeout(1200)
            q = pg.evaluate("() => { const r = s => document.querySelector(s).getBoundingClientRect(), l = r('#hear-lanes'), b = r('#hear-patient'); return [Math.round(l.top), Math.round(l.bottom), Math.round(b.top), Math.round(b.bottom)]; }")
            check(q[2] >= 0 and q[3] <= h and q[0] >= (-1 if w == 390 else -60) and q[1] <= h, '%d x %d: the lanes and the Stop button are in view while the second call plays' % (w, h), q)
            facts.setdefault('secondCallInView', {})['%dx%d' % (w, h)] = q
            pg.click('#hear-patient')
            pg.context.close()

        # ---------- reduced motion, high contrast ----------
        pg = new(urls['file'], 390, 800, reduced_motion='reduce')
        pg.click('#hear-play')
        xs = set()
        for _ in range(40):
            xs.add(pg.evaluate("(document.querySelector('#hear-lanes .playhead:not([display])') || { getAttribute() {} }).getAttribute('transform')")); pg.wait_for_timeout(60)
        pg.click('#hear-play')
        check(1 <= len(xs) <= 5, 'reduced motion: the line moves once a second', xs)
        pg.click('#try-toggle'); pg.click('#try-toggle'); pg.wait_for_timeout(300)
        n0 = pg.evaluate("document.querySelectorAll('#try-rows .track rect').length"); pg.wait_for_timeout(500)
        w1 = pg.evaluate("[...document.querySelectorAll('#try-rows .track rect')].map(e => e.getAttribute('width'))"); pg.wait_for_timeout(300)
        w2 = pg.evaluate("[...document.querySelectorAll('#try-rows .track rect')].map(e => e.getAttribute('width'))")
        check(n0 == 0 and len(w1) == 2 and w1 == w2, 'reduced motion: the rows change without growing', (n0, w1, w2))
        check(pg.evaluate("getComputedStyle(document.documentElement).scrollBehavior") == 'auto', 'reduced motion: no smooth scrolling')
        pg.context.close()
        pg = new(urls['file'], 1280, 800, forced_colors='active', reduced_motion='reduce')
        pg.click('#hear-skip'); pg.click('[data-answer=bot]')
        fc = pg.evaluate("""() => { const f = s => getComputedStyle(document.querySelector(s)); return [f('body').backgroundColor, f('#hear-lanes rect.caller').fill, f('#hear-lanes rect.cut').stroke, f('#hear-play').backgroundColor, f('#hear-play').color]; }""")
        check(len({fc[0], fc[1], fc[2]}) == 3 and fc[3] != fc[4], 'high contrast mode: lanes and buttons keep different colours', fc)
        if a.shots:
            pg.screenshot(path=os.path.join(a.shots, 'forced-first.png'))
            pg.evaluate("document.querySelector('#result').scrollIntoView()"); pg.wait_for_timeout(300); pg.screenshot(path=os.path.join(a.shots, 'forced-test.png'))
            pg.evaluate("document.querySelector('#step-help').scrollIntoView()"); pg.wait_for_timeout(300); pg.screenshot(path=os.path.join(a.shots, 'forced-help.png'))
        pg.context.close()
        br.close()
    srv.shutdown()
    out = dict(checks=len(done) + len(bad), passed=len(done), failed=bad, facts=facts,
               notDone=['No screen reader was used (NVDA is not on this computer).', 'Only Microsoft Edge was used. Firefox and Safari were not tried.', 'Nobody with a disability has tested the page.', 'An automatic check is not proof of conformity.'], names=done)
    with open(os.path.join(ROOT, 'tests', 'page-check.json'), 'w', encoding='utf-8', newline='\n') as o:
        json.dump(out, o, indent=1, ensure_ascii=False); o.write('\n')
    print(len(done), 'of', len(done) + len(bad), 'checks passed')
    print(json.dumps(facts, ensure_ascii=False)[:3000])


main()
