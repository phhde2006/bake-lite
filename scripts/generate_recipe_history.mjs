// 在有完整 Git 历史的工作树中运行。固定输入版本，避免新配方改写历史签名。
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

function library(ref) {
  const rows = JSON.parse(execFileSync('git', ['show', ref + ':src/data/recipes_500.json'],
    { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }));
  return new Map(rows.map(r => [r.id, r]));
}

const legacy = library('5b0e42acab3dd7074d16ef94f830c3a621c03958'); // v1.8.1
const preview = library('ad399601e5ad3b3e96216e74226df03268ecd317');
const stable = library('6519fb0711a0a2203c023504ce7c0062fa460541'); // v2.0.0
const ingredients = r => r.ingredients.map(i => [i.id, i.name, i.unit]);
const timers = r => r.steps.flatMap(s =>
  [s.timerPreset, ...(s.additionalTimers ?? [])].filter(Boolean).map(t => s.index + ':' + t.id));
const changed = (a,b) => JSON.stringify(a) !== JSON.stringify(b);
const lines = [];
for (const [id, current] of stable) {
  const old = legacy.get(id);
  const rc = preview.get(id);
  const entry = {};
  if (old.steps.length !== current.steps.length || changed(ingredients(old), ingredients(current))) {
    entry.steps = old.steps.length;
    entry.ingredients = ingredients(old);
  }
  if (rc.steps.length !== current.steps.length || changed(ingredients(rc), ingredients(current))) {
    if (rc.steps.length !== entry.steps || changed(ingredients(rc), entry.ingredients)) {
      throw new Error('预览版需独立的配料签名 ' + id);
    }
    entry.previewTimers = timers(rc);
  }
  if (entry.steps) lines.push('  ' + JSON.stringify(id) + ': ' + JSON.stringify(entry));
}
writeFileSync(new URL('../src/data/recipe_history.json', import.meta.url), '{\n' + lines.join(',\n') + '\n}\n');
console.log('历史配方签名', lines.length);
