import { Hono } from 'hono';
import { idParamSchema, type IdResponse } from '../../shared/api/common';
import { type ScheduledDto, type ScheduledListResponse, updateScheduledRequestSchema } from '../../shared/api/scheduled';
import { type AuthedEnv, requireSession } from '../auth/sessions';
import { todayIn } from '../clock';
import { runCommand } from '../commands/run-command';
import type { AppDeps } from '../http/app';
import { validate } from '../http/validate';
import {
  deleteSchedule,
  enterNow,
  getScheduled,
  listScheduled,
  loadSchedule,
  occurrenceRates,
  scheduledLabel,
  skipSchedule,
  updateSchedule,
} from './scheduled';

/** /api/scheduled (spec §5.6): upcoming scheduled transactions; every change is one undoable command. */
export function scheduledRoutes(deps: AppDeps) {
  const today = () => todayIn(deps.config.timeZone, deps.clock.now());

  return new Hono<AuthedEnv>()
    .use('*', requireSession(deps))
    .get('/', async (c) => c.json<ScheduledListResponse>({ scheduled: await listScheduled(deps.db) }))
    .patch('/:id', validate('param', idParamSchema), validate('json', updateScheduledRequestSchema), async (c) => {
      const { id } = c.req.valid('param');
      const body = c.req.valid('json');
      const now = today();
      await runCommand(deps, scheduledLabel('Edit'), (rec) => updateSchedule(rec, id, body, now));
      return c.json<ScheduledDto>(await getScheduled(deps.db, id));
    })
    .delete('/:id', validate('param', idParamSchema), async (c) => {
      const { id } = c.req.valid('param');
      await runCommand(deps, scheduledLabel('Delete'), (rec) => deleteSchedule(rec, id));
      return c.json<IdResponse>({ id });
    })
    .post('/:id/enter-now', validate('param', idParamSchema), async (c) => {
      const { id } = c.req.valid('param');
      const now = today();
      // Spec §9: NBP rates are quoted before the command, outside its transaction.
      const rates = await occurrenceRates(deps, await loadSchedule(deps.db, id), [now], now);
      const entered = await runCommand(deps, scheduledLabel('Enter'), (rec) => enterNow(rec, id, now, rates));
      return c.json<IdResponse>({ id: entered.id });
    })
    .post('/:id/skip', validate('param', idParamSchema), async (c) => {
      const { id } = c.req.valid('param');
      await runCommand(deps, scheduledLabel('Skip'), (rec) => skipSchedule(rec, id));
      return c.json<IdResponse>({ id });
    });
}
