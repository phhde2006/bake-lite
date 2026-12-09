import { describe, expect, it } from 'vitest';
import { RAG_KNOWLEDGE_BASE } from '../../data/ragKnowledgeBase';
import { buildRagContextForDeepSeek, expandBakingQuery, queryLocalBakingRag } from '../ragEngine';

describe('ragEngine 本地离线甜品 RAG 检索库', () => {
  it('知识库包含不少于 25 篇带来源溯源的专业烘焙分块，且面向大众 100% 纯中文无英文单位与外文词', () => {
    expect(RAG_KNOWLEDGE_BASE.length).toBeGreaterThanOrEqual(25);
    for (const chunk of RAG_KNOWLEDGE_BASE) {
      expect(chunk.source.length).toBeGreaterThan(2);
      expect(chunk.actionSteps.length).toBeGreaterThan(0);
      const userVisibleText = [
        chunk.title,
        chunk.source,
        chunk.summary,
        chunk.content,
        ...chunk.actionSteps
      ].join(' ');
      expect(userVisibleText).not.toMatch(/[a-zA-Z]{2,}/);
    }
  });

  it('口语化提问能触发领域同义词扩展并精准命中戚风塌腰排查', () => {
    const expanded = expandBakingQuery('戚风烤完缩腰塌了怎么办');
    expect(expanded).toContain('塌腰');

    const res = queryLocalBakingRag('戚风烤完缩腰塌了怎么办');
    expect(res.hits.length).toBeGreaterThan(0);
    expect(res.hits[0].chunk.id).toBe('rag_chiffon_collapse');
    expect(res.topActionSteps.length).toBeGreaterThan(0);
  });

  it('能够准确检索食材替代与巧克力甘纳许专业配比', () => {
    const flourRes = queryLocalBakingRag('家里没低粉怎么用普通面粉替代');
    expect(flourRes.hits[0]?.chunk.id).toBe('rag_sub_flour');

    const ganacheRes = queryLocalBakingRag('黑巧甘纳许淋面和生巧比例');
    expect(ganacheRes.hits[0]?.chunk.id).toBe('rag_ganache_ratios');

    const mousseRes = queryLocalBakingRag('加了鲜菠萝慕斯不凝固');
    expect(mousseRes.hits[0]?.chunk.id).toBe('rag_gelatin_bloom');
  });

  it('搜量杯或输入 cup 均能命中全中文换算表，无匹配时引导使用 DeepSeek 联网诊断', () => {
    const cupRes = queryLocalBakingRag('1 cup 面粉多少克');
    expect(cupRes.hits[0]?.chunk.id).toBe('rag_bakers_percentage');

    const res = queryLocalBakingRag('量子力学相对论方程');
    expect(res.hits.length).toBe(0);
    expect(res.synthesizedAnswer).toContain('DeepSeek');
  });

  it('DeepSeek 自动 RAG 检索器能够按需召回本地智库上下文供主厨和专家使用', () => {
    const ctx = buildRagContextForDeepSeek('想做免烤提拉米苏怎么防出水', 3);
    expect(ctx.usedTitles.length).toBeGreaterThan(0);
    expect(ctx.contextText).toContain('提拉米苏');
    expect(ctx.relatedRecipeIds).toContain('tiramisu');
  });
});
