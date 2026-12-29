import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { groupCopy, type AdaptiveCatalog, type SupportGroupAssignment, type SupportGroupPreview, type SupportSuggestion } from '@wasl/shared';
import { Button, Card, Select, Txt } from '../ui';
import { useConnected } from './context';

function useGroups<T>(path: string) {
  const { api } = useConnected();
  const [state, setState] = useState<{ path: string; data?: T; failed?: boolean }>();
  const [revision, reload] = useState(0);
  useEffect(() => {
    if (!path) return;
    let active = true;
    api.call<T>(path).then(
      data => { if (active) setState({ path, data }); },
      () => { if (active) setState({ path, failed: true }); },
    );
    return () => { active = false; };
  }, [api, path, revision]);
  return { ...(state?.path === path ? state : {}), retry: () => { setState(undefined); reload(v => v + 1); } };
}

export function NativeSupportGroups({ catalog }: { catalog: AdaptiveCatalog[] }) {
  const { ar } = useConnected();
  const t = groupCopy(ar);
  const [classId, setClass] = useState('');
  const preview = useGroups<SupportGroupPreview>(classId && 'support-groups/' + classId);
  return <Card>
    <Txt title>{t.title}</Txt>
    <Select label={t.chooseClass} value={classId} onChange={setClass}
      options={catalog.map(c => ({ value: c.id, label: (ar ? c.nameAr : c.nameEn) + ' · ' + c.section }))} />
    {preview.failed && <><Txt>{t.error}</Txt><Button secondary onPress={preview.retry}>{t.retry}</Button></>}
    {classId && !preview.failed && !preview.data && <Txt>{t.loading}</Txt>}
    {preview.data && !preview.data.suggestions.length && <Txt>{t.empty}</Txt>}
    {preview.data?.suggestions.map(group => <GroupEditor key={classId + group.students.map(row => row.student.id).join(':')}
      classId={classId} group={group} lessons={preview.data!.lessons} />)}
  </Card>;
}

function GroupEditor({ classId, group, lessons }: { classId: string; group: SupportSuggestion; lessons: SupportGroupPreview['lessons'] }) {
  const { ar, api } = useConnected();
  const t = groupCopy(ar);
  const [selected, setSelected] = useState(group.students.map(s => s.student.id));
  const [lessonId, setLesson] = useState(group.recommendedLessonIds[0] ?? '');
  const [status, setStatus] = useState<'idle' | 'busy' | 'saved' | 'error'>('idle');

  async function assign() {
    setStatus('busy');
    try {
      await api.call('support-groups/' + classId + '/assign', 'POST', { skillId: group.skill.id, lessonId, studentIds: selected });
      setStatus('saved');
    } catch { setStatus('error'); }
  }

  return <View style={{ gap: 8, marginTop: 16 }}>
    <Txt title>{(ar ? group.skill.nameAr : group.skill.nameEn) + ' · ' + t[group.level]}</Txt>
    {group.students.map(({ student, score, source }) => {
      const checked = selected.includes(student.id);
      return <Button key={student.id} secondary={!checked} disabled={status === 'busy'} onPress={() => {
        setSelected(checked ? selected.filter(id => id !== student.id) : [...selected, student.id]);
        setStatus('idle');
      }}>{(checked ? '✓ ' : '') + student.fullName + ' · ' + score + '% · ' + t[source]}</Button>;
    })}
    {lessons.length ? <Select label={t.lesson} value={lessonId} onChange={id => { if (status !== 'busy') { setLesson(id); setStatus('idle'); } }}
      options={lessons.map(l => ({ value: l.id, label: l.title + (group.recommendedLessonIds.includes(l.id) ? ' · ' + t.recommended : '') }))} />
      : <Txt>{t.noLessons}</Txt>}
    <Button disabled={!lessonId || !selected.length || status === 'busy' || status === 'saved'} onPress={() => void assign()}>{t.send}</Button>
    {status === 'saved' && <Txt accessibilityLiveRegion="polite">{t.saved}</Txt>}
    {status === 'error' && <Txt>{t.error}</Txt>}
  </View>;
}

export function NativeAssignedSupport() {
  const { ar, go } = useConnected();
  const t = groupCopy(ar);
  const rows = useGroups<SupportGroupAssignment[]>('support-groups/mine');
  return <Card><Txt title>{t.assigned}</Txt>
    {rows.failed ? <><Txt>{t.error}</Txt><Button secondary onPress={rows.retry}>{t.retry}</Button></>
      : !rows.data ? <Txt>{t.loading}</Txt> : !rows.data.length && <Txt>{t.noneAssigned}</Txt>}
    {rows.data?.map(row => <Button key={row.id} secondary onPress={() => void go({ page: 'lessons', id: row.lesson.id })}>
      {(ar ? row.skill.nameAr : row.skill.nameEn) + ' · ' + row.lesson.title}
    </Button>)}
  </Card>;
}
