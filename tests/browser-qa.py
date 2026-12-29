"""Plays the built launcher in headless Chrome with synthetic saves only.

Usage: npm run build && python3 tests/browser-qa.py [screenshot directory] [part ...]
Needs Python Playwright and Chrome. It never touches a player's browser profile.
"""
import functools, http.server, json, pathlib, subprocess, sys, tempfile, threading
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
FIXTURES = json.loads(subprocess.run(['node', '--input-type=module', '-e', '''
import {boot} from './tests/harness.mjs';
import {snapshot,decode} from './dist/save.js';
import {TIDE_INITIAL,decodeTide} from './dist/tide.js';
import {newLateState,decodeLate} from './dist/late-state.js';
const h=boot(),u=h.a.state();
Object.assign(u,{quest:1,seals:[true,true,true]});
Object.assign(h.a.player,{x:11,z:-63,hp:1});
for(const e of h.a.enemies)if(e.id<9)e.hp=0;
const fight=structuredClone(snapshot(u,h.a.player,h.a.enemies,[]));decode(fight,h.a.enemies);
Object.assign(u,{quest:2,memories:[true,true],boss:true,bond:true,fracture:true,complete:true,ending:'rewrite'});
Object.assign(h.a.player,{x:0,z:7,hp:100});for(const e of h.a.enemies)e.hp=0;
const yuon=snapshot(u,h.a.player,h.a.enemies,[]);decode(yuon,h.a.enemies);
const sea=structuredClone(TIDE_INITIAL);Object.assign(sea,{arrival:true,introduced:true});
const seaEnd=structuredClone(sea);Object.assign(seaEnd,{gates:[true,true],foregate:true,boss:{defeated:true,rewritten:true}});
decodeTide(sea);decodeTide(seaEnd);
const snow=newLateState('mumyeong');Object.assign(snow,{arrived:true,player:{x:0,z:6,hp:100}});decodeLate(snow,'mumyeong');
const orbit=newLateState('hwanseong');Object.assign(orbit,{arrived:true,player:{x:0,z:6,hp:100}});decodeLate(orbit,'hwanseong');
console.log(JSON.stringify({fight,yuon,sea,seaEnd,snow,orbit}));
'''], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
KEYS = {'yuon': 'recommand-save-v1', 'swaehae': 'recommand-swaehae-v1',
        'mumyeong': 'recommand-mumyeong-v1', 'hwanseong': 'recommand-hwanseong-v1'}
failed = []


def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + name, detail)
    if not ok:
        failed.append(name)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT / 'release'))
threading.Thread(target=server.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{server.server_port}/PLAY-RECOMMAND.html?qa='


class Game:
    """One launcher page with its own save space."""

    def __init__(self, browser, name, saves, view=(1280, 800)):
        self.name, self.errors = name, []
        self.context = browser.new_context(viewport={'width': view[0], 'height': view[1]}, accept_downloads=True)
        self.context.route('**/favicon.ico', lambda route: route.fulfill(status=204))
        self.page = self.context.new_page()
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.on('console', lambda m: self.errors.append(m.text) if m.type == 'error' else None)
        saves = {KEYS[planet]: json.dumps(FIXTURES[fixture]) for planet, fixture in saves.items()}
        self.page.add_init_script("if(top===self&&!sessionStorage.seeded){sessionStorage.seeded=1;for(const [k,v] of "
                                  "Object.entries(%s))localStorage.setItem('recommand-qa:%s:'+k,v);}" % (json.dumps(saves), name))
        self.page.goto(BASE + name)
        self.page.wait_for_function("!document.getElementById('playJourney').disabled")

    @property
    def frame(self):
        return self.page.query_selector('#gameFrame').content_frame()

    def play(self):
        self.page.click('#playJourney')
        self.page.wait_for_function('childReady', timeout=90000)
        self.page.wait_for_timeout(1200)

    def saved(self, planet):
        return json.loads(self.page.evaluate('k=>localStorage.getItem(k)', f'recommand-qa:{self.name}:{KEYS[planet]}') or 'null')

    def hold(self, key, ms=500):
        self.page.keyboard.down(key)
        self.page.wait_for_timeout(ms)
        self.page.keyboard.up(key)
        self.page.wait_for_timeout(150)

    def shot(self, name):
        if SHOTS:
            SHOTS.mkdir(parents=True, exist_ok=True)
            self.page.screenshot(path=SHOTS / f'{name}.png')

    def close(self):
        check(self.name + ': no page errors', not self.errors, self.errors[:3] or '')
        self.context.close()


SEAM = '''async chapter=>{
 const bytes=Uint8Array.from(atob(musicClips[chapter]),c=>c.charCodeAt(0));
 const rate=48000,seconds=MUSIC_LOOP_SECONDS[chapter],context=new OfflineAudioContext(2,rate*4,rate);
 const buffer=prepareLoop(await context.decodeAudioData(bytes.buffer),seconds);
 const source=context.createBufferSource();source.buffer=buffer;source.loop=true;
 source.loopStart=MUSIC_LOOP_PADDING;source.loopEnd=MUSIC_LOOP_PADDING+seconds;
 source.connect(context.destination);source.start(0,source.loopEnd-2);
 const out=(await context.startRendering()).getChannelData(0);let quiet=1;
 for(let i=0;i+2400<out.length;i+=1200){let sum=0;for(let j=i;j<i+2400;j++)sum+=out[j]*out[j];quiet=Math.min(quiet,Math.sqrt(sum/2400));}
 return {fits:source.loopEnd<=buffer.duration,quiet:20*Math.log10(quiet)};
}'''


def music(browser):
    g = Game(browser, 'music', {})
    for chapter in ['theme', *KEYS]:
        seam = g.page.evaluate(SEAM, chapter)
        check(f'music: {chapter} repeats without a gap', seam['fits'] and seam['quiet'] > -36, f"{seam['quiet']:.1f}dB")
    g.page.click('.audioSettings summary')
    g.page.click('#musicToggle')
    g.page.wait_for_function('music.track')
    check('music: plays from the menu', g.page.evaluate('music.track.source.loop&&music.context.state') == 'running')
    g.close()


def harbor(browser):
    g = Game(browser, 'harbor', {'yuon': 'yuon', 'swaehae': 'sea'})
    g.play()
    sea = lambda: g.frame.evaluate('recommandSea.snapshot()')
    talking = lambda: g.frame.locator('#chapterDialog').is_visible()
    for _ in range(12):
        if sea()['player']['x'] < -3.6:
            break
        g.hold('a', 150)
    g.page.keyboard.press('e')
    g.page.wait_for_timeout(200)
    check('harbor: a neighbour starts talking', talking())
    g.page.keyboard.press('Escape')
    check('harbor: Escape during dialogue does not pause', not sea()['paused'] and talking())
    for _ in range(12):
        if not talking():
            break
        g.page.keyboard.press('Enter')
        g.page.wait_for_timeout(100)
    before = sea()['player']['x']
    g.hold('d')
    check('harbor: can walk after dialogue', sea()['player']['x'] - before > 1)
    g.close()
    g = Game(browser, 'harbor-end', {'yuon': 'yuon', 'swaehae': 'seaEnd'})
    check('harbor end: launcher offers Mumyeong', '무명' in g.page.inner_text('#playJourney'))
    g.page.click('#chapterPicker summary')
    g.page.click('#chapterPicker button[data-chapter=swaehae]')
    g.page.wait_for_timeout(800)
    if g.page.evaluate("document.getElementById('briefing').open"):
        g.page.click('#briefSkip')
    g.page.wait_for_function('childReady', timeout=30000)
    g.page.wait_for_timeout(1200)
    depart = g.frame.locator('#seaNextPlanet')
    check('harbor end: departure button and goal shown', depart.is_visible() and depart.is_enabled(), g.frame.inner_text('#chapterObjective'))
    g.shot('harbor-end')
    g.frame.click('#chapterPause')
    check('harbor end: departure waits while paused', depart.is_disabled())
    g.frame.click('#chapterPause')
    check('harbor end: departure returns after pause', depart.is_enabled())
    g.close()


def guardian(browser):
    g = Game(browser, 'guardian', {'yuon': 'fight'})
    g.play()
    snap = lambda: g.frame.evaluate('recommand.snapshot().player')
    for _ in range(150):
        if snap()['hp'] == 100:
            break
        g.page.wait_for_timeout(200)
    g.page.wait_for_timeout(400)
    player = snap()
    check('guardian: defeat wakes at the rest', player['hp'] == 100 and abs(player['x'] + 4) < 1 and abs(player['z'] + 60) < 1, player['z'])
    check('guardian: boss bar hidden at the rest', not g.frame.locator('#bossInfo').is_visible())
    g.shot('guardian-rest')
    g.page.wait_for_timeout(8000)
    check('guardian: rest stays safe', snap()['hp'] == 100)
    g.close()


def backup(browser):
    g = Game(browser, 'backup', {'yuon': 'yuon', 'swaehae': 'sea'})
    g.play()
    g.page.click('#journeyBackupOpen')
    g.page.wait_for_function("!document.getElementById('backupExport').disabled")
    with g.page.expect_download() as download:
        g.page.click('#backupExport')
    file = pathlib.Path(tempfile.mkdtemp()) / 'backup.json'
    download.value.save_as(file)
    g.page.click('#backupClose')
    x = lambda: g.frame.evaluate('recommandSea.snapshot().player.x')
    start = x()
    g.hold('d', 700)
    moved = x()
    check('backup: walking works right after closing the panel', moved - start > 1)
    g.page.wait_for_timeout(1500)
    g.page.click('#journeyBackupOpen')
    g.page.wait_for_function("!document.getElementById('backupExport').disabled")
    g.page.set_input_files('#backupFile', file)
    g.page.wait_for_function("!document.getElementById('backupApply').disabled")
    g.page.click('#backupApply')
    g.page.wait_for_timeout(500)
    g.page.wait_for_function('childReady', timeout=90000)
    g.page.wait_for_timeout(1200)
    check('backup: restore returns to the saved spot at once', abs(x() - start) < .3, f'{moved:.1f} -> {x():.1f}')
    g.page.click('#journeyBackupOpen')
    g.page.wait_for_function("!document.getElementById('backupUndo').disabled")
    g.page.click('#backupUndo')
    g.page.click('#backupUndoApply')
    g.page.wait_for_timeout(500)
    g.page.wait_for_function('childReady', timeout=90000)
    g.page.wait_for_timeout(1200)
    check('backup: undo returns to the later spot', abs(x() - moved) < .3, f'{x():.1f}')
    g.page.click('#journeyBackupOpen')
    g.page.wait_for_function("!document.getElementById('backupExport').disabled")
    check('backup: a used undo cannot run twice', g.page.is_disabled('#backupUndo'))
    g.close()


def planets(browser):
    for name, planet, saves in [('open-yuon', 'yuon', {'yuon': 'fight'}), ('open-swaehae', 'swaehae', {'yuon': 'yuon', 'swaehae': 'sea'}),
                                ('open-mumyeong', 'mumyeong', {'yuon': 'yuon', 'swaehae': 'seaEnd', 'mumyeong': 'snow'})]:
        g = Game(browser, name, saves)
        g.play()
        check(name + ': resumes in play', g.page.evaluate('selected') == planet)
        g.shot(name)
        g.close()


with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', args=['--autoplay-policy=user-gesture-required', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    for part in (music, harbor, guardian, backup, planets):
        if len(sys.argv) > 2 and part.__name__ not in sys.argv[2:]:
            continue
        try:
            part(browser)
        except Exception as error:
            check(part.__name__ + ' finished', False, repr(error)[:400])
    browser.close()
print('FAILED: ' + ', '.join(failed) if failed else 'All browser checks passed')
sys.exit(bool(failed))
