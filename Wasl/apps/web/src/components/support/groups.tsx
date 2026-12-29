'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { groupCopy, type AdaptiveCatalog, type SupportGroupAssignment, type SupportGroupPreview, type SupportSuggestion } from '@wasl/shared';
import { api } from '@/lib/connected/http';

type LessonLink = (id: string) => string;

export function SupportGroups({ ar, catalog }: { ar: boolean; catalog: AdaptiveCatalog[] }) {
  const t = groupCopy(ar);
  const [classId, setClass] = useState('');
  const [preview, setPreview] = useState<SupportGroupPreview>();
  const [failed, setFailed] = useState(false);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    if (!classId) return;
    let active = true;
    api<SupportGroupPreview>('support-groups/' + classId).then(
      data => { if (active) setPreview(data); },
      () => { if (active) setFailed(true); },
    );
    return () => { active = false; };
  }, [classId, revision]);

  return <section className="adaptive-stack">
    <h3>{t.title}</h3>
    <label>{t.chooseClass}{' '}
      <select value={classId} onChange={e => { setPreview(undefined); setFailed(false); setClass(e.target.value); }}>
        <option value="">{t.chooseClass}</option>
        {catalog.map(c => <option key={c.id} value={c.id}>{ar ? c.nameAr : c.nameEn} · {c.section}</option>)}
      </select>
    </label>
    {failed && <p role="alert">{t.error} <button className="button secondary" onClick={() => { setFailed(false); refresh(v => v + 1); }}>{t.retry}</button></p>}
    {classId && !failed && !preview && <p role="status">{t.loading}</p>}
    {preview && !preview.suggestions.length && <p>{t.empty}</p>}
    {preview?.suggestions.map(group => <GroupEditor key={classId + group.students.map(row => row.student.id).join(':')}
      ar={ar} classId={classId} group={group} lessons={preview.lessons} />)}
  </section>;
}

function GroupEditor({ ar, classId, group, lessons }: { ar: boolean; classId: string; group: SupportSuggestion; lessons: SupportGroupPreview['lessons'] }) {
  const t = groupCopy(ar);
  const [selected, setSelected] = useState(group.students.map(s => s.student.id));
  const [lessonId, setLesson] = useState(group.recommendedLessonIds[0] ?? '');
  const [status, setStatus] = useState<'idle' | 'busy' | 'saved' | 'error'>('idle');

  async function assign() {
    setStatus('busy');
    try {
      await api('support-groups/' + classId + '/assign', 'POST', { skillId: group.skill.id, lessonId, studentIds: selected });
      setStatus('saved');
    } catch { setStatus('error'); }
  }

  return <fieldset className="adaptive-row" disabled={status === 'busy'}>
    <legend>{ar ? group.skill.nameAr : group.skill.nameEn} · {t[group.level]}</legend>
    {group.students.map(({ student, score, source }) => <label key={student.id}>
      <input type="checkbox" checked={selected.includes(student.id)} onChange={e => {
        setSelected(e.target.checked ? [...selected, student.id] : selected.filter(id => id !== student.id));
        setStatus('idle');
      }} /> {student.fullName} · {score}% · {t[source]}
    </label>)}
    {lessons.length ? <label>{t.lesson}{' '}
      <select value={lessonId} onChange={e => { setLesson(e.target.value); setStatus('idle'); }}>
        <option value="">{t.lesson}</option>
        {lessons.map(l => <option key={l.id} value={l.id}>
          {l.title}{group.recommendedLessonIds.includes(l.id) && ' · ' + t.recommended}
        </option>)}
      </select>
    </label> : <p>{t.noLessons}</p>}
    <button className="button" disabled={!lessonId || !selected.length || status === 'saved'} onClick={() => void assign()}>{t.send}</button>
    {status === 'saved' && <p role="status">{t.saved}</p>}
    {status === 'error' && <p role="alert">{t.error}</p>}
  </fieldset>;
}

export function AssignedSupport({ ar, lesson }: { ar: boolean; lesson: LessonLink }) {
  const [rows, setRows] = useState<SupportGroupAssignment[]>();
  const [failed, setFailed] = useState(false);
  const [revision, refresh] = useState(0);
  const t = groupCopy(ar);
  useEffect(() => {
    let active = true;
    api<SupportGroupAssignment[]>('support-groups/mine').then(
      data => { if (active) setRows(data); }, () => { if (active) setFailed(true); },
    );
    return () => { active = false; };
  }, [revision]);

  return <section className="adaptive-stack">
    <h3>{t.assigned}</h3>
    {failed ? <p role="alert">{t.error} <button className="button secondary" onClick={() => { setFailed(false); refresh(v => v + 1); }}>{t.retry}</button></p>
      : !rows ? <p role="status">{t.loading}</p> : !rows.length && <p>{t.noneAssigned}</p>}
    {rows?.map(row => <p key={row.id}>{ar ? row.skill.nameAr : row.skill.nameEn} · <Link href={lesson(row.lesson.id)}>{row.lesson.title}</Link></p>)}
  </section>;
}
