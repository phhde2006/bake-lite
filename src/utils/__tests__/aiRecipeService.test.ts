import { afterEach, describe, expect, it, vi } from 'vitest';

const nativeMocks = vi.hoisted(() => ({
  isNative: false,
  request: vi.fn(),
  get: vi.fn()
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => nativeMocks.isNative
  },
  CapacitorHttp: {
    request: (...args: unknown[]) => nativeMocks.request(...args),
    get: (...args: unknown[]) => nativeMocks.get(...args)
  }
}));
import { compressImageBlobToDataUrl } from '../imageUtils';
import {
  buildModelFallbackChain,
  extractJsonObject,
  consultOrGenerateDessertWithAi,
  diagnoseBakingWithDeepSeek,
  CHAT_TIMEOUT_MS,
  buildRagExpertSystemPrompt,
  buildRecipeChefSystemPrompt,
  isZhipuQuotaOrLimitError,
  normalizeAndAuditAiRecipe,
  parseAiConsultPayload,
  resolveChatEndpoint,
  tryGenerateCoverImage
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

  it('检测到鲜菠萝与吉利丁时提醒处理水果，越界温度不可改写成未经验证的建议', () => {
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

    expect(recipe.baseTemp).toBeUndefined();
    expect(recipe.baseBakeMinutes).toBe(20);
    expect(recipe.reviewNote).toContain('温度缺失或越界');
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


describe('AI 响应与图片边界', () => {
  const config = {
    baseUrl: 'https://example.test',
    apiKey: 'test-credential',
    model: 'test',
    enableWebSearch: false,
    imageBaseUrl: '',
    imageApiKey: '',
    imageModel: ''
  };
  const chat = (content: string) => Response.json({ choices: [{ message: { content } }] });

  it('熟制步骤存疑的配方既不放进推荐目录，也不接受模型强行返回的链接', async () => {
    const { RECIPES } = await import('../../data/recipes');
    const basque = RECIPES.find((r) => r.id === 'basque')!;
    const unsafeMock = {
      ...basque,
      id: 'mock_unsafe_raw_flour',
      name: '未熟制生粉测试球',
      heatWarning: '原方缺少面粉熟制步骤，禁止推荐给新手。'
    };
    const request = vi.fn().mockResolvedValue(chat(JSON.stringify({
      summary: '检查原配方', recommendedRecipeIds: ['mock_unsafe_raw_flour', 'basque']
    })));
    vi.stubGlobal('fetch', request);
    const result = await diagnoseBakingWithDeepSeek('能推荐未熟制生粉测试球吗？', config, [unsafeMock, basque]);
    const prompt = JSON.parse(request.mock.calls[0][1].body).messages[0].content;
    expect(prompt).not.toContain('[mock_unsafe_raw_flour]');
    expect(result.recommendedRecipeIds).not.toContain('mock_unsafe_raw_flour');
    expect(result.recommendedRecipeIds).toContain('basque');
  });
  afterEach(() => {
    nativeMocks.isNative = false;
    nativeMocks.request.mockReset();
    nativeMocks.get.mockReset();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('从多个片段中提取合法对象，不误切字符串内的括号和围栏', () => {
    const payload = { summary: '文字 } \" 内嵌 \`\`\`', nested: { ok: true } };
    expect(extractJsonObject('{不是 JSON}\n' + JSON.stringify(payload) + '\n{"extra":true}')).toEqual(payload);
  });

  it('配方字段缺失时给出明确报错，不把原始 JSON 当成聊天回复', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(chat('{"mode":"recipe","recipe":null}')));
    await expect(consultOrGenerateDessertWithAi([{ role: 'user', content: '布丁' }], config)).rejects.toThrow('缺少有效配料');
  });

  it('拒绝超长 base64，解码器不会被调用', async () => {
    const recipe = { ingredients: [{ name: '牛奶', amount: 100, unit:'ml' }, { name: '鸡蛋', amount: 1, unit:'个' }], steps: [{ instruction: '拌匀' }, { instruction: '烤制' }] };
    const decode = vi.spyOn(globalThis, 'atob');
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(chat(JSON.stringify({ mode: 'recipe', recipe })))
      .mockResolvedValueOnce(Response.json({ data: [{ b64_json: 'A'.repeat(4 * Math.ceil(10 * 1024 * 1024 / 3) + 1) }] })));
    const result = await consultOrGenerateDessertWithAi([{ role: 'user', content: '布丁' }],
      { ...config, imageBaseUrl: config.baseUrl, imageApiKey: config.apiKey });
    expect(result.mode === 'recipe' && result.result.imageStatus).toBe('fallback');
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(decode).not.toHaveBeenCalled();
  });

  it.each([true, false])('诊断取消或超时会清除监听器和定时器 (主动取消=%s)', async (abort) => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const remove = vi.spyOn(controller.signal, 'removeEventListener');
    const fetchMock = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_, reject) =>
      init.signal?.addEventListener('abort', () => reject(new Error('late rejection')))));
    vi.stubGlobal('fetch', fetchMock);
    const pending = diagnoseBakingWithDeepSeek('为什么塌腰', config, [], controller.signal);
    const rejection = abort ? expect(pending).rejects.toMatchObject({ name: 'AiAbortError' })
      : expect(pending).rejects.toThrow('AI 请求超时');
    await Promise.resolve();
    if (abort) controller.abort();
    else await vi.advanceTimersByTimeAsync(CHAT_TIMEOUT_MS);
    await rejection;
    expect(fetchMock.mock.calls[0][1].signal?.aborted).toBe(true);
    expect(remove).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('中止图片读取会立即注销对象 URL 并清除处理器', async () => {
    const img = { onload: null, onerror: null, removeAttribute: vi.fn() };
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('document', {});
    vi.stubGlobal('Image', class { constructor() { return img; } });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const controller = new AbortController();
    const pending = compressImageBlobToDataUrl(new Blob(['mock'], { type: 'image/png' }), 720, 0.82, controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(img.onload).toBeNull();
    expect(img.onerror).toBeNull();
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:test');
    await expect(compressImageBlobToDataUrl(new Blob(['mock'], { type: 'text/html' }))).rejects.toThrow('格式不受支持');
  });

  it('在安卓原生端走 CapacitorHttp.request 绕过 WebView CORS 并解析返回结果', async () => {
    nativeMocks.isNative = true;
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    nativeMocks.request.mockResolvedValue({
      status: 200,
      headers: { 'content-type': 'application/json' },
      url: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
      data: {
        choices: [
          {
            message: {
              content: JSON.stringify({
                roleTitle: '烘焙诊断与选品专家 · 陈师傅',
                summary: '新手建议先做巴斯克或蛋挞。',
                rootCauses: ['步骤容错率高'],
                actionSteps: ['拌匀入炉即可'],
                tips: '别过度搅拌',
                recommendedRecipeIds: ['basque']
              })
            }
          }
        ]
      }
    });

    const diag = await diagnoseBakingWithDeepSeek('新手推荐', {
      ...config,
      baseUrl: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
      model: 'glm-5.3-flash'
    }, []);
    expect(nativeMocks.request).toHaveBeenCalledOnce();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(diag.summary).toContain('巴斯克');
  });

  it('封面生图优先请求 url+jpeg 轻量格式，并能在安卓原生通道按魔数识别 JPEG 实拍图', async () => {
    nativeMocks.isNative = true;
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 0x00, 0x43, 0x01, 0x02, 0x03, 0x04]);
    const jpegBase64WithNewlines = `${btoa(String.fromCharCode(...jpegBytes)).slice(0, 8)}\n${btoa(String.fromCharCode(...jpegBytes)).slice(8)}`;

    nativeMocks.request.mockResolvedValueOnce({
      status: 200,
      headers: { 'content-type': 'application/json' },
      url: 'https://cn.ai-pixel.online/v1/images/generations',
      data: {
        data: [
          {
            url: 'https://cdn.example.test/images/ganguo.jpg'
          }
        ]
      }
    });
    nativeMocks.get.mockResolvedValueOnce({
      status: 200,
      headers: { 'Content-Type': 'application/octet-stream' },
      url: 'https://cdn.example.test/images/ganguo.jpg',
      data: jpegBase64WithNewlines
    });

    const dataUrl = await tryGenerateCoverImage(
      {
        ...config,
        imageBaseUrl: 'https://cn.ai-pixel.online',
        imageApiKey: 'img-secret-test',
        imageModel: 'gpt-image-2.6-flare'
      },
      'Overhead food photo of spicy dry pot potatoes'
    );

    expect(nativeMocks.request).toHaveBeenCalledOnce();
    const sentPayload = nativeMocks.request.mock.calls[0][0].data as Record<string, unknown>;
    expect(sentPayload.response_format).toBe('url');
    expect(sentPayload.output_format).toBe('jpeg');
    expect(nativeMocks.get).toHaveBeenCalledOnce();
    expect(dataUrl).toMatch(/^data:image\/jpeg;base64,/);
  });

  it('封面生图支持内联 JPEG b64_json，并在第三方接口报 400 时自动回退基础参数重试', async () => {
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
    const jpegB64 = btoa(String.fromCharCode(...jpegBytes));
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{"error":"unsupported parameter output_format"}', { status: 400 }))
      .mockResolvedValueOnce(Response.json({ data: [{ b64_json: jpegB64 }] }));
    vi.stubGlobal('fetch', fetchMock);

    const dataUrl = await tryGenerateCoverImage(
      {
        ...config,
        imageBaseUrl: 'https://custom-img.example.test',
        imageApiKey: 'img-secret-test',
        imageModel: 'gpt-image-2.6-flare'
      },
      'Spicy dry pot potatoes'
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const secondBody = JSON.parse(String(fetchMock.mock.calls[1][1].body));
    expect(secondBody.output_format).toBeUndefined();
    expect(dataUrl).toBe(`data:image/jpeg;base64,${jpegB64}`);
  });
});
