"""生成隔离测试用的旧版合成备份，或比对恢复后导出的版本 4 文件。只使用项目图标和原配方。"""
import argparse
from base64 import b64encode
from hashlib import sha256
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def make_fixture():
    recipes = json.loads((ROOT / 'src/data/recipes_500.json').read_text(encoding='utf-8'))
    recipe = next(r for r in recipes if r['id'] == 'lib_407')
    recipe.update(id='qa_tea', name='测试茶冻', coverImage='/recipes/chiffon.webp')
    photo = b64encode((ROOT / 'public/icon-512.png').read_bytes()).decode('ascii')
    mold = dict(id='qa_mold', name='测试圆模', factorFrom6Inch=1.2, spec='合成数据', isCustom=True)
    log = dict(id='tea_log', date='2026-12-24', runNo=1, statusTag='完美定版',
               note='跨块测试🍰🫐奶冻' * 22000, sugarDelta=0, hasPhoto=True)
    # 暂停的短计时只用于测试，不修改配方时长。
    timers = [dict(id=f"{s['index']}:{s['timerPreset']['id']}", label='QA' + str(s['index']),
                   theme='rest', total=seconds, remaining=seconds, running=False)
              for s, seconds in zip((s for s in recipe['steps'] if s.get('timerPreset')), (18, 24, 90))]
    return dict(app='甜圈圈', schemaVersion=3, data=dict(
        version=3, onboardingDone=True,
        oven=dict(name='合成烤箱🍎', offsetC=10, calibrated=True, traits=['top_hot'],
                  ownedMoldIds=['round_6', 'qa_mold'], customMolds=[mold], defaultMoldId='qa_mold'),
        works=[dict(id='qa_photo', title='合成图标', photoDataUrl='data:image/png;base64,' + photo,
                    note='备份🫐', rating=5, createdAt='2026-12-24', recipeId='qa_tea')],
        tweaks={'qa_tea':dict(recipeId='qa_tea', activeLogId='tea_log', status='finalized', logs=[log])},
        customRecipes=[recipe], pantry=dict(stock={'牛奶|ml':185}, bought=['qa_item']),
        plans={'qa_tea':dict(target='2026-12-25T18:00', done=['plate'], minutes={'plate':5}, parallel=True)},
        session=dict(recipeId='qa_tea', moldId='round_6', stepIdx=1, checkedIngredientIds=['i1','i3'],
                     startedAt='2026-12-24T12:00:00Z', suspended=True, timers=timers, useMyTweak=False)))


def verify(actual):
    assert actual['app'] == '甜帮帮' and actual['schemaVersion'] == 4
    data = actual['data']
    expected = make_fixture()['data']
    assert data['version'] == 4
    for key in ('name', 'offsetC', 'ownedMoldIds', 'customMolds', 'defaultMoldId'):
        assert data['oven'][key] == expected['oven'][key], key
    for key in ('works', 'pantry', 'plans'):
        assert data[key] == expected[key], key
    for key, value in expected['session'].items():
        assert data['session'][key] == value, key
    for key, value in expected['tweaks']['qa_tea']['logs'][0].items():
        assert data['tweaks']['qa_tea']['logs'][0][key] == value, key
    assert not data['aiConfig']['apiKey'] and not data['aiConfig']['imageApiKey']
    recipe = data['customRecipes'][0]
    assert recipe['id'] == 'qa_tea'
    for field in ('ingredients', 'steps'):
        assert len(recipe[field]) == len(expected['customRecipes'][0][field])
    for ingredient, source in zip(recipe['ingredients'], expected['customRecipes'][0]['ingredients']):
        for field in ('id','name','amount','unit'):
            assert ingredient[field] == source[field], (ingredient['id'], field)
    for step, source in zip(recipe['steps'], expected['customRecipes'][0]['steps']):
        for field in ('index','phase','instruction'):
            assert step[field] == source[field], (step['index'], field)
        assert step['ingredientIds'] == source['ingredientIds']
        assert step.get('timerPreset', {}).get('seconds') == source.get('timerPreset', {}).get('seconds')
        assert step.get('additionalTimers', []) == source.get('additionalTimers', [])
    print('PASS  甜圈圈 v3 → 甜帮帮 v4，中文与表情、模具、微调、照片、计划、库存、暂停计时')
    print('图片数据 SHA-256', sha256(data['works'][0]['photoDataUrl'].encode('ascii')).hexdigest())


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--write', type=Path, help='创建新文件，不覆盖已有文件')
    mode.add_argument('--verify', type=Path, help='读取恢复后立即导出的合成备份')
    args = parser.parse_args()
    if not __debug__:
        parser.error('不能使用 -O 跳过断言')
    if args.write:
        with args.write.open('x', encoding='utf-8') as stream:
            json.dump(make_fixture(), stream, ensure_ascii=False)
        print(args.write, args.write.stat().st_size, 'bytes')
    else:
        verify(json.loads(args.verify.read_text(encoding='utf-8-sig')))
