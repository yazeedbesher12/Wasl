import { View } from 'react-native';
import { coachingCopy, SUPPORT_ACTIONS, type AdaptiveProgress } from '@wasl/shared';
import { Button, Txt } from '../ui';
import { useConnected } from './context';

export function NativeCoaching({ progress, disabled, send }: {
  progress: AdaptiveProgress; disabled: boolean; send: (route: string, body: object) => void;
}) {
  const { ar, go } = useConnected();
  const t = coachingCopy(ar);
  const c = progress.coaching;
  const q = c?.check;
  if (progress.assistancePaused) return <Txt muted>{t.locked}</Txt>;
  return <>
    {progress.supportHistory?.map(s => <View key={s.skill.id} style={{ gap: 8 }}>
      <Txt title>{t.name(s.skill)}</Txt><Txt>{t.results(s)}</Txt>
      {!!s.levels.length && <Txt muted>{s.levels.map(l => t.levels[l]).join(ar ? ' ← ' : ' → ')}</Txt>}
      {s.last && <Txt accessibilityLiveRegion="polite">{t.last[s.last]}</Txt>}
      {s.needsTeacher && <Txt>{t.teacher}</Txt>}
    </View>)}
    {c && !c.needsTeacher && <View style={{ gap: 12, backgroundColor: '#F0F6FF', borderRadius: 16, padding: 14 }}>
      <Txt title>{t.name(c.skill)} · {t.levels[c.recommended]}</Txt>
      <Txt>{c.prerequisite ? t.gap : t.why}</Txt>
      {q && <>
        <Txt>{q.confirmation ? (ar ? 'سؤال تحقق مستقل قبل اختيار العلاج' : 'Independent verification before choosing support') : t.check}</Txt><Txt muted>{q.helped ? t.assisted : t.independent}</Txt><Txt title>{q.text}</Txt>
        {q.options.map(o => <Button secondary key={o.id} disabled={disabled}
          onPress={() => send('check/answer', { questionId: q.id, optionId: o.id })}>{o.text}</Button>)}
      </>}
      {c.message && <>
        <Txt>{t.levels[c.message.level]}</Txt>
        <Txt accessibilityLiveRegion="polite" style={{ writingDirection: (c.message.text ? c.message.locale === 'ar' : ar) ? 'rtl' : 'ltr' }}>
          {c.message.text || t.unavailable}
        </Txt>
      </>}
      {!c.lessons.length && <Txt>{t.noLesson}</Txt>}
      {!q?.confirmation && c.lessons.map(l => <Button secondary key={l.id} onPress={() => void go({ page: 'lessons', id: l.id })}>{l.title}</Button>)}
      {c.lessons.length > 0 && !c.pauseForCheck && !q?.confirmation && SUPPORT_ACTIONS.map(action =>
        <Button secondary={action !== 'recommended'} key={action} disabled={disabled}
          onPress={() => send('explain', { action, locale: ar ? 'ar' : 'en', revision: c.revision })}>{t.actions[action]}</Button>)}
      {!q && c.message && (c.noFresh ? <Txt>{t.noFresh}</Txt> :
        <Button disabled={disabled} onPress={() => send('check', { revision: c.revision })}>{t.check}</Button>)}
    </View>}
  </>;
}
