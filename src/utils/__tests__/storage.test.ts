import { describe, expect, it } from 'vitest';
import { createDefaultAiConfig, createInitialState, exportBackupJson, parseBackupJson } from '../storage';
import { parseVoiceTranscript } from '../kitchenDevice';

describe('storage 本地备份、空净初始态与语音口令解析', () => {
  it('首次安装默认保持纯净空微调本与 0℃ 待校准烤箱，并正确初始化智谱默认配置', () => {
    const init = createInitialState();
    const defaults = createDefaultAiConfig();
    expect(Object.keys(init.tweaks).length).toBe(0);
    expect(init.oven.offsetC).toBe(0);
    expect(init.oven.calibrated).toBe(false);
    expect(init.onboardingDone).toBe(false);
    expect(init.aiConfig.baseUrl).toContain('bigmodel.cn');
    expect(init.aiConfig.model).toBe('glm-5.3-flash');
    expect(init.aiConfig.apiKey).toBe(defaults.apiKey);
    expect(init.aiConfig.imageBaseUrl).toBe(defaults.imageBaseUrl);
    expect(init.aiConfig.imageApiKey).toBe(defaults.imageApiKey);
  });

  it('导出 JSON 备份时自动脱敏 API Key，并可无损恢复用户档案', () => {
    const initial = createInitialState();
    initial.oven.name = '柏翠 K55 测试烤箱';
    initial.oven.offsetC = 20;
    initial.oven.customMolds = [
      { id: 'custom_1', name: '7寸圆模', spec: '直径 18厘米圆模', factorFrom6Inch: 1.44, isCustom: true }
    ];
    initial.works = [
      {
        id: 'w_1',
        title: '提拉米苏成品',
        recipeId: 'tiramisu',
        recipeName: '免烤经典提拉米苏',
        createdAt: '2026-12-09',
        rating: 5,
        photoDataUrl: 'data:image/jpeg;base64,abc',
        note: '超好吃'
      }
    ];
    initial.aiConfig.apiKey = 'sk-secret-test-key';
    initial.aiConfig.imageApiKey = 'sk-secret-image-key';

    const json = exportBackupJson(initial);
    expect(json).not.toContain('sk-secret-test-key');
    expect(json).not.toContain('sk-secret-image-key');

    const parsed = parseBackupJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.state.oven.name).toBe('柏翠 K55 测试烤箱');
      expect(parsed.state.oven.offsetC).toBe(20);
      expect(parsed.state.oven.customMolds.length).toBe(1);
      expect(parsed.state.works.length).toBe(1);
      // 脱敏备份恢复后若密钥为空，自动回落至当前环境默认配置，不再暴露原自定义测试密钥
      expect(parsed.state.aiConfig.apiKey).not.toBe('sk-secret-test-key');
      expect(parsed.state.aiConfig.apiKey).toBe(createDefaultAiConfig().apiKey);
    }
  });

  it('对损坏或非法结构的备份 JSON 返回明确错误提示而非崩溃', () => {
    const badJson = parseBackupJson('{not valid json');
    expect(badJson.ok).toBe(false);

    const wrongShape = parseBackupJson(JSON.stringify({ hello: 'world' }));
    expect(wrongShape.ok).toBe(false);
  });

  it('导入包含失效 session、越界温差或非法图片的脏数据时自动清洗而不崩溃', () => {
    const dirty = {
      oven: {
        name: '测试炉',
        offsetC: 99,
        ownedMoldIds: ['deleted_mold'],
        customMolds: [{ id: 'toString', name: '恶意键', factorFrom6Inch: 1 }]
      },
      works: [
        { id: 'bad_w', title: '非法图', photoDataUrl: 'javascript:alert(1)', rating: 9, note: '' }
      ],
      session: {
        recipeId: 'non_existent_recipe',
        moldId: 'round_6',
        stepIdx: 99,
        useMyTweak: false,
        checkedIngredientIds: [],
        suspended: true,
        startedAt: ''
      }
    };
    const res = parseBackupJson(JSON.stringify(dirty));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.state.oven.offsetC).toBe(30);
      expect(res.state.oven.ownedMoldIds).toEqual(['round_6']);
      expect(res.state.oven.customMolds.length).toBe(0);
      expect(res.state.works.length).toBe(0);
      expect(res.state.session).toBeNull();
      expect(res.state.aiConfig.imageApiKey).toBe(createDefaultAiConfig().imageApiKey);
    }
  });

  it('厨房免手语音口令解析准确匹配核心动作', () => {
    expect(parseVoiceTranscript('下一步')).toBe('next');
    expect(parseVoiceTranscript('请返回上一步')).toBe('prev');
    expect(parseVoiceTranscript('帮我开始计时')).toBe('timer');
    expect(parseVoiceTranscript('看状态图')).toBe('status');
    expect(parseVoiceTranscript('打开配料总表')).toBe('ingredients');
    expect(parseVoiceTranscript('知道了关闭提醒')).toBe('dismiss');
    expect(parseVoiceTranscript('今天天气不错')).toBeNull();
  });
});
