"""预览站回归。独立浏览器会话、合成数据，拒绝对外联网，安卓桥为模拟实现。"""
import argparse
from contextlib import ExitStack
import json
from pathlib import Path
import re
import socket
import time
import traceback
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright
from preview_smoke import button, serve, session
from qa_backup import make_fixture, verify


# 只统计网页与壳的交互。系统通知和权限对话框须在独立安卓设备另验。
BRIDGE = """
window.qa = {sync:[], claimed:[], played:[], actions:[]};
window.BakeLiteNative = {
  syncKitchenTimers(payload) {qa.sync.push(JSON.parse(payload));},
  claimKitchenAlarm(key) {qa.claimed.push(key); return 'delivered';},
  triggerKitchenAlarm(label) {qa.played.push(label);},
  stopKitchenAlarm() {},
  kitchenReminderMode() {return 'inexact';},
  configureKitchenReminders(action) {qa.actions.push(action);}
};
"""


def wait_for_session(page, rid, timer_count, *, checked=None, paused_total=None):
    page.wait_for_function("""([id,count,checked,pausedTotal]) => new Promise((resolve, reject) => {
      const req = indexedDB.open("bakelite_kitchen_db");
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const read = db.transaction("kv").objectStore("kv").get("app_state");
        read.onerror = () => { db.close(); reject(read.error); };
        read.onsuccess = () => {
          db.close();
          const s = read.result?.session;
          resolve(s?.recipeId === id && (s.timers ?? []).length === count
            && (checked === null || s.checkedIngredientIds?.includes(checked))
            && (pausedTotal === null || s.timers?.some(t => t.running === false && t.total === pausedTotal)));
        };
      };
    })""", arg=[rid, timer_count, checked, paused_total])


def cooking(timers):
    return dict(recipeId='chiffon', moldId='round_6', stepIdx=0, startedAt='2026-12-24',
                checkedIngredientIds=[], suspended=False, timers=timers)


def check_timer_layout(browser, origin):
    timers = [dict(id=f'{i}:t', label='长标签' + str(i) + 'A' * 45, theme='rest',
                   total=72000, remaining=72000, running=False) for i in range(8)]
    with session(browser, origin, cooking(timers)) as page:
        page.set_viewport_size({'width': 320, 'height': 568})
        page.add_style_tag(content='html {font-size: 20px !important}')
        expect(button(page, '总表')).to_be_visible()
        main = page.locator('main').filter(has=page.locator('section'))
        height = main.evaluate('e => e.clientHeight')
        assert height >= 135, ('计时托盘挤掉操作区', height)
        button(page, '下一步').click()
        expect(page.get_by_text('步骤 2 / 6', exact=False).first).to_be_visible()
        tray = page.get_by_role('region', name='计时器列表')
        assert tray.evaluate('e => e.scrollWidth <= e.clientWidth + 1')
        tray.get_by_role('button').last.click()
        dialog = page.get_by_role('dialog')
        expect(dialog).to_contain_text('长标签7')
        assert dialog.evaluate('e => e.scrollWidth <= e.clientWidth + 1')
        button(dialog, '移除此计时器').click()
        expect(tray.get_by_role('button')).to_have_count(7)
    print('PASS  320×568，大字号与 8 个长标签计时器')


def check_shared_amounts(browser, origin):
    active = dict(recipeId='lib_020',moldId='round_8',stepIdx=0,startedAt='2026-12-24',
                  checkedIngredientIds=[],suspended=False)
    with session(browser, origin, active) as page:
        page.set_viewport_size({'width':320,'height':568})
        main = page.locator('main').filter(has=page.locator('section'))
        expect(main).to_contain_text('用擦皮器只擦取')
        expect(main).not_to_contain_text('正文保留原方用量')
        expect(main).not_to_contain_text('30g')
        orange = main.locator('button:has(span.tabular-nums)').filter(has_text='香橙皮')
        expect(orange).to_contain_text('总量53.4g')
        expect(main).to_contain_text('请勿重复添加')
        orange.click()
        button(page,'下一步').click()
        expect(main).to_contain_text('分4次加入常温打散蛋液')
        expect(orange).to_have_attribute('aria-pressed','true')
        expect(orange).to_contain_text('总量53.4g')
        button(page,'总表').click()
        dialog = page.get_by_role('dialog')
        expect(dialog.get_by_role('button').filter(has_text='香橙皮')).to_contain_text('第 1、2 步')
        assert dialog.evaluate('e => e.scrollWidth <= e.clientWidth + 1')
    # 另用有明确克数的正文核对换模提醒。
    library = json.loads((Path(__file__).resolve().parents[1] / 'src/data/recipes_500.json').read_text(encoding='utf-8'))
    berry = next(r for r in library if r['id'] == 'lib_037')
    active.update(recipeId=berry['id'], stepIdx=1, snapshot=dict(
        scale=1.78, moldName='八寸', timers=[], sugarDelta=0,
        quantities=[dict(i,amount=round(i['amount']*1.78,1)) for i in berry['ingredients']]))
    with session(browser, origin, active, seed_fields={'version':4}) as page:
        main = page.locator('main').filter(has=page.locator('section'))
        expect(main).to_contain_text('正文保留原方用量')
        expect(main).to_contain_text('40g细砂糖')
        expect(main).to_contain_text('50ml淡奶油')
    print('PASS  换模保留原文并标注总量，跨步勾选和总表用料步骤一致')


def check_old_progress(browser, origin):
    library = json.loads((Path(__file__).resolve().parents[1] / 'src/data/recipes_500.json').read_text(encoding='utf-8'))

    def active(rid, idx, temp, presets):
        r = next(r for r in library if r['id'] == rid)
        quantities = [{k:i[k] for k in ['id','name','unit','amount']} for i in r['ingredients']]
        snapshot = dict(scale=1,moldName='历史模具',temperature=temp,quantities=quantities,timers=presets,sugarDelta=0)
        return dict(recipeId=rid,moldId=r['baseMoldId'],stepIdx=idx,startedAt='2026-12-24',
                    checkedIngredientIds=['i1'],suspended=False,snapshot=snapshot)

    bun = active('lib_192',4,180,[dict(id='1:lib_192_t1',step=1,label='冷藏定型',theme='rest',seconds=7200)])
    bun['timers'] = [dict(id='1:lib_192_t1',label='旧进度',total=7200,remaining=222,theme='rest',running=False)]
    with session(browser, origin, bun) as page:
        expect(page.get_by_text('本步有新增计时',exact=False)).to_be_visible()
        button(page,'下一步').click()
        button(page,'一键启动「烘烤（30 分钟）」').click()
        wait_for_session(page,'lib_192',2)
        page.reload()
        tray = page.get_by_role('region',name='计时器列表')
        expect(tray).to_contain_text('旧进度')
        expect(tray).to_contain_text('03:42')
        expect(tray).to_contain_text('烘烤 180℃')

    with session(browser, origin, active('lib_288',3,165,[])) as page:
        expect(page.get_by_text('空气炸锅建议设定',exact=False).first).to_contain_text('180℃')
    old = active('lib_050',3,None,[dict(id='4:lib_050_t4',step=4,label='冷藏定型',theme='rest',seconds=7200)])
    with session(browser, origin, old) as page:
        expect(page.get_by_text('沿用记录的',exact=False)).to_contain_text('120 分钟')
        expect(page.get_by_text('沿用记录的',exact=False)).to_contain_text('360 分钟')
    print('PASS  旧计时保留与新增烘烤并存，空气炸锅温差修正，已存秒数差异可见')


def check_delivery(browser, origin):
    deadline = int(time.time() * 1000) - 1000
    active = cooking([dict(id='qa',label='已由系统通知',total=60,remaining=1,running=True,theme='rest',endsAt=deadline)])
    with session(browser, origin, active, init_script=BRIDGE) as page:
        expect(button(page, '知道了')).to_be_visible()
        page.wait_for_function('qa.claimed.length > 0')
        assert page.evaluate('qa.played') == []
        keys = page.evaluate('qa.claimed')
        assert len(keys) == 1 and json.loads(keys[0]) == [active['startedAt'],'qa',deadline]
        page.get_by_role('region', name='计时器列表').get_by_role('button').first.click()
        dialog = page.get_by_role('dialog')
        expect(dialog).to_contain_text('系统可能推迟通知')
        assert page.evaluate('qa.actions') == []
        button(dialog,'设置精确提醒').click()
        assert page.evaluate('qa.actions') == ['accuracy']
        button(dialog,'+1 分钟').click()
        expect(button(dialog,'暂停计时')).to_be_visible()
        page.wait_for_function('qa.sync.at(-1)?.[0]?.at > Date.now() + 50000')
        assert page.evaluate('qa.sync.at(-1)[0].key') != keys[0]
        button(dialog,'暂停计时').click()
        page.wait_for_function('qa.sync.at(-1)?.length===0')
        button(dialog,'继续计时').click()
        page.wait_for_function('qa.sync.at(-1)?.length===1')
        button(dialog,'移除此计时器').click()
        page.wait_for_function('qa.sync.at(-1)?.length===0')
        wait_for_session(page,'chiffon',0)
        assert page.evaluate('qa.played') == []
    # 第一项由系统通知，保留未读时第二项也必须立即触发前台播放。
    bridge = BRIDGE.replace("return 'delivered'", "return JSON.parse(key)[1] === 'old' ? 'delivered' : 'play'")
    now = int(time.time()*1000)
    def timer(key,label,end):
        return dict(id=key,label=label,total=60,remaining=4,running=True,theme='rest',endsAt=end)
    with session(browser,origin,cooking([timer('old','系统已通知',now-3000),
                 timer('new','第二个计时',now+3300)]),init_script=bridge) as page:
        expect(button(page,'知道了')).to_be_visible()
        page.wait_for_function("qa.played.includes('第二个计时')")
        alert = page.locator('.timer-alert-pulse')
        expect(alert).to_contain_text('共 2 项')
        expect(alert).to_contain_text('第二个计时')
        button(page,'知道了').click()
        expect(alert).to_contain_text('系统已通知')
        page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        assert page.evaluate('qa.played') == ['第二个计时']
        assert len(page.evaluate('qa.claimed')) == 2
    now = int(time.time()*1000)
    with session(browser,origin,cooking([timer('a','第一项',now-1),
                 timer('b','第二项',now-1)]),init_script=bridge) as page:
        expect(button(page,'知道了')).to_be_visible()
        assert page.evaluate('qa.played') == ['第一项、第二项']
        button(page,'知道了').click()
        expect(page.locator('.timer-alert-pulse')).to_contain_text('第二项')
        button(page,'知道了').click()
        wait_for_session(page,'chiffon',0)
        assert len(page.evaluate('qa.claimed')) == 2
        assert page.evaluate('qa.played') == ['第一项、第二项']
    print('PASS  模拟安卓桥，已通知不重响、后续与同时到期、加时重排、暂停与撤销')


def check_review_and_replace(browser, origin):
    deadline = int(time.time() * 1000) + 180000
    active = cooking([dict(id='qa',label='保留原进度',theme='oven',remaining=180,total=180,running=True,endsAt=deadline)])
    active['suspended'] = True
    warning = dict(id='qa_warning',name='警告回归样本',category='蛋糕',baseMoldId='round_6',
                   heatWarning='冷藏不能代替加热',ingredients=[dict(id='milk',name='牛奶',unit='ml',amount=40)],
                   steps=[dict(index=1,phase='准备材料',instruction='仅供核对',ingredientIds=['milk'])])
    with session(browser, origin, active, init_script=BRIDGE, seed_fields={'customRecipes':[warning]}) as page:
        page.set_viewport_size({'width':320,'height':640})
        def detail(title):
            page.locator('input[placeholder^=搜甜品]').fill(title)
            button(page, re.compile(title)).click()
        detail('覆盆子玫瑰慕斯')
        dialog = page.get_by_role('dialog')
        expect(button(page, re.compile('查看原步骤'))).to_have_count(0)
        button(page, re.compile('开始制作')).click()
        expect(dialog).to_contain_text('还有一份制作进度')
        button(dialog, '保留原进度').click()
        button(page, '返回').click()
        detail('警告回归样本')
        button(page, re.compile('查看原步骤')).click()
        expect(dialog).to_contain_text('冷藏不能代替加热')
        expect(dialog).to_contain_text('第 1 步 · 准备材料')
        button(dialog, '已另行核实安全做法，进入制作').click()
        expect(page.get_by_role('dialog',name='原步骤仅供核对')).to_have_count(0)
        expect(dialog).to_contain_text('还有一份制作进度')
        button(dialog, '保留原进度').click()
        expect(dialog).to_have_count(0)
        wait_for_session(page, 'chiffon', 1)
        button(page, '返回').click()
        detail('水蜜桃玫瑰千层派')
        button(page, re.compile('几点能吃')).click()
        expect(dialog).to_contain_text('重复擀折与冷藏')
        text = dialog.inner_text()
        assert 0 <= text.find('烘烤定型') < text.find('出炉放凉') < text.find('放凉后冷藏'), text
        page.keyboard.press('Escape')
        button(page, re.compile('开始制作')).click()
        expect(dialog).to_contain_text('还有一份制作进度')
        button(dialog, '保留原进度').click()
        wait_for_session(page, 'chiffon', 1)
        assert all(len(a)==1 and a[0]['at']==deadline for a in page.evaluate('qa.sync'))
        button(page, re.compile('开始制作')).click()
        button(dialog, '结束并开始新的').click()
        wait_for_session(page, 'lib_103', 0)
        page.wait_for_function('qa.sync.at(-1)?.length===0')
    print('PASS  查看原文不覆盖旧进度，倒排计划顺序，确认换方后才取消旧提醒')


def check_backup(browser, origin):
    old_keys = {'apiKey':'synthetic-chat','imageApiKey':'synthetic-image',
                'imageBaseUrl':'https://image.invalid'}
    with session(browser,origin,seed_fields={'aiConfig':old_keys}) as page:
        button(page,'烤箱').click()
        expect(page.get_by_text('旧密钥待确认',exact=True)).to_be_visible()
        button(page,'高级').click()
        dialog = page.get_by_role('dialog')
        expect(dialog.locator('input[type=password]')).to_have_count(0)
        button(dialog,'是我填写的，保留').click()
        expect(dialog.get_by_text('封面生图密钥',exact=True)).to_be_visible()
        button(dialog,'清除旧密钥').click()
        fields = dialog.locator('input[type=password]')
        expect(fields.first).to_have_value('synthetic-chat')
        expect(fields.last).to_have_value('')
        page.wait_for_function("""() => new Promise((resolve,reject) => {
          const req=indexedDB.open('bakelite_kitchen_db');
          req.onerror=()=>reject(req.error);
          req.onsuccess=()=>{
            const db=req.result, state=db.transaction('kv').objectStore('kv').get('app_state');
            state.onsuccess=()=>{
              db.close();
              const config=state.result.aiConfig;
              resolve(config.chatKeyConfirmed && config.apiKey==='synthetic-chat' && !config.imageApiKey);
            };
          };
        })""")
        page.reload()
        button(page,'烤箱').click()
        expect(page.get_by_text('已配置',exact=True)).to_be_visible()
        button(page,'高级').click()
        expect(fields.first).to_have_value('synthetic-chat')
        expect(fields.last).to_have_value('')
    print('PASS  旧密钥先暂停，保留对话、清除生图，重启不重复提示')
    with session(browser, origin) as page:
        button(page, '烤箱').click()
        def load(data):
            page.locator('input[type=file]').set_input_files({
                'name': 'qa_v3.json', 'mimeType': 'application/json',
                'buffer': json.dumps(data, ensure_ascii=False).encode('utf-8')
            })
        broken = make_fixture()
        broken['data']['session']['checkedIngredientIds'].append('lost_id')
        load(broken)
        expect(page.get_by_text('备份中有缺损记录', exact=False)).to_be_visible()
        expect(page.get_by_role('dialog')).to_have_count(0)
        expect(page.get_by_text('试用烤箱', exact=True)).to_be_visible()
        load(make_fixture())
        dialog = page.get_by_role('dialog')
        expect(dialog).to_contain_text('合成烤箱🍎')
        button(dialog, '确认恢复').click()
        expect(dialog).to_have_count(0)
        page.reload()
        button(page, '烤箱').click()
        expect(page.get_by_text('合成烤箱🍎', exact=True)).to_be_visible()
        button(page, '导出备份').click()
        with page.expect_download() as download:
            button(dialog, '下载备份文件').click()
        exported = json.loads(download.value.path().read_text(encoding='utf-8-sig'))
        verify(exported)
        page.keyboard.press('Escape')
        expect(dialog).to_have_count(0)
        count_records = """() => new Promise((resolve,reject)=>{
          const request = indexedDB.open('bakelite_kitchen_db');
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const db = request.result;
            const tx = db.transaction(['kv','media']);
            const rev = tx.objectStore('kv').get('revision');
            const state = tx.objectStore('kv').get('app_state');
            const size = tx.objectStore('media').count();
            tx.oncomplete = () => {db.close(); resolve([rev.result,state.result.works.length,size.result]);};
            tx.onabort = () => reject(tx.error);
          };
        })"""
        baseline = page.evaluate(count_records)
        assert baseline[1] == 1 and baseline[2] >= 1
        for field in ['works','customRecipes','tweaks']:
            for missing in [True,False]:
                invalid = {**exported,'data':dict(exported['data'])}
                if missing:
                    del invalid['data'][field]
                else:
                    invalid['data'][field] = None
                # 等待上次提示消失，防止误把旧状态当作本次结果。
                warning = page.get_by_text('备份中有缺损记录', exact=False)
                expect(warning).to_have_count(0)
                load(invalid)
                expect(warning).to_be_visible()
                expect(dialog).to_have_count(0)
                assert page.evaluate(count_records) == baseline, field
        empty = {**exported,'data':{**exported['data'],'works':[]}}
        load(empty)
        expect(dialog).to_contain_text('1 → 0 张')
        page.keyboard.press('Escape')
        expect(dialog).to_have_count(0)
        assert page.evaluate(count_records) == baseline
        page.reload()
        expect(button(page,'烤箱')).to_be_visible()
        assert page.evaluate(count_records) == baseline
        print('PASS  缺失与 null 均保留照片、媒体行和数据库版本，显式空集合可预览且可取消')
        # 只破坏当前临时站点的合成图片长度，模拟一次未完整写入。
        size_check = """damage => new Promise((resolve, reject) => {
          const req = indexedDB.open("bakelite_kitchen_db");
          req.onerror = () => reject(req.error);
          req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction(["kv","media"], damage ? "readwrite" : "readonly");
            const store = tx.objectStore("media");
            const read = store.get("work:qa_photo");
            const rev = tx.objectStore("kv").get("revision");
            read.onsuccess = () => {
              if (damage) store.put({...read.result,sizeBytes: read.result.sizeBytes+1});
            };
            tx.oncomplete = () => {
              db.close();
              resolve([rev.result,read.result.sizeBytes-read.result.dataUrl.length]);
            };
            tx.onabort = () => reject(tx.error);
          };
        })"""
        revision, delta = page.evaluate(size_check, True)
        assert delta == 0
        page.reload()
        expect(page.get_by_role('alert')).to_contain_text('原数据已保留')
        button(page, '烤箱').click()
        assert page.evaluate(size_check,False) == [revision,1]
        load(make_fixture())
        button(dialog,'确认恢复').click()
        expect(dialog).to_have_count(0)
        expect(page.get_by_role('alert')).to_have_count(0)
        page.reload()
        expect(button(page,'烤箱')).to_be_visible()
        expect(page.get_by_role('alert')).to_have_count(0)
        new_revision, delta = page.evaluate(size_check,False)
        assert new_revision > revision and delta == 0
        page.wait_for_load_state('networkidle')
    print('PASS  损坏备份停止覆盖，合法旧备份恢复后刷新及重新下载')
    print('PASS  浏览器 IndexedDB 异常图片行保护，明确恢复后重新读取正常')


def check_offline(browser):
    active = dict(recipeId='lib_288', moldId='pan_28', stepIdx=3, startedAt='2026-12-24',
                  checkedIngredientIds=[], suspended=False)
    # 单独启站。先关闭站点再刷新，浏览器会话和已安装的离线缓存须保留到校验结束。
    with ExitStack() as pages:
        with serve(Path(__file__).resolve().parents[1] / 'dist') as origin:
            page = pages.enter_context(session(browser, origin, active, service_workers='allow'))
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            start = button(page, '一键启动「烘烤（15 分钟）」')
            expect(start).to_be_visible()
            page.wait_for_function('!!navigator.serviceWorker.controller')
            resources = page.evaluate("""async () => {
              const key = (await caches.keys()).find(k => k.startsWith('bakelite-shell-'));
              if (!key) return [];
              const cache = await caches.open(key);
              return (await cache.keys()).map(r => new URL(r.url).pathname);
            }""")
            assert '/index.html' in resources and any(p.startswith('/assets/recipes-library-') for p in resources)
            button(page, '杏仁片 50g').click()
            start.click()
            wait_for_session(page, 'lib_288', 1)
            tray = page.get_by_role('region', name='计时器列表')
            tray.get_by_role('button').first.click()
            button(page, '暂停计时').click()
            page.keyboard.press('Escape')
            wait_for_session(page, 'lib_288', 1, checked='i6', paused_total=900)
            page.wait_for_load_state('networkidle')

        target = urlparse(origin)
        with socket.socket() as sock:
            sock.settimeout(1)
            assert sock.connect_ex((target.hostname, target.port)) != 0, '测试站点仍可连接'
        page.context.set_offline(True)
        response = page.reload(wait_until='domcontentloaded')
        assert response and response.ok and response.from_service_worker
        expect(button(page, '杏仁片 50g')).to_have_attribute('aria-pressed', 'true')
        expect(tray).to_contain_text('已停')
        expect(tray).to_contain_text('烘烤 180℃')
        wait_for_session(page, 'lib_288', 1, checked='i6', paused_total=900)
        button(page, '上一步').click()
        expect(page.locator('main').filter(has=page.locator('section'))).to_contain_text('在平底锅中融化黄油，加入白糖')
        button(page, '总表').click()
        expect(page.get_by_role('dialog')).to_contain_text('核桃片')
        assert not errors, errors
    print('PASS  关闭独立站点并离线刷新，Service Worker 返回页面，勾选、暂停计时、翻步和总表可用')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--channel')
    args = parser.parse_args()
    if not __debug__:
        parser.error('不能使用 -O 跳过断言')
    with serve(Path(__file__).resolve().parents[1] / 'dist') as origin, sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, channel=args.channel)
        try:
            failures = []
            checks = (check_timer_layout, check_shared_amounts, check_old_progress, check_delivery,
                      check_review_and_replace, check_backup, check_offline)
            for check in checks:
                try:
                    if check is check_offline:
                        check(browser)
                    else:
                        check(browser, origin)
                except Exception:
                    failures.append(check.__name__)
                    traceback.print_exc()
            print(f'通过 {len(checks)-len(failures)}/{len(checks)} 项')
            if failures:
                raise AssertionError('失败项 ' + ', '.join(failures))
        finally:
            browser.close()


if __name__ == '__main__':
    main()
