const assert = require('node:assert/strict');
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
async function prepareMisconception(send, publish = true) {
  const create = async (path, body) => {
    const result = await send(path, body);
    assert.equal(result.status, 201, path);
    return result.body;
  };
  const skill = await create('skills', {subjectId: id(404), nameEn: 'Fractions', nameAr: 'الكسور'});
  const questions = [];
  for (let i = 0; i < 3; i++) questions.push(await create('question-banks/' + id(701) + '/questions', {
    text: 'Fraction verification ' + (i + 1), type: 'MULTIPLE_CHOICE', points: 1,
    options: [{text: 'Use common denominator', isCorrect: true}, {text: 'Add both parts', isCorrect: false}],
  }));
  const body = {sectionSubjectId: id(405), unitId: id(407), bankId: id(701), targetIds: [skill.id], mode: 'PRACTICE', limit: 1,
    misconceptions: [{id: 'pattern-1', skillId: skill.id, nameAr: 'جمع البسط والمقام مباشرة', nameEn: 'Adding both parts directly', lessonIds: [id(408)]}],
    items: questions.map(q => ({id: q.id, skillId: skill.id, difficulty: 2,
      misconceptionTags: [{optionId: q.options.find(o => !o.isCorrect).id, misconceptionId: 'pattern-1'}]})),
  };
  return {body, questions, pool: publish ? await create('adaptive', body) : undefined};
}
module.exports = {prepareMisconception};
