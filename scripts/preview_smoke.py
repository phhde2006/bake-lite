"""Run after npm run build:preview. Only a disposable loopback origin is used.

Requires Python 3.10+ and Playwright Chromium. Run without -O.
Pass --timers to also click through the 36 timing cases from the 1.8.1 review.
"""
import argparse
import contextlib
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
import threading

from playwright.sync_api import expect, sync_playwright


# Recipe id, one-based step, seconds specified by the reviewed instructions.
TIMERS = [
    ("lib_026", 3, 60),
    ("lib_043", 4, 14400),
    ("lib_046", 1, 600),
    ("lib_058", 1, 300),
    ("lib_063", 4, 1800),
    ("lib_077", 4, 1800),
    ("lib_085", 1, 600),
    ("lib_105", 1, 1800),
    ("lib_108", 3, 1800),
    ("lib_142", 2, 10),
    ("lib_145", 3, 90),
    ("lib_161", 1, 300),
    ("lib_189", 1, 300),
    ("lib_193", 3, 600),
    ("lib_197", 2, 900),
    ("lib_200", 1, 600),
    ("lib_201", 4, 14400),
    ("lib_202", 3, 1800),
    ("lib_241", 1, 7200),
    ("lib_242", 1, 14400),
    ("lib_272", 2, 600),
    ("lib_279", 2, 300),
    ("lib_284", 3, 30),
    ("lib_284", 5, 20),
    ("lib_292", 4, 7200),
    ("lib_294", 3, 180),
    ("lib_317", 1, 30),
    ("lib_337", 2, 180),
    ("lib_357", 3, 1800),
    ("lib_365", 3, 1200),
    ("lib_423", 4, 900),
    ("lib_433", 1, 600),
    ("lib_448", 4, 1800),
    ("lib_486", 4, 14400),
    ("lib_487", 2, 60),
    ("lib_489", 3, 1800),
]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@contextlib.contextmanager
def serve(dist):
    if not (dist / 'index.html').is_file() or not (dist / 'sw.js').is_file():
        raise SystemExit("Run npm run build:preview first.")
    handler = functools.partial(QuietHandler, directory=str(dist))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield 'http://127.0.0.1:' + str(server.server_port)
        finally:
            server.shutdown()
            thread.join()


@contextlib.contextmanager
def session(browser, origin, active=None, *, init_script=None, service_workers='block', seed_fields=None):
    context = browser.new_context(
        viewport={'width': 390, 'height': 844}, locale='zh-CN',
        timezone_id='Asia/Shanghai', service_workers=service_workers,
    )
    context.set_default_timeout(9500)
    external = []

    def allow_local(route):
        if route.request.url.startswith(origin + '/'):
            route.continue_()
        else:
            external.append(route.request.resource_type)
            route.abort()

    context.route('**/*', allow_local)
    seed = dict(version=3, onboardingDone=True, oven={'name': '试用烤箱', 'offsetC': 0},
                works=[], tweaks={}, customRecipes=[], session=active)
    if seed_fields:
        seed.update(seed_fields)
    try:
        page = context.new_page()
        if init_script:
            page.add_init_script(init_script)
        page.goto(origin + '/manifest.webmanifest')
        page.evaluate('(v) => localStorage.setItem("bakelite_app_state_v2", v)', json.dumps(seed))
        page.goto(origin + '/')
        yield page
        assert not external, f'Unexpected external requests: {external}'
    finally:
        context.close()


def button(scope, label):
    return scope.get_by_role('button', name=label, exact=True).first


def check_preview(browser, origin):
    with session(browser, origin) as page:
        button(page, '烤箱').click()
        expect(page.get_by_text('离线可用', exact=True)).to_be_visible()
        button(page, '高级').click()
        dialog = page.get_by_role('dialog')
        expect(dialog.get_by_text('当前版本未预置对话密钥', exact=False)).to_be_visible()
        chat = dialog.locator('input[type=password]').first
        expect(chat).to_have_value('')
        chat.fill('synthetic-only')
        dialog.locator('input[type=url]').first.fill('https://example.invalid/v1')
        expect(chat).to_have_value('')
    with session(browser, origin) as page:
        button(page, '写新配方').click()
        page.locator('textarea').first.fill('红豆奶冻')
        button(page, '发送').click()
        expect(page.get_by_text('写新配方需要对话密钥', exact=False)).to_be_visible()
        expect(button(page, '恢复默认')).to_have_count(0)
    print('PASS  No embedded service key or external call, changed endpoint clears key')


def check_stock(browser, origin):
    with session(browser, origin) as page:
        button(page, '搭一搭').click()
        button(page, re.compile('备料试算')).click()
        dialog = page.get_by_role('dialog')
        expect(dialog).to_contain_text('5 项待盘点')
        stock = {'奶油奶酪': '180', '细砂糖': '65', '全蛋液': '2', '动物淡奶油': '100', '玉米淀粉': '12'}
        for name, amount in stock.items():
            dialog.get_by_label(name + '库存', exact=True).fill(amount)
        expect(dialog).to_contain_text('可做 4寸')
        button(dialog, re.compile('采购单')).click()
        expect(dialog).to_contain_text('70g')
        expect(dialog).to_contain_text('50g')
        dialog.get_by_role('checkbox').first.click()
        expect(dialog).to_contain_text('已勾选 1 / 2')
    print('PASS  6-inch shortages, available 4-inch mold, shopping progress')


def check_plan(browser, origin):
    with session(browser, origin) as page:
        title = '免烤箱经典提拉米苏'
        page.locator('input[placeholder^=搜甜品]').fill(title)
        button(page, re.compile(title)).click()
        button(page, re.compile('几点能吃')).click()
        dialog = page.get_by_role('dialog')
        dialog.locator('input[type=datetime-local]').fill('2030-01-02T01:00')
        expect(dialog).to_contain_text('01/01 20:35')
        dialog.get_by_role('checkbox').first.click()
        expect(dialog).to_contain_text('01/01 20:43')
    print('PASS  Overnight meal plan and recalculation')


def check_timers(browser, origin):
    history = json.loads((Path(__file__).resolve().parents[1] / 'src/data/recipe_history.json').read_text(encoding='utf-8'))
    for recipe_id, step, seconds in TIMERS:
        active = dict(recipeId=recipe_id, moldId='round_6', stepIdx=step - 1,
                      startedAt='2026-12-24', checkedIngredientIds=[], suspended=False)
        if recipe_id in history:
            active['stepIdx'] = 0
        with session(browser, origin, active) as page:
            if recipe_id in history:
                expect(page.get_by_text('续做前核对配方', exact=True)).to_be_visible()
                page.get_by_role('radio').nth(step - 1).check()
                button(page, f'已核对，从第 {step} 步继续').click()
            start = button(page, re.compile('一键启动'))
            minutes, rest = divmod(seconds, 60)
            if minutes:
                expect(start).to_contain_text(f'{minutes} 分钟')
            if rest:
                expect(start).to_contain_text(f'{rest} 秒')
            start.click()
            # Wait for the IndexedDB commit, then inspect the actual timer, not just the label.
            page.wait_for_function("""expected => new Promise((resolve, reject) => {
              const req = indexedDB.open("bakelite_kitchen_db");
              req.onerror = () => reject(req.error);
              req.onsuccess = () => {
                const db = req.result;
                const read = db.transaction("kv").objectStore("kv").get("app_state");
                read.onsuccess = () => {
                  db.close();
                  resolve(read.result?.session?.timers?.[0]?.total === expected);
                };
              };
            })""", arg=seconds)
        print('PASS ', recipe_id, step, seconds)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--timers', action='store_true')
    parser.add_argument('--channel', help='使用已安装的浏览器，例如 msedge-beta')
    args = parser.parse_args()
    if not __debug__:
        parser.error('不能使用 -O 跳过断言')
    dist = Path(__file__).resolve().parents[1] / 'dist'
    with serve(dist) as origin, sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, channel=args.channel)
        try:
            check_preview(browser, origin)
            check_stock(browser, origin)
            check_plan(browser, origin)
            if args.timers:
                check_timers(browser, origin)
        finally:
            browser.close()


if __name__ == '__main__':
    main()
