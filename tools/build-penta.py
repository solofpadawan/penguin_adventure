#!/usr/bin/env python3
import base64, sys
from playwright.sync_api import sync_playwright
URL = sys.argv[1]
OUT = sys.argv[2]
logs = []
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=["--use-gl=angle", "--use-angle=swiftshader", "--ignore-gpu-blocklist"])
    pg = b.new_page()
    pg.on("console", lambda m: logs.append(f"{m.type}: {m.text}"))
    pg.on("pageerror", lambda e: logs.append(f"pageerror: {e}"))
    pg.goto(URL)
    pg.wait_for_function("window.__done === true", timeout=180000)
    err = pg.evaluate("window.__err || null")
    if err:
        print("ERROR", err); print("\n".join(logs)); sys.exit(1)
    data = base64.b64decode(pg.evaluate("window.__glb"))
    open(OUT, "wb").write(data)
    print("wrote", OUT, len(data), "bytes")
    print("\n".join(logs))
    b.close()
