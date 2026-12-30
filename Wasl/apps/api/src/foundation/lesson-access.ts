import type { AuthUser } from '../auth/auth.types';
import type { Repositories } from './repositories';
import { notFound, requireEnrolled, staffClass } from './support.context';

export async function supportLesson(r: Repositories, actor: AuthUser, id: string, write = false) {
  const lesson = await r.content.getLesson(id);
  const unit = lesson && await r.content.getUnit(lesson.unitId);
  if (!lesson || !unit) throw notFound();
  if (actor.role === 'TEACHER') await staffClass(r, actor, unit.sectionSubjectId, write);
  else {
    if (lesson.status !== 'PUBLISHED') throw notFound();
    await requireEnrolled(r, unit.sectionSubjectId, actor.sub);
  }
  return { lesson, unit };
}
