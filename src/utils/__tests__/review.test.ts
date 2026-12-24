// Regression cases from the 1.8.1 review. Synthetic state and mock fetch only.
import { it, expect, vi, afterEach } from 'vitest'
import * as kv from '../idbStorage'
import {createInitialState, parseBackupJson, exportBackupJson, STORAGE_KEY, normalizePersistedRecord} from '../storage'
import {scaleIngredient,getMoldScaleFactor} from '../bakingMath'
import {normalizeAndAuditAiRecipe, diagnoseBakingWithDeepSeek} from '../aiRecipeService'
import {normalizeCulinaryAiRecipe,generatePairingIdeasWithAi} from '../aiPairingService'
import {matchOfflinePairings} from '../pairingEngine'
import {RECIPES} from '../../data/recipes'
import type {TweakLog} from '../../types/baking'
afterEach(()=>{kv.resetIdbStorageForTests();vi.unstubAllGlobals()})
function fakeLocal(){
  const map = new Map<string,string>()
  vi.stubGlobal('indexedDB',undefined)
  vi.stubGlobal('localStorage',{getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>map.set(k,v),removeItem:(k:string)=>map.delete(k)})
  return map
}
function state(){
  const s=createInitialState()
  s.aiConfig={apiKey:'',baseUrl:'https://mock.invalid',imageApiKey:'',imageBaseUrl:'',model:'stub',imageModel:'stub',enableWebSearch:false}
  return s
}
function mockChat(payload:unknown){
  const spy=vi.fn(async (_:string,_init:RequestInit)=>new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(payload)}}]}),{status:200,headers:{'Content-Type':'application/json'}}))
  vi.stubGlobal('fetch',spy)
  return spy
}
const cfg={...state().aiConfig,apiKey:'mock-only'}
const r=(id:string)=>RECIPES.find(x=>x.id===id)!
const idea=matchOfflinePairings(['鸡蛋']).result!.ideas[0]
const tweak={sugarDelta:-5} as TweakLog
it('S1 fallback saves the most recent confirmed write',async()=>{
  const ls=fakeLocal();const {state,backend}=await kv.hydrateAppState()
  expect(backend).toBe('localstorage');state.aiConfig=cfg
  for(const c of [5,10,15]){
    const res=await kv.persistAppState({...state,oven:{...state.oven,offsetC:c}})
    expect(res.ok).toBe(true)
  }
  expect(JSON.parse(ls.get(STORAGE_KEY)!).oven.offsetC).toBe(15)
})
it('S2 reject an unrelated or future backup instead of replacing local records',()=>{
  const wrong={app:'Unrelated',schemaVersion:999,data:{oven:{}}}
  expect(parseBackupJson(JSON.stringify(wrong)).ok).toBe(false)
})
it('M1 a single -5 g tweak should only reduce the total by 5 g',()=>{
  const ing=r('lib_006').ingredients
  const change=ing.reduce((d,i)=>d+i.amount-scaleIngredient(i,1,tweak).amount,0)
  expect(change).toBe(5)
})
it('M2 grams of sugar cannot be subtracted directly from ml of syrup',()=>{
  const liquid=r('lib_028').ingredients.find(i=>i.name==='咖啡糖浆')!
  expect(scaleIngredient(liquid,1,tweak).display).toBe('40ml')
})
it('M3 switching to an 8-inch mold must not retain an incompatible one-egg equivalence',()=>{
  const egg=r('lib_004').ingredients.find(i=>i.name==='鸡蛋')!
  const item=scaleIngredient(egg,getMoldScaleFactor('round_6','round_8'))
  expect(item.display).toBe('89g')
  expect(item.hint).not.toMatch(/约\s*1\s*个/)
})
it('P1 tomato sauce alone should not satisfy the requirement for fresh tomatoes',()=>{
  const res=matchOfflinePairings(['番茄酱','鸡蛋'])
  expect(res.result?.ideas.find(i=>i.title==='浓汁番茄炒滑蛋')?.missingIngredients.includes('番茄')??true).toBe(true)
})
it('A1 normalize AI recipes in every category introduced in v1.8',()=>{
  const cats=['中式糖水','中式糕点','糖果小吃']
  expect(cats.map(category=>normalizeAndAuditAiRecipe({category,name:'样例',ingredients:[{name:'牛奶',amount:150,unit:'ml'},{name:'糖',amount:20,unit:'g'}],steps:[{instruction:'搅拌'},{instruction:'冷却'}]},'测试').recipe.category)).toEqual(cats)
})
it('A2 generation does not return the title excluded in the previous batch',async()=>{
  const model={ideas:[{title:'番茄炒蛋',coreIngredients:['鸡蛋','番茄']},{title:'蒸水蛋',coreIngredients:['鸡蛋']}]}
  mockChat(model)
  const result=await generatePairingIdeasWithAi({ingredients:['鸡蛋'],excludeTitles:['番茄炒蛋']},cfg)
  expect(result.ideas.map(i=>i.title)).toEqual(['蒸水蛋'])
})
it('A3 duplicate AI ingredient identifiers must not remove ingredients on reload',()=>{
  const recipe=normalizeCulinaryAiRecipe({ingredients:[{id:'a',name:'鸡蛋',amount:2,unit:'个'},{id:'a',name:'豆腐',amount:200,unit:'克'}],steps:[{instruction:'混合',ingredientIds:['a']},{instruction:'蒸熟'}]},idea)
  const restored=normalizePersistedRecord({...state(),customRecipes:[recipe]})
  expect(restored?.customRecipes[0].ingredients.map(i=>i.name)).toEqual(['鸡蛋','豆腐'])
})
it('A4 reject a missing ingredient list instead of inventing one serving of each',()=>{
  expect(()=>normalizeCulinaryAiRecipe({ingredients:[],steps:[{instruction:'翻炒'}]},idea)).toThrow()
})
it('A5 include a specifically named recipe when the user asks about it in a sentence',async()=>{
  const last=RECIPES[RECIPES.length-1]
  const spy=mockChat({summary:'示例'})
  await diagnoseBakingWithDeepSeek('我想做'+last.name+'，有什么注意事项？',cfg,RECIPES)
  const request=JSON.parse(String(spy.mock.calls[0][1].body))
  expect(request.messages[0].content.includes('['+last.id+']')).toBe(true)
})
it('C1 valid backup retains synthetic settings, custom data and redacts AI keys',()=>{
  const s=state();s.oven.offsetC=10;s.aiConfig=cfg
  const backup=exportBackupJson(s)
  expect(backup).not.toContain('mock-only')
  const parsed=parseBackupJson(backup)
  expect(parsed.ok&&parsed.state.oven.offsetC).toBe(10)
})
it('C2 a conventional 6-to-8-inch conversion scales 100 g to 178 g',()=>{
  expect(scaleIngredient(r('lib_004').ingredients[0],getMoldScaleFactor('round_6','round_8')).display).toBe('178g')
})
