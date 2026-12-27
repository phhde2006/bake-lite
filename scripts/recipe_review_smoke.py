"""从预览构建逐步核对扩展库。只连接临时本机站点，使用独立的合成会话。"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright
from preview_smoke import button, serve, session


ROOT = Path(__file__).resolve().parents[1]


def preset_text(timer):
    minutes, seconds = divmod(timer['seconds'],60)
    duration = ' '.join(f'{n} {unit}' for n,unit in ((minutes,'分钟'),(seconds,'秒')) if n)
    return f"一键启动「{timer['label']}（{duration}）」"


def check_recipe(browser, origin, recipe):
    rid = recipe['id']
    ingredients = {i['id']: i for i in recipe['ingredients']}
    used = {i for s in recipe['steps'] for i in s['ingredientIds']}
    shared = {i for i in ingredients if sum(i in s['ingredientIds'] for s in recipe['steps']) > 1}
    active = dict(recipeId=rid, moldId=recipe['baseMoldId'], stepIdx=0, startedAt='2026-12-24',
                  checkedIngredientIds=[], suspended=False)
    # 当前配方制作会保存快照。缺少快照的旧版进度另由升级测试覆盖。
    timers = [dict(t, step=s['index'], id=f"{s['index']}:{t['id']}") for s in recipe['steps']
              for t in [s.get('timerPreset'), *s.get('additionalTimers', [])] if t]
    active['snapshot'] = dict(scale=1, moldName='原方模具', quantities=recipe['ingredients'], timers=timers,
                              temperature=recipe.get('baseTemp'), minutes=recipe.get('baseBakeMinutes'), sugarDelta=0)
    with session(browser, origin, active, seed_fields={'version':4}) as page:
        page.set_viewport_size({'width': 320, 'height': 640})
        main = page.locator('main').filter(has=page.locator('section'))
        card = main.locator('section').first
        if recipe.get('reviewNote'):
            expect(main).to_contain_text(recipe['reviewNote'])
        if recipe.get('heatWarning'):
            expect(main).to_contain_text(recipe['heatWarning'])
            expect(card).to_contain_text('请勿直接照做')
        button(page, '总表').click()
        dialog = page.get_by_role('dialog')
        expect(dialog).to_be_visible()
        expect(dialog.get_by_text('步骤未指明，请核对', exact=True)).to_have_count(int(set(ingredients) != used))
        for name in {i['name'] for i in ingredients.values()}:
            count = sum(i['name'] == name for i in ingredients.values())
            expect(dialog.get_by_text(name, exact=True)).to_have_count(count)
        page.keyboard.press('Escape')
        expect(dialog).to_have_count(0)
        for idx, step in enumerate(recipe['steps']):
            if idx:
                # 应用切步后有 350 毫秒防连按保护。
                page.wait_for_timeout(380)
                button(page, '下一步').click()
            expect(card).to_contain_text(step['instruction'])
            if (rid,idx + 1) in {('lib_020',1),('lib_105',3),('lib_265',1),('lib_328',3)}:
                expect(main).to_contain_text(step['visual']['cue'])
                expect(main).not_to_contain_text('右上切到底')
                expect(main).to_contain_text('完成判断标准')
            if step['visual']['illustrationKey'] == 'fold_good' and '翻拌' in step['instruction']:
                expect(main).to_contain_text('右上切到底')
            actual = card.locator('button:has(span.tabular-nums)').all_text_contents()
            expected = [ingredients[i]['name'] + ('总量' if i in shared else '') + f"{ingredients[i]['amount']:g}" + ingredients[i]['unit']
                        for i in step['ingredientIds']]
            assert actual == expected, (rid, idx + 1, actual, expected)
            assert ('请勿重复添加' in card.text_content()) == bool(shared.intersection(step['ingredientIds'])), (rid,idx+1,'分步总量提示异常')
            timers = ([step['timerPreset']] if step.get('timerPreset') else []) + step.get('additionalTimers', [])
            controls = card.get_by_role('button', name=re.compile('一键启动'))
            expect(controls).to_have_count(len(timers))
            assert [text.strip() for text in controls.all_text_contents()] == [preset_text(t) for t in timers], (rid, idx+1, '按钮文字或时长不符')
            setting = step.get('ovenTempBase') if not recipe.get('heatWarning') else None
            if setting:
                expect(card).to_contain_text(f'建议设定 {setting}℃')
            else:
                expect(card).not_to_contain_text('建议设定')
            assert main.evaluate('el => el.scrollWidth <= el.clientWidth + 1'), (rid, idx + 1, '横向溢出')
        if rid == 'lib_288':
            expect(card).to_contain_text('空气炸锅建议设定')
        if rid == 'lib_451':
            expect(main).to_contain_text('湿面糊')
        if rid == 'lib_381':
            expect(card).not_to_contain_text('二次烘烤')
        print('PASS', rid, len(recipe['steps']), 'steps,', len(ingredients), 'ingredients', flush=True)


def run_batch(origin, batch, channel):
    # 每个工作线程单独启动无头浏览器，每款配方使用独立访客上下文。
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, channel=channel)
        try:
            for recipe in batch:
                check_recipe(browser, origin, recipe)
        finally:
            browser.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--channel', help='例如 msedge-beta')
    parser.add_argument('--all', action='store_true', help='逐步核对扩展库全部配方')
    parser.add_argument('--jobs', type=int, choices=(1,2,3), default=1, help='并发无头浏览器数，默认 1')
    parser.add_argument('ids', nargs='*')
    args = parser.parse_args()
    if not __debug__:
        parser.error('不能使用 -O 跳过断言')
    if args.all and args.ids:
        parser.error('全库和指定 ID 只能选其一')
    library = json.loads((ROOT / 'src/data/recipes_500.json').read_text(encoding='utf-8'))
    recipes = {r['id']: r for r in library}
    ids = args.ids or ['lib_288', 'lib_451', 'lib_381', 'lib_494']
    selected = library if args.all else [recipes[rid] for rid in ids]
    jobs = min(args.jobs,len(selected))
    with serve(ROOT / 'dist') as origin, ThreadPoolExecutor(max_workers=jobs) as pool:
        tasks = [pool.submit(run_batch,origin,selected[i::jobs],args.channel) for i in range(jobs)]
        for task in tasks:
            task.result()
    print('核对完成',len(selected),'款',sum(len(r['steps']) for r in selected),'步')


if __name__ == '__main__':
    main()
