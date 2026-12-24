import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AiServiceConfig, PairingDishIdea } from '../../types/baking';
import {
  generatePairingIdeasWithAi,
  generatePairingRecipeWithAi,
  normalizeCulinaryAiRecipe,
  parsePairingSuggestionsPayload,
  toFriendlyPairingError
} from '../aiPairingService';
import { AiAbortError } from '../aiRecipeService';

const TEST_AI_CONFIG: AiServiceConfig = {
  baseUrl: 'https://api.deepseek.com',
  apiKey: 'test-key-123',
  model: 'deepseek-chat',
  enableWebSearch: false,
  imageBaseUrl: '',
  imageApiKey: '',
  imageModel: 'gpt-image-2.6-flare'
};

describe('aiPairingService AI 搭配与家常教程生成', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('解析 AI 搭配 JSON 时自动清洗字段并重算已有与再补材料', () => {
    const raw = JSON.stringify({
      formula: '香辣底料配吸汁淀粉菜，不用再放盐',
      ideas: [
        {
          title: '麻辣干锅藕片',
          kind: 'culinary',
          cooker: 'wok',
          minutes: 18,
          tasteTags: ['rice_killer'],
          coreIngredients: ['火锅底料', '莲藕', '土豆', '食用油'],
          oneLineTip: '煎焦更香'
        }
      ]
    });

    const parsed = parsePairingSuggestionsPayload(raw, ['火锅底料', '土豆'], 'pantry');
    expect(parsed.source).toBe('ai');
    expect(parsed.ideas).toHaveLength(1);
    expect(parsed.ideas[0].cookerLabel).toBe('炒锅');
    expect(parsed.ideas[0].haveIngredients).toEqual(['火锅底料', '土豆']);
    // 食用油属于基础底料不应算在再补里
    expect(parsed.ideas[0].missingIngredients).toEqual(['莲藕']);
  });

  it('家常料理归一化自动设定 家常料理 分类、2人份基准与 savory 封面兜底', () => {
    const idea: PairingDishIdea = {
      id: 'hp_1',
      title: '麻辣干锅土豆片',
      kind: 'culinary',
      cooker: 'wok',
      cookerLabel: '炒锅',
      minutes: 20,
      tasteTags: ['rice_killer'],
      coreIngredients: ['火锅底料', '土豆'],
      haveIngredients: ['火锅底料'],
      missingIngredients: ['土豆'],
      oneLineTip: '外脆里糯'
    };

    const recipe = normalizeCulinaryAiRecipe(
      {
        name: '麻辣干锅土豆片',
        subtitle: '焦香下饭',
        ingredients: [
          { id: 'i1', name: '土豆', amount: 300, unit: '克', stepIndex: 1 },
          { id: 'i2', name: '火锅底料', amount: 40, unit: '克', stepIndex: 2 }
        ],
        steps: [
          { phase: '煎土豆', instruction: '小火煎至两面金黄', ingredientIds: ['i1'], timerMinutes: 6, cue: '边缘微焦' },
          { phase: '炒底料', instruction: '下火锅底料炒散裹匀', ingredientIds: ['i2'], timerMinutes: 0, cue: '红油裹匀' }
        ]
      },
      idea
    );

    expect(recipe.category).toBe('家常料理');
    expect(recipe.recipeKind).toBe('culinary');
    expect(recipe.baseMoldId).toBe('serving_2');
    expect(recipe.supportedMoldIds).toEqual(['serving_1', 'serving_2', 'serving_4']);
    expect(recipe.coverKey).toBe('savory');
    expect(recipe.noOven).toBe(true);
    expect(recipe.steps[0].timerPreset?.seconds).toBe(360);
  });

  it('换一批调用会把已看菜名传给模型避免重复，并支持 AbortController 取消', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  formula: '重口底料搭清甜时蔬最解腻',
                  ideas: [
                    {
                      title: '火锅底料焖豆角',
                      kind: 'culinary',
                      cooker: 'wok',
                      minutes: 15,
                      tasteTags: ['quick'],
                      coreIngredients: ['火锅底料', '豆角'],
                      oneLineTip: '豆角吸满油香'
                    }
                  ]
                })
              }
            }
          ]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await generatePairingIdeasWithAi(
      { ingredients: ['火锅底料'], excludeTitles: ['麻辣干锅土豆片'] },
      TEST_AI_CONFIG
    );
    expect(res.ideas[0].title).toBe('火锅底料焖豆角');
    const sentBody = String(fetchMock.mock.calls[0]?.[1]?.body ?? '');
    expect(sentBody).toContain('麻辣干锅土豆片');

    const ctrl = new AbortController();
    ctrl.abort();
    await expect(
      generatePairingIdeasWithAi({ ingredients: ['火锅底料'] }, TEST_AI_CONFIG, ctrl.signal)
    ).rejects.toBeInstanceOf(AiAbortError);
  });

  it('一键生成家常料理教程时无生图地址安全降级为 fallback 封面', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    name: '浓香火锅炒饭',
                    subtitle: '隔夜饭秒变大餐',
                    difficulty: 1,
                    totalMinutes: 12,
                    noOven: true,
                    tools: ['炒锅'],
                    ingredients: [
                      { id: 'ing1', name: '剩米饭', amount: 300, unit: '克', stepIndex: 1 },
                      { id: 'ing2', name: '火锅底料', amount: 30, unit: '克', stepIndex: 1 }
                    ],
                    steps: [
                      { phase: '大火翻炒', instruction: '底料炒化后下米饭翻炒均匀', ingredientIds: ['ing1', 'ing2'], timerMinutes: 3, cue: '米粒松散裹红油' }
                    ]
                  })
                }
              }
            ]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    const idea: PairingDishIdea = {
      id: 'hp_fried_rice',
      title: '浓香火锅炒饭',
      kind: 'culinary',
      cooker: 'wok',
      cookerLabel: '炒锅',
      minutes: 12,
      tasteTags: ['quick'],
      coreIngredients: ['火锅底料', '剩米饭'],
      haveIngredients: ['火锅底料', '剩米饭'],
      missingIngredients: [],
      oneLineTip: '隔夜饭最香'
    };

    const generated = await generatePairingRecipeWithAi(idea, ['火锅底料', '剩米饭'], TEST_AI_CONFIG);
    expect(generated.imageStatus).toBe('fallback');
    expect(generated.recipe.category).toBe('家常料理');
    expect(generated.recipe.coverKey).toBe('savory');
  });

  it('一键生成烘焙余料甜品教程时走烘焙模具审计并保留甜品分类', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    name: '丝滑焦糖奶冻',
                    subtitle: '消耗剩淡奶油零难度',
                    category: '布丁慕斯',
                    difficulty: 1,
                    totalMinutes: 15,
                    noOven: true,
                    tools: ['小奶锅'],
                    baseMoldId: 'cup_6',
                    ingredients: [
                      { id: 'i1', name: '淡奶油', amount: 120, unit: 'g', stepIndex: 1 },
                      { id: 'i2', name: '纯牛奶', amount: 180, unit: 'g', stepIndex: 1 }
                    ],
                    steps: [
                      { phase: '小火加热', instruction: '奶和奶油加热至微温融化吉利丁', ingredientIds: ['i1', 'i2'], timerMinutes: 3, cue: '无颗粒顺滑' },
                      { phase: '过筛冷藏', instruction: '过筛装杯后冷藏定型', ingredientIds: [], timerMinutes: 120, cue: '轻晃不流动' }
                    ]
                  })
                }
              }
            ]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    const idea: PairingDishIdea = {
      id: 'wc_milk_pudding',
      title: '丝滑焦糖奶冻',
      kind: 'baking',
      cooker: 'no_fire',
      cookerLabel: '免开火',
      minutes: 15,
      tasteTags: ['quick', 'mild'],
      coreIngredients: ['淡奶油', '纯牛奶'],
      haveIngredients: ['淡奶油'],
      missingIngredients: ['纯牛奶'],
      oneLineTip: '冷藏定型'
    };

    const generated = await generatePairingRecipeWithAi(idea, ['淡奶油'], TEST_AI_CONFIG);
    expect(generated.recipe.recipeKind).toBe('baking');
    expect(generated.recipe.category).toBe('布丁慕斯');
    expect(generated.recipe.baseMoldId).toBe('cup_6');
    expect(generated.recipe.sourceNote).toBe('搭一搭现配');
  });

  it('错误文案映射全部输出新手大白话中文，不泄漏英文技术词', () => {
    expect(toFriendlyPairingError(new Error('Failed to fetch'))).toContain('没连上网');
    expect(toFriendlyPairingError(new Error('HTTP 429 rate limit'))).toContain('过一分钟');
    expect(toFriendlyPairingError(new Error('401 Unauthorized'))).toContain('烤箱 → 高级');
    expect(toFriendlyPairingError(new Error('请先填写你的 AI API Key'))).toContain('密钥');
    expect(toFriendlyPairingError(new AiAbortError())).toBe('');
  });
});
