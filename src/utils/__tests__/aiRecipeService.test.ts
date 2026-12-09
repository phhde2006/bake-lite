import { describe, expect, it } from 'vitest';
import {
  buildModelFallbackChain,
  buildRagExpertSystemPrompt,
  buildRecipeChefSystemPrompt,
  isZhipuQuotaOrLimitError,
  normalizeAndAuditAiRecipe,
  parseAiConsultPayload,
  resolveChatEndpoint
} from '../aiRecipeService';

describe('aiRecipeService 结构化规范与烘焙科学体检', () => {
  it('能够把 AI 返回的 JSON 规范化为标准轻焙配方，并自动补齐戚风倒扣防翻车提醒', () => {
    const { recipe, auditNotes } = normalizeAndAuditAiRecipe(
      {
        name: '红茶戚风蛋糕',
        subtitle: '伯爵茶香绵软',
        category: '蛋糕',
        difficulty: 2,
        totalMinutes: 70,
        noOven: false,
        baseMoldId: 'round_6',
        baseTemp: 150,
        baseBakeMinutes: 50,
        ingredients: [
          { id: 'egg', name: '鸡蛋', amount: 3, unit: '个', stepIndex: 1 },
          { id: 'sugar', name: '细砂糖', amount: 40, unit: 'g', isSugar: true, stepIndex: 2 },
          { id: 'flour', name: '低筋面粉', amount: 55, unit: 'g', stepIndex: 1 }
        ],
        steps: [
          { phase: '拌面糊', instruction: '混合蛋黄与低筋面粉', ingredientIds: ['egg', 'flour'] },
          { phase: '烤制出炉', instruction: '150度烤50分钟出炉即可', ovenTempBase: 150, timerMinutes: 50 }
        ]
      },
      '红茶戚风'
    );

    expect(recipe.isAiGenerated).toBe(true);
    expect(recipe.name).toBe('红茶戚风蛋糕');
    expect(recipe.steps[1].warn).toContain('倒扣');
    expect(auditNotes.some((n) => n.includes('倒扣'))).toBe(true);
  });

  it('检测到鲜菠萝与吉利丁组合时自动补充蛋白酶灭活提醒，并对越界温度进行安全校准', () => {
    const { recipe, auditNotes } = normalizeAndAuditAiRecipe(
      {
        name: '菠萝酸奶慕斯',
        category: '布丁慕斯',
        noOven: false,
        baseTemp: 320,
        baseBakeMinutes: 20,
        ingredients: [
          { id: 'p', name: '鲜菠萝泥', amount: 150, unit: 'g', stepIndex: 1 },
          { id: 'g', name: '吉利丁片', amount: 10, unit: 'g', stepIndex: 1 }
        ],
        steps: [
          { phase: '混合', instruction: '将鲜菠萝泥和吉利丁片拌匀', ingredientIds: ['p', 'g'] },
          { phase: '冷藏', instruction: '放冰箱冷藏 4 小时', timerMinutes: 240 }
        ]
      },
      '菠萝慕斯'
    );

    expect(recipe.baseTemp).toBe(170);
    expect(recipe.steps[0].warn).toContain('蛋白酶');
    expect(auditNotes.some((n) => n.includes('越界'))).toBe(true);
  });

  it('能够智能区分甜品直接建教程模式与非甜品 DeepSeek 自由对话模式', () => {
    const recipeMode = parseAiConsultPayload(
      JSON.stringify({
        mode: 'recipe',
        reply: '已为你准备好免烤提拉米苏教程',
        recipe: {
          name: '经典免烤提拉米苏',
          ingredients: [{ id: 'a', name: '马斯卡彭', amount: 250, unit: 'g', stepIndex: 1 }],
          steps: [{ phase: '拌匀', instruction: '压拌顺滑', ingredientIds: ['a'] }]
        }
      }),
      '提拉米苏'
    );
    expect(recipeMode.mode).toBe('recipe');

    const chatMode = parseAiConsultPayload(
      JSON.stringify({
        mode: 'chat',
        reply: '红烧肉属于咸口家常菜，要不要饭后来一份解腻的免烤小甜品？',
        suggestedPrompts: ['清爽柠檬冻芝士', '微苦抹茶提拉米苏'],
        readyDessertIdea: '清爽柠檬冻芝士'
      }),
      '红烧肉'
    );
    expect(chatMode.mode).toBe('chat');
    if (chatMode.mode === 'chat') {
      expect(chatMode.suggestedPrompts.length).toBe(2);
      expect(chatMode.readyDessertIdea).toBe('清爽柠檬冻芝士');
    }

    const plainFallback = parseAiConsultPayload('你想吃清爽果香还是浓郁奶香的甜品呢？', '心情不好');
    expect(plainFallback.mode).toBe('chat');
  });

  it('配方生成与联网诊断均注入专业角色提示词及自动检索到的本地智库 RAG 内容', () => {
    const chefPrompt = buildRecipeChefSystemPrompt({
      forceRecipe: false,
      ragContextText: '[智库参考 1]《戚风塌腰排查》'
    });
    expect(chefPrompt).toContain('首席居家西点研发主厨');
    expect(chefPrompt).toContain('戚风塌腰排查');

    const expertPrompt = buildRagExpertSystemPrompt({
      ragContextText: '[智库参考 1]《淡奶油打发温度》',
      recipeCatalogText: '[basque] 巴斯克焦香芝士蛋糕（芝士｜新手零失败）'
    });
    expect(expertPrompt).toContain('资深家庭烘焙诊断与选品专家');
    expect(expertPrompt).toContain('新手甜品选品规划专家');
    expect(expertPrompt).toContain('淡奶油打发温度');
    expect(expertPrompt).toContain('[basque]');
  });

  it('能够兼容解析智谱 BigModel、DeepSeek 与标准 OpenAI 接口地址', () => {
    expect(resolveChatEndpoint('https://open.bigmodel.cn/api/paas/v4/chat/completions \\')).toBe(
      'https://open.bigmodel.cn/api/paas/v4/chat/completions'
    );
    expect(resolveChatEndpoint('https://open.bigmodel.cn/api/paas/v4')).toBe(
      'https://open.bigmodel.cn/api/paas/v4/chat/completions'
    );
    expect(resolveChatEndpoint('https://api.deepseek.com')).toBe(
      'https://api.deepseek.com/v1/chat/completions'
    );
    expect(resolveChatEndpoint('https://proxy.example.com/v1/')).toBe(
      'https://proxy.example.com/v1/chat/completions'
    );
  });

  it('智谱优先使用 glm-5.3-flash，并在额度耗尽/余额不足/限流时自动构建免费模型降级链路', () => {
    expect(buildModelFallbackChain('glm-5.3-flash', true)).toEqual([
      'glm-5.3-flash',
      'glm-4-flash-250414',
      'glm-4-flash'
    ]);
    expect(buildModelFallbackChain('deepseek-chat', false)).toEqual(['deepseek-chat']);

    expect(isZhipuQuotaOrLimitError(429, '')).toBe(true);
    expect(isZhipuQuotaOrLimitError(400, '{"error":{"code":"1113","message":"余额不足或无可用资源包"}}')).toBe(
      true
    );
    expect(isZhipuQuotaOrLimitError(400, '{"error":{"code":"1305","message":"该模型当前访问量过大"}}')).toBe(
      true
    );
    expect(isZhipuQuotaOrLimitError(401, '{"error":{"code":"1001","message":"无效密钥"}}')).toBe(false);
  });
});
