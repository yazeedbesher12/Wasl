const assert = require('node:assert/strict');
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
async function prepareReview(teacher, student) {
  const post = async (send, path, body, expected = 201) => {const r = await send(path, body); assert.equal(r.status, expected, path); return r.body;};
  const skill = await post(teacher, 'skills', {subjectId: id(404), nameEn: 'Recall skill', nameAr: 'مهارة للمراجعة'});
  const items = [];
  for (let i = 0; i < 7; i++) {
    const q = await post(teacher, 'question-banks/' + id(701) + '/questions', {type: 'MULTIPLE_CHOICE', text: 'Recall question ' + i, points: 1,
      options: [{text: 'Independent answer', isCorrect: true}, {text: 'Try again', isCorrect: false}]});
    items.push({id: q.id, skillId: skill.id, difficulty: 2, hint: 'Recall your lesson'});
  }
  const dto = {sectionSubjectId: id(405), unitId: id(407), bankId: id(701), targetIds: [skill.id], limit: 3};
  const diagnostic = await post(teacher, 'adaptive', {...dto, mode: 'DIAGNOSTIC', items: items.slice(0,3)});
  await post(teacher, 'adaptive', {...dto, mode: 'PRACTICE', items});
  let p = await post(student, 'adaptive/' + diagnostic.id + '/start', {}, 200);
  for (let i = 0; i < 3; i++) p = await post(student, 'adaptive/' + diagnostic.id + '/answer', {questionId: p.current.id, optionId: p.current.options.find(o => o.text === 'Independent answer').id}, 200);
  assert.equal(p.report[0].finding, 'mastered');
}
module.exports = {prepareReview};
