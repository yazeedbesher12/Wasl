const OWNER_KEY = 'wasl.offline.owner.v1';
const packs = document.getElementById('packs');
const notice = document.getElementById('status');
const working = new Set();
const messages = {
  en: {
    title: 'Offline learning packs', empty: 'No packs saved on this device.',
    account: 'Open Wasl and sign in to the student account that downloaded the packs.',
    read: 'I finished reading', hint: 'Show hint', sync: 'Sync progress', synced: 'Progress synced',
    pending: 'Progress saved on this device.', failed: 'Sync failed. Your progress is still saved on this device.',
    remove: 'Remove saved copy', confirm: 'Remove this downloaded pack and any unsynced progress?',
    question: 'Practice', score: 'Correct answers after sync', storage: 'Could not save on this device.',
  },
  ar: {
    title: 'حزم التعلّم دون إنترنت', empty: 'ما في حزم محفوظة على هذا الجهاز.',
    account: 'افتح وصل وسجّل الدخول بحساب الطالب اللي نزّل الحزم.',
    read: 'أنهيت القراءة', hint: 'اعرض التلميح', sync: 'زامن التقدّم', synced: 'تمت مزامنة التقدّم',
    pending: 'التقدّم محفوظ على جهازك.', failed: 'تعذّرت المزامنة. تقدّمك محفوظ على الجهاز.',
    remove: 'احذف النسخة المحفوظة', confirm: 'تحذف الحزمة المحفوظة وأي تقدّم غير متزامن؟',
    question: 'تدريب', score: 'الإجابات الصحيحة بعد المزامنة', storage: 'تعذّر الحفظ على هذا الجهاز.',
  },
};

function owner() {
  try { return JSON.parse(localStorage.getItem(OWNER_KEY) || 'null'); }
  catch { return null; }
}
function key(who) { return 'wasl.offline.packs.v1:' + who.studentId + ':' + who.schoolId; }
function rows(who) {
  if (!who) return [];
  try {
    return JSON.parse(localStorage.getItem(key(who)) || '[]')
      .filter(r => r.pack.studentId === who.studentId && r.pack.schoolId === who.schoolId);
  } catch { return []; }
}
function copy() { return messages[owner()?.locale === 'ar' ? 'ar' : 'en']; }
function matches(who) {
  const current = owner();
  return current?.studentId === who.studentId && current?.schoolId === who.schoolId;
}
function save(who, transform) {
  if (!matches(who)) return false;
  try { localStorage.setItem(key(who), JSON.stringify(transform(rows(who)))); return true; }
  catch { notice.textContent = copy().storage; return false; }
}
function update(who, id, change) {
  if (save(who, list => list.map(r => r.pack.id === id ? change(r) : r))) render();
}
function element(tag, text, parent, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  parent.append(node);
  return node;
}
function button(text, parent, run, disabled = false) {
  const node = element('button', text, parent);
  node.disabled = disabled;
  node.addEventListener('click', run);
  return node;
}
async function sync(who, id) {
  const draft = rows(who).find(row => row.pack.id === id);
  if (!draft?.dirty || working.has(id) || !matches(who)) return;
  working.add(id);
  notice.textContent = '';
  render();
  try {
    const response = await fetch('/api/wasl/me', { cache: 'no-store' });
    if (!response.ok) throw new Error('Session');
    const me = await response.json();
    if (!matches(who) || me.id !== who.studentId || me.activeSchoolId !== who.schoolId || me.activeRole !== 'STUDENT') throw new Error('Session');
    const payload = { read: draft.read, answers: draft.answers };
    const saved = await fetch('/api/wasl/offline-packs/' + id + '/sync', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    if (!saved.ok) throw new Error('Sync');
    const result = await saved.json();
    update(who, id, current => ({ ...current, synced: result,
      dirty: JSON.stringify({ read: current.read, answers: current.answers }) !== JSON.stringify(payload) }));
  } catch { notice.textContent = copy().failed; }
  finally { working.delete(id); render(); }
}
function render() {
  const who = owner();
  const t = copy();
  document.documentElement.lang = who?.locale === 'ar' ? 'ar' : 'en';
  document.documentElement.dir = who?.locale === 'ar' ? 'rtl' : 'ltr';
  document.getElementById('title').textContent = t.title;
  packs.replaceChildren();
  const list = rows(who);
  if (!list.length) element('p', who ? t.empty : t.account, packs);
  for (const draft of list) {
    const pack = draft.pack;
    const busy = working.has(pack.id);
    const article = element('article', '', packs);
    element('h2', pack.title, article);
    element('p', pack.body, article, 'lesson');
    button((draft.read ? '✓ ' : '') + t.read, article, () => update(who, pack.id, current => ({ ...current, read: true, dirty: true })), draft.read);
    for (const [i, question] of pack.items.entries()) {
      const field = element('fieldset', '', article);
      element('legend', t.question + ' ' + (i + 1), field);
      element('p', question.text, field);
      const answer = draft.answers.find(a => a.questionId === question.id);
      if (question.hint) {
        if (draft.hints.includes(question.id)) element('p', question.hint, field);
        else button(t.hint, field, () => update(who, pack.id, current =>
          ({ ...current, hints: [...new Set([...current.hints, question.id])] })), !!answer);
      }
      for (const option of question.options) {
        button((answer?.optionId === option.id ? '✓ ' : '') + option.text, field, () => update(who, pack.id, current => {
          if (current.answers.some(a => a.questionId === question.id)) return current;
          return { ...current, dirty: true, answers: [...current.answers, {
            questionId: question.id, optionId: option.id, helped: current.hints.includes(question.id),
          }] };
        }), !!answer);
      }
    }
    if (draft.synced) element('p', t.score + ' · ' + draft.synced.correct + '/' + draft.synced.answered, article);
    if (draft.dirty) element('p', t.pending, article);
    else if (draft.synced) element('p', t.synced, article);
    button(t.sync, article, () => void sync(who, pack.id), busy || !draft.dirty);
    button(t.remove, article, () => {
      if (window.confirm(t.confirm) && save(who, list => list.filter(row => row.pack.id !== pack.id))) render();
    }, busy);
  }
}
function syncAll() {
  const who = owner();
  if (who) for (const row of rows(who)) if (row.dirty) void sync(who, row.pack.id);
}
window.addEventListener('online', syncAll);
window.addEventListener('storage', render);
render();
if (navigator.onLine) syncAll();
