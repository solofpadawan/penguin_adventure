#!/usr/bin/env python3
import json, sys, time
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/"
OUT = "/workspace/penguin-adventure/"
cons, errs = [], []
res = {}
def st(page): return page.evaluate("() => window.__game.getState()")
def wait_ticks(page, n, timeout=60000):
    t0 = st(page)['tick']
    page.wait_for_function(f"window.__game.getState().tick >= {t0+n}", timeout=timeout, polling=16)
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=["--use-gl=angle", "--use-angle=swiftshader", "--ignore-gpu-blocklist", "--enable-webgl", "--enable-webgl2", "--disable-gpu-sandbox"])
    page = b.new_page(viewport={"width": 1280, "height": 720})
    page.on("console", lambda m: cons.append({"type": m.type, "text": m.text}))
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto(URL, wait_until="domcontentloaded", timeout=30000)
    page.wait_for_function("window.__gameReady === true && window.__assetsReady === true", timeout=60000)
    s0 = st(page); res['start'] = {k: s0[k] for k in ('rest','time','speedVal','speedMps','fish','score')}
    # --- speed ramp: hold UP for 102 ticks -> 6
    page.evaluate("() => { window.__game.reset(); window.__game.setGod(true); }")
    t0 = st(page)['tick']
    page.evaluate("() => window.__game.setKey('ArrowUp', true)")
    page.wait_for_function(f"window.__game.getState().speedVal <= 6", timeout=30000, polling=16)
    t1 = st(page)['tick']
    res['ramp_23_to_6_ticks_observed'] = t1 - t0
    page.evaluate("() => window.__game.setKey('ArrowUp', false)")
    wait_ticks(page, 30)
    res['speed_held_after_release'] = st(page)['speedVal']
    # --- fish shot: crater + 3D fish mid-air while Penta jumps
    page.evaluate("() => { window.__game.setGod(true); window.__game.warpTo(564, {speedVal: 12, x: 0.3}); }")
    page.wait_for_function("window.__game.getState().flyingFish.some(f => f.t >= 40)", timeout=60000, polling=16)
    page.evaluate("() => window.__game.press('jump')")
    page.wait_for_function("window.__game.getState().y > 0.9", timeout=20000, polling=16)
    page.screenshot(path=OUT + "preview-stage1-fish.png")
    res['fish_shot_state'] = {k: v for k, v in st(page).items() if k in ('rest','speedVal','y','flyingFish','objects','action')}
    # --- catching a fish: stand where the ROM arc ends (left crater, penguin right of 0x46 -> fish drifts right)
    page.evaluate("() => { window.__game.setGod(true); window.__game.warpTo(566, {speedVal: 12, x: 2.7}); }")
    page.wait_for_function("window.__game.getState().fish >= 1", timeout=60000, polling=16)
    r = st(page); res['fish_catch'] = {'fish': r['fish'], 'score': r['score'], 'rest': r['rest']}
    # --- rules (no god)
    page.evaluate("() => { window.__game.setGod(false); window.__game.warpTo(437, {speedVal: 10, x: -2.5}); }")
    page.wait_for_function("window.__game.getState().action === 'stumble'", timeout=20000, polling=16)
    r = st(page); res['crack_hit'] = {'action': r['action'], 'rest': r['rest']}
    page.wait_for_function("window.__game.getState().action === 'run'", timeout=30000, polling=16)
    res['after_stumble_speedVal'] = st(page)['speedVal']
    page.evaluate("() => window.__game.warpTo(377, {speedVal: 10, x: 1.5})")  # 388:2B -> 0D (right), hit 375
    page.wait_for_function("window.__game.getState().action === 'fall'", timeout=20000, polling=16)
    wait_ticks(page, 40)
    page.evaluate("() => window.__game.press('jump')")
    page.wait_for_function("window.__game.getState().action === 'run'", timeout=20000, polling=16)
    res['crevasse_fall_and_climb'] = 'ok'
    res['crevasse_type_seen'] = [o for o in st(page)['objects']][:3]
    page.evaluate("() => window.__game.warpTo(337, {speedVal: 10, x: 3.4})")  # secret hole 0B inner right
    page.wait_for_function("window.__game.getState().action === 'room'", timeout=20000, polling=16)
    page.wait_for_function("window.__game.getState().action === 'run'", timeout=30000, polling=16)
    res['secret_room_toast_and_return'] = 'ok'
    # jump over a crack
    page.evaluate("() => window.__game.warpTo(437.6, {speedVal: 10, x: -2.5})")
    page.evaluate("() => window.__game.press('jump')")
    wait_ticks(page, 60)
    res['jump_over_crack_action'] = st(page)['action']
    # goal
    page.evaluate("() => window.__game.warpTo(3, {speedVal: 6})")
    page.wait_for_function("window.__game.getState().mode === 'clear'", timeout=20000, polling=16)
    page.wait_for_selector("#overlay:not(.hidden)", timeout=20000)
    res['clear_overlay'] = page.inner_text("#overlay .panel")
    page.screenshot(path=OUT + "preview-stage1-goal.png")
    page.keyboard.press("Enter")
    wait_ticks(page, 5)
    res['after_enter'] = {k: st(page)[k] for k in ('mode','rest','time')}
    # time over
    page.evaluate("() => { window.__game.warpTo(450); window.__game.setTime(1); }")
    page.wait_for_function("window.__game.getState().mode === 'timeover'", timeout=20000, polling=16)
    page.wait_for_selector("#overlay:not(.hidden)", timeout=20000)
    res['timeover_overlay'] = page.inner_text("#overlay .panel")
    page.keyboard.press("KeyR")
    wait_ticks(page, 5)
    res['after_R'] = {k: st(page)[k] for k in ('mode','rest','time')}
    # obstacle shots
    for name, d, x in [("preview-stage1-obstacles.png", 384, 1.2), ("preview-stage1-cracks.png", 443, 0.5), ("preview-stage1-goal-arch.png", 12, 0.0)]:
        page.evaluate(f"() => {{ window.__game.setGod(true); window.__game.warpTo({d}, {{speedVal: 25, x: {x}}}); }}")
        page.wait_for_timeout(700)
        page.screenshot(path=OUT + name)
        res[name] = {k: v for k, v in st(page).items() if k in ('rest','objects','time')}
    res['hud_text'] = page.inner_text("#topbar")
    b.close()
res['console_errors'] = [c for c in cons if c['type'] in ('error',)]
res['console_warnings'] = [c for c in cons if c['type'] == 'warning']
res['page_errors'] = errs
print(json.dumps(res, indent=1, ensure_ascii=False))
