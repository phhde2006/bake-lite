/**
 * Read-only structural audit of the 500 imported recipes. Run with --json
 * for a full worklist. The 30 TypeScript recipes are outside this dataset.
 * A missing reference requires a human check, not automatic assignment.
 */
import { readFile } from 'node:fs/promises';

const data = new URL('../src/data/recipes_500.json', import.meta.url);
const recipes = JSON.parse(await readFile(data, 'utf8'));
const items = [];
const invalidReferences = [];
for (const recipe of recipes) {
  const declared = new Set(recipe.ingredients.map(i => i.id));
  const used = new Set();
  for (const step of recipe.steps) {
    for (const id of step.ingredientIds) {
      used.add(id);
      if (!declared.has(id)) invalidReferences.push({ recipe: recipe.id, step: step.index, id });
    }
  }
  const missing = recipe.ingredients.filter(i => !used.has(i.id)).map(({ id, name }) => ({ id, name }));
  if (missing.length) items.push({ id: recipe.id, name: recipe.name, missing });
}
items.sort((a, b) => b.missing.length - a.missing.length || a.id.localeCompare(b.id));
const summary = {
  recipes: recipes.length,
  steps: recipes.reduce((sum, recipe) => sum + recipe.steps.length, 0),
  recipesWithGaps: items.length,
  ingredientsWithoutStep: items.reduce((sum, r) => sum + r.missing.length, 0),
  invalidReferences: invalidReferences.length
};
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ summary, items, invalidReferences }, null, 2));
} else {
  console.log(summary);
  for (const { id, name, missing } of items.slice(0, 10)) {
    console.log(id, name, missing.map(i => i.name).join('、'));
  }
  if (items.length > 10) console.log('使用 --json 查看全部条目。');
  if (invalidReferences.length) console.log(invalidReferences);
}
if (invalidReferences.length) process.exitCode = 1;
