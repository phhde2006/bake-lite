import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpenCheck,
  CheckCircle2,
  Loader2,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  XCircle
} from 'lucide-react';
import type { AiServiceConfig, Recipe } from '../types/baking';
import {
  AiAbortError,
  consultOrGenerateDessertWithAi,
  type AiChatMessage,
  type AiGenerationResult
} from '../utils/aiRecipeService';
import { createDefaultAiConfig, DEFAULT_ZHIPU_BASE_URL } from '../utils/storage';
import { BottomSheet } from './BottomSheet';
import { RecipeCover } from './RecipeCover';

interface AiRecipeCreatorSheetProps {
  open: boolean;
  initialPrompt?: string;
  aiConfig: AiServiceConfig;
  existingRecipes?: Recipe[];
  onClose: () => void;
  onResetAiDefault?: () => void;
  onOpenExistingRecipe?: (recipeId: string) => void;
  onSaveRecipe: (recipe: Recipe) => void;
}

const IDEAS = ['提拉米苏', '空气炸锅低糖蛋挞', '电饭锅古早蛋糕', '周末想给家人做个不太甜的小点心'];

const LOADING_STAGES = [
  '看看你想做什么…',
  '对照烘焙知识核对克重…',
  '写步骤和温度…',
  '快好了，在配封面…'
];

function isUsingCustomService(config: AiServiceConfig): boolean {
  const base = (config.baseUrl || '').trim();
  return Boolean(base && base !== DEFAULT_ZHIPU_BASE_URL);
}

interface FriendlyErrorState {
  message: string;
  canRestoreDefault: boolean;
}

function mapFriendlyAiError(err: unknown, config: AiServiceConfig): FriendlyErrorState {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();
  const customService = isUsingCustomService(config) && !!createDefaultAiConfig().apiKey;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      message: '现在没网，联网后点重试；内置的 530 款配方离线也能用。',
      canRestoreDefault: false
    };
  }
  if (
    lower.includes('429') ||
    lower.includes('rate limit') ||
    lower.includes('too many') ||
    raw.includes('并发') ||
    raw.includes('访问量')
  ) {
    return {
      message: '暖暖有点忙，过一分钟再试。',
      canRestoreDefault: false
    };
  }
  if (!customService && (/401|403|api key|密钥/i.test(raw))) {
    return { message: '请到「烤箱 → 高级」检查对话服务地址和密钥。', canRestoreDefault: false };
  }
  if (
    customService &&
    (lower.includes('401') ||
      lower.includes('403') ||
      lower.includes('404') ||
      raw.includes('密钥') ||
      raw.includes('接口') ||
      raw.includes('额度'))
  ) {
    return {
      message: '你换用的 AI 服务连不上了，可以点「恢复默认」继续用。',
      canRestoreDefault: true
    };
  }
  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    raw.includes('检查网络')
  ) {
    return {
      message: customService
        ? '你换用的 AI 服务连不上了，可以点「恢复默认」或稍后重试。'
        : '现在连不上网，联网后点重试；内置的 530 款配方离线也能用。',
      canRestoreDefault: customService
    };
  }
  return {
    message: '这次没生成好，换个说法或点重试。',
    canRestoreDefault: customService
  };
}

export const AiRecipeCreatorSheet: React.FC<AiRecipeCreatorSheetProps> = ({
  open,
  initialPrompt,
  aiConfig,
  existingRecipes = [],
  onClose,
  onResetAiDefault,
  onOpenExistingRecipe,
  onSaveRecipe
}) => {
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [suggestedPrompts, setSuggestedPrompts] = useState<string[]>([]);
  const [readyDessertIdea, setReadyDessertIdea] = useState<string | null>(null);
  const [ragUsed, setRagUsed] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [stageIdx, setStageIdx] = useState(0);
  const [slowWarning, setSlowWarning] = useState(false);
  const [errorState, setErrorState] = useState<FriendlyErrorState | null>(null);
  const [result, setResult] = useState<AiGenerationResult | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastAttemptRef = useRef<{ history: AiChatMessage[]; forceRecipe?: boolean } | null>(null);

  const hasValidKey = aiConfig.apiKey.trim().length > 0;
  const customServiceBroken = !hasValidKey && isUsingCustomService(aiConfig) && !!createDefaultAiConfig().apiKey;

  useEffect(() => {
    if (open && initialPrompt && initialPrompt.trim() && messages.length === 0) {
      setPrompt(initialPrompt.trim());
    }
    if (!open) {
      setConfirmLeave(false);
      setConfirmReset(false);
    }
  }, [open, initialPrompt, messages.length]);

  // 等待态分阶段文案每 4 秒轮换 + 45 秒慢网提醒
  useEffect(() => {
    if (!loading) {
      setStageIdx(0);
      setSlowWarning(false);
      return;
    }
    setStageIdx(0);
    setSlowWarning(false);
    const stageTimer = window.setInterval(() => {
      setStageIdx((prev) => (prev < LOADING_STAGES.length - 1 ? prev + 1 : prev));
    }, 4000);
    const slowTimer = window.setTimeout(() => {
      setSlowWarning(true);
    }, 45000);
    return () => {
      window.clearInterval(stageTimer);
      window.clearTimeout(slowTimer);
    };
  }, [loading]);

  // 组件卸载时中止残留请求
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const matchedExisting = useMemo(() => {
    const q = prompt.trim().toLowerCase();
    if (q.length < 2) return null;
    return (
      existingRecipes.find(
        (r) => r.name.toLowerCase().includes(q) || q.includes(r.name.toLowerCase())
      ) ?? null
    );
  }, [prompt, existingRecipes]);

  const scrollToBottom = () => {
    window.setTimeout(() => {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, 60);
  };

  const executeRequest = async (
    history: AiChatMessage[],
    options?: { forceRecipe?: boolean; overrideConfig?: AiServiceConfig }
  ) => {
    const baseCfg = options?.overrideConfig ?? aiConfig;
    const effectiveConfig = baseCfg.apiKey.trim()
      ? baseCfg
      : isUsingCustomService(baseCfg)
        ? baseCfg
        : createDefaultAiConfig();

    lastAttemptRef.current = { history, forceRecipe: options?.forceRecipe };
    if (!effectiveConfig.apiKey.trim()) {
      setErrorState({
        message: '写新配方需要对话密钥，请到「烤箱 → 高级」填写。内置配方仍可离线使用。',
        canRestoreDefault: !!createDefaultAiConfig().apiKey
      });
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setErrorState(null);
    setConfirmLeave(false);
    setConfirmReset(false);
    setLoading(true);
    scrollToBottom();

    try {
      const res = await consultOrGenerateDessertWithAi(history, effectiveConfig, {
        forceRecipe: options?.forceRecipe,
        signal: controller.signal
      });

      if (controller.signal.aborted) return;

      setRagUsed(res.ragSourcesUsed ?? []);
      if (res.mode === 'recipe') {
        setMessages((prev) => [...prev, { role: 'assistant', content: res.reply }]);
        setResult(res.result);
        setSuggestedPrompts([]);
        setReadyDessertIdea(null);
      } else {
        setMessages((prev) => [...prev, { role: 'assistant', content: res.reply }]);
        setSuggestedPrompts(res.suggestedPrompts);
        setReadyDessertIdea(res.readyDessertIdea);
      }
      scrollToBottom();
    } catch (err) {
      if (err instanceof AiAbortError || controller.signal.aborted) {
        return;
      }
      setErrorState(mapFriendlyAiError(err, effectiveConfig));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  };

  const runConsult = async (
    userText: string,
    options?: { forceRecipe?: boolean; overrideConfig?: AiServiceConfig }
  ) => {
    const clean = userText.trim();
    if (!clean && messages.length === 0) {
      setErrorState({
        message: '先写下你想做的甜品或口味（比如：抹茶千层、不甜的小饼干），再点发送～',
        canRestoreDefault: false
      });
      textareaRef.current?.focus();
      return;
    }

    const nextHistory: AiChatMessage[] = clean
      ? [...messages, { role: 'user', content: clean }]
      : [...messages];

    if (clean) {
      setMessages(nextHistory);
      setPrompt('');
      if (textareaRef.current) {
        textareaRef.current.value = '';
        textareaRef.current.blur();
      }
    }

    await executeRequest(nextHistory, options);
  };

  const syncPromptValue = (nextVal: string) => {
    setPrompt((prev) => (prev === nextVal ? prev : nextVal));
    if (errorState) setErrorState(null);
  };

  const handleSubmitCurrentInput = () => {
    if (loading) return;
    const liveVal = (textareaRef.current?.value ?? prompt).trim();
    void runConsult(liveVal);
  };

  const handleCancelLoading = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    setSlowWarning(false);
  };

  const handleRetryLast = () => {
    const last = lastAttemptRef.current;
    if (last && last.history.length > 0) {
      void executeRequest(last.history, { forceRecipe: last.forceRecipe });
    } else if (prompt.trim()) {
      void runConsult(prompt);
    }
  };

  const handleRestoreDefaultAndRetry = () => {
    onResetAiDefault?.();
    const defaultCfg = createDefaultAiConfig();
    setErrorState(null);
    const last = lastAttemptRef.current;
    if (last && last.history.length > 0) {
      void executeRequest(last.history, { forceRecipe: last.forceRecipe, overrideConfig: defaultCfg });
    } else if (prompt.trim()) {
      void runConsult(prompt, { overrideConfig: defaultCfg });
    }
  };

  const handleResetChat = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    setMessages([]);
    setSuggestedPrompts([]);
    setReadyDessertIdea(null);
    setRagUsed([]);
    setResult(null);
    setErrorState(null);
    setPrompt('');
    setConfirmReset(false);
    setConfirmLeave(false);
    lastAttemptRef.current = null;
  };

  const handleRequestClose = () => {
    if ((result || loading) && !confirmLeave) {
      setConfirmLeave(true);
      return;
    }
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    setConfirmLeave(false);
    setConfirmReset(false);
    onClose();
  };

  const handleConfirmSave = () => {
    if (!result) return;
    onSaveRecipe(result.recipe);
    handleResetChat();
    onClose();
  };

  const isInChatMode = messages.length > 0;

  const footerContent = (
    <div className="space-y-2.5">
      {errorState && (
        <div
          role="alert"
          className="p-3 rounded-2xl bg-bake-berry-soft border border-bake-berry/35 text-bake-berry text-sm font-semibold space-y-2"
        >
          <div className="flex items-start gap-2 leading-relaxed">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorState.message}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleRetryLast}
              className="min-h-11 px-4 rounded-xl bg-bake-primary-deep text-white text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer active:scale-95"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>重试</span>
            </button>
            {errorState.canRestoreDefault && onResetAiDefault && (
              <button
                type="button"
                onClick={handleRestoreDefaultAndRetry}
                className="min-h-11 px-4 rounded-xl bg-bake-card border border-bake-border text-bake-ink text-sm font-bold cursor-pointer active:scale-95"
              >
                恢复默认
              </button>
            )}
          </div>
        </div>
      )}

      <div className="flex items-stretch gap-2">
        <textarea
          ref={textareaRef}
          rows={2}
          enterKeyHint="send"
          value={prompt}
          onChange={(e) => syncPromptValue(e.target.value)}
          onInput={(e) => syncPromptValue((e.target as HTMLTextAreaElement).value)}
          onCompositionEnd={(e) => syncPromptValue((e.target as HTMLTextAreaElement).value)}
          onKeyDown={(e) => {
            if (
              e.key === 'Enter' &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing &&
              e.keyCode !== 229
            ) {
              e.preventDefault();
              handleSubmitCurrentInput();
            }
          }}
          placeholder={
            isInChatMode
              ? '继续说口感、甜度或家里的工具…'
              : '随便输入想做的甜品或口味，暖暖陪你聊并写教程'
          }
          className="flex-1 p-3 rounded-2xl bg-bake-card border-2 border-bake-border text-[15px] text-bake-ink font-medium outline-none focus:border-bake-primary resize-none leading-snug"
        />
        <button
          type="button"
          disabled={loading}
          onClick={handleSubmitCurrentInput}
          className="min-w-[76px] min-h-12 px-4 rounded-2xl bg-bake-primary-deep text-white text-sm font-extrabold flex flex-col items-center justify-center gap-1 shadow cursor-pointer active:scale-95 disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
        >
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="w-4 h-4" aria-hidden="true" />
          )}
          <span>{loading ? '写着呢' : '发送'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <BottomSheet
      open={open}
      title="主厨暖暖 · 帮你写教程"
      subtitle="说个甜品名，暖暖帮你写好克重和步骤"
      onClose={handleRequestClose}
      footer={footerContent}
    >
      <div className="space-y-4">
        {/* 未保存教程或生成中的防误关确认条 */}
        {confirmLeave && (
          <div
            role="alert"
            className="p-3.5 rounded-2xl bg-bake-honey-soft border border-bake-honey-border text-bake-ink space-y-2.5"
          >
            <p className="text-sm font-extrabold text-bake-honey">
              {result ? '教程还没保存，确定离开？' : '暖暖正在写教程，确定取消并离开？'}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmLeave(false)}
                className="flex-1 min-h-11 rounded-xl bg-bake-card border border-bake-border text-sm font-bold text-bake-ink cursor-pointer"
              >
                继续留下
              </button>
              <button
                type="button"
                onClick={() => {
                  abortRef.current?.abort();
                  abortRef.current = null;
                  setLoading(false);
                  setConfirmLeave(false);
                  onClose();
                }}
                className="flex-1 min-h-11 rounded-xl bg-bake-berry text-white text-sm font-extrabold cursor-pointer"
              >
                确定离开
              </button>
            </div>
          </div>
        )}

        {/* 自定义服务异常时的极简大白话恢复入口 */}
        {customServiceBroken && !errorState && onResetAiDefault && (
          <div className="p-3.5 rounded-2xl bg-bake-honey-soft border border-bake-honey-border text-bake-ink space-y-2.5">
            <p className="text-sm font-bold text-bake-honey leading-relaxed">
              你换用的 AI 服务连不上了，点下面恢复默认就能直接用。
            </p>
            <button
              type="button"
              onClick={handleRestoreDefaultAndRetry}
              className="min-h-11 px-4 rounded-xl bg-bake-primary-deep text-white text-sm font-extrabold cursor-pointer active:scale-95"
            >
              恢复默认继续用
            </button>
          </div>
        )}

        {/* 首屏：快捷灵感与已有配方直达 */}
        {!isInChatMode && (
          <div className="space-y-3">
            {matchedExisting && onOpenExistingRecipe && (
              <div className="p-3 rounded-2xl bg-bake-matcha-soft border border-bake-matcha/30 text-bake-ink text-sm flex items-center justify-between gap-2">
                <span className="font-semibold leading-snug">
                  配方库已有「{matchedExisting.name}」，也可发给暖暖定制新版
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenExistingRecipe(matchedExisting.id);
                  }}
                  className="min-h-11 px-3.5 rounded-xl bg-bake-matcha text-white text-sm font-extrabold shrink-0 cursor-pointer active:scale-95"
                >
                  直接看 →
                </button>
              </div>
            )}

            <div className="space-y-2">
              <p className="text-sm font-bold text-bake-ink">不知道做什么？点一个试试：</p>
              <div className="flex flex-wrap gap-2">
                {IDEAS.map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    onClick={() => setPrompt(idea)}
                    className="min-h-11 px-3.5 rounded-xl bg-bake-primary-soft border border-bake-border text-bake-primary-deep text-sm font-bold cursor-pointer active:scale-95"
                  >
                    {idea}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 对话历史区（取消内层套滚动，只随抽屉本体自然滚动） */}
        {isInChatMode && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-extrabold text-bake-primary-deep flex items-center gap-1.5">
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                <span>和主厨暖暖聊甜品</span>
              </span>
              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="min-h-11 px-3 rounded-xl text-sm font-bold text-bake-muted flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>重新开始</span>
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="min-h-11 px-3 rounded-xl bg-bake-oat text-bake-ink text-sm font-bold cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={handleResetChat}
                    className="min-h-11 px-3 rounded-xl bg-bake-berry text-white text-sm font-extrabold cursor-pointer"
                  >
                    确认重来
                  </button>
                </div>
              )}
            </div>

            {ragUsed.length > 0 && (
              <div className="px-3.5 py-2 rounded-xl bg-bake-matcha-soft text-bake-matcha text-sm font-bold flex items-center gap-2">
                <BookOpenCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">参考了：{ragUsed.slice(0, 2).join('、')}</span>
              </div>
            )}

            <div className="space-y-2.5">
              {messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[88%] px-3.5 py-2.5 rounded-2xl text-[15px] leading-7 whitespace-pre-line ${
                      m.role === 'user'
                        ? 'bg-bake-primary-deep text-white rounded-br-sm font-semibold'
                        : 'bg-bake-card text-bake-ink border border-bake-border rounded-bl-sm shadow-card'
                    }`}
                  >
                    {m.content}
                  </div>
                </div>
              ))}
            </div>

            {suggestedPrompts.length > 0 && !loading && (
              <div className="flex flex-wrap gap-2">
                {suggestedPrompts.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => void runConsult(sp)}
                    className="min-h-11 px-3.5 rounded-xl bg-bake-primary-soft border border-bake-border text-bake-primary-deep text-sm font-bold cursor-pointer active:scale-95 text-left"
                  >
                    {sp}
                  </button>
                ))}
              </div>
            )}

            {!result && !loading && (
              <button
                type="button"
                onClick={() =>
                  void runConsult(
                    readyDessertIdea
                      ? `就做「${readyDessertIdea}」，帮我写成完整教程`
                      : '就按我们上面聊好的效果，帮我写成完整教程',
                    { forceRecipe: true }
                  )
                }
                className="w-full min-h-12 px-4 rounded-2xl bg-bake-matcha-soft border border-bake-matcha/40 text-bake-matcha text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer active:scale-95"
              >
                <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {readyDessertIdea
                    ? `就做「${readyDessertIdea}」，帮我写成教程`
                    : '聊定想法了，帮我写成教程'}
                </span>
              </button>
            )}
          </div>
        )}

        {/* 等待态（无论首屏还是对话中，都醒目可见、可取消、45 秒慢网提示） */}
        {loading && (
          <div
            role="status"
            aria-live="polite"
            className="p-4 rounded-2xl bg-bake-primary-soft border border-bake-border space-y-3"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-bake-primary-deep text-[15px] font-extrabold">
                <Loader2 className="w-5 h-5 animate-spin shrink-0" aria-hidden="true" />
                <span>{LOADING_STAGES[stageIdx]}</span>
              </div>
              <button
                type="button"
                onClick={handleCancelLoading}
                className="min-h-11 px-3.5 rounded-xl bg-bake-card border border-bake-border text-bake-ink text-sm font-bold inline-flex items-center gap-1 cursor-pointer active:scale-95 shrink-0"
              >
                <XCircle className="w-4 h-4 text-bake-muted" aria-hidden="true" />
                <span>取消</span>
              </button>
            </div>

            {slowWarning && (
              <div className="pt-2.5 border-t border-bake-border/80 flex flex-wrap items-center justify-between gap-2 text-sm text-bake-ink">
                <span className="font-semibold">网络有点慢，再等等或重试一下？</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSlowWarning(false)}
                    className="min-h-11 px-3.5 rounded-xl bg-bake-card border border-bake-border text-sm font-bold cursor-pointer"
                  >
                    再等等
                  </button>
                  <button
                    type="button"
                    onClick={handleRetryLast}
                    className="min-h-11 px-3.5 rounded-xl bg-bake-primary-deep text-white text-sm font-extrabold cursor-pointer"
                  >
                    重试
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 生成结果预览卡片 */}
        {result && (
          <div className="p-4 rounded-2xl bg-bake-card border-2 border-bake-matcha/45 shadow-card space-y-3">
            <div className="rounded-xl overflow-hidden border border-bake-border">
              <RecipeCover recipe={result.recipe} className="w-full h-40" eager />
            </div>
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-extrabold text-bake-ink">{result.recipe.name}</h3>
                <span className="px-2.5 py-1 rounded-full bg-bake-matcha-soft text-bake-matcha text-xs font-extrabold shrink-0">
                  {result.recipe.ingredients.length} 原料 · {result.recipe.steps.length} 步
                </span>
              </div>
              <p className="text-sm text-bake-ink/80 mt-1 leading-relaxed">
                {result.recipe.subtitle}
              </p>
            </div>

            <div className="p-3 rounded-xl bg-bake-matcha-soft text-bake-matcha text-sm space-y-1.5">
              {result.auditNotes.map((note, idx) => (
                <div key={idx} className="flex items-start gap-2 font-semibold leading-snug">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{note}</span>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={handleConfirmSave}
              className="w-full min-h-14 rounded-2xl bg-bake-matcha text-white text-base font-extrabold cursor-pointer active:scale-[0.98]"
            >
              保存到我的配方库并查看 →
            </button>
          </div>
        )}

        <div ref={chatEndRef} />
      </div>
    </BottomSheet>
  );
};
