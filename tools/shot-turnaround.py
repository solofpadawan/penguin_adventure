import sys, json
from playwright.sync_api import sync_playwright
url, out = sys.argv[1], sys.argv[2]
logs=[]
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=["--use-gl=angle","--use-angle=swiftshader","--ignore-gpu-blocklist","--enable-webgl"])
    pg = b.new_page(viewport={"width":1280,"height":720})
    pg.on("console", lambda m: logs.append([m.type, m.text]))
    pg.on("pageerror", lambda e: logs.append(["pageerror", str(e)]))
    pg.goto(url); pg.wait_for_function("window.__ready===true", timeout=120000); pg.wait_for_timeout(300)
    pg.screenshot(path=out)
    print(json.dumps({"nodes": pg.evaluate("window.__nodes"), "logs": logs}, indent=1))
    b.close()
