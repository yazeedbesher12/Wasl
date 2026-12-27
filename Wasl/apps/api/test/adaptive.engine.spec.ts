import { adaptiveRules, select, summarize, type Pool, type State } from '../src/foundation/adaptive.engine';

const pool: Pool = {
  targets: ['a', 'b'], rules: adaptiveRules(),
  skills: ['a', 'b'].map(id => ({ id, nameAr: id, nameEn: id, prerequisiteIds: [] })),
  items: ['a', 'b'].flatMap(skillId => [1, 2, 3].map(difficulty => ({
    id: skillId + difficulty, skillId, difficulty, text: '', key: '', options: [],
  }))),
};
const initial = (values: number[]): State => ({ prior: { a: values }, current: null, answers: [], helped: false });

it('uses a conservative start and accumulated prior evidence without awarding mastery', () => {
  expect(select(pool, initial([1]), 10)).toBe('a2');
  expect(select(pool, initial([0, 0]), 10)).toBe('a2');
  expect(select(pool, initial([1, 1, 1]), 10)).toBe('a3');
  expect(select(pool, initial([0, 0, 0]), 10)).toBe('a1');
  expect(summarize(pool, initial([1, 1, 1]), 'a').finding).toBe('insufficient');
});

it('balances coverage and never reuses an answered item', () => {
  const state = initial([]);
  const seen = [];
  for (let i = 0; i < 6; i++) {
    const id = select(pool, state, 10)!;
    expect(id[0]).toBe(i % 2 ? 'b' : 'a');
    seen.push(id);
    state.answers.push({ id, skillId: id[0], correct: true, helped: false, optionId: 'x' });
  }
  expect(new Set(seen).size).toBe(6);
  expect(select(pool, state, 10)).toBeNull();
});

it('skips mastered prerequisites but samples unknown prerequisites before the target', () => {
  const chained = { ...pool, targets: ['b'], skills: [pool.skills[0], { ...pool.skills[1], prerequisiteIds: ['a'] }] };
  expect(select(chained, initial([1, 1, 1]), 2)).toBe('b2');
  expect(select(chained, initial([0]), 2)).toBe('a2');
  expect(select({ ...chained, items: chained.items.slice(3) }, initial([]), 2)).toBe('b2');
});

it('enforces configurable thresholds and rejects single-answer configurations', () => {
  expect(() => adaptiveRules(1)).toThrow();
  expect(() => adaptiveRules(3, 0.6, 0.7)).toThrow();
  expect(select({ ...pool, rules: adaptiveRules(2) }, initial([1, 1]), 10)).toBe('a3');
});
