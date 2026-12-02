import { Hono } from 'hono';
import { type ReportsDto, reportsQuerySchema } from '../../shared/api/reports';
import { type AuthedEnv, requireSession } from '../auth/sessions';
import { todayIn } from '../clock';
import type { AppDeps } from '../http/app';
import { validate } from '../http/validate';
import { loadReports } from './report-queries';

/** /api/reports (read-only): Reflect's income, spending, net worth and Age of Money per month. */
export function reportRoutes(deps: AppDeps) {
  return new Hono<AuthedEnv>()
    .use('*', requireSession(deps))
    .get('/', validate('query', reportsQuerySchema), async (c) => {
      const { from, to } = c.req.valid('query');
      const today = todayIn(deps.config.timeZone, deps.clock.now());
      // One read-only snapshot for all the queries.
      const reports = await deps.db.transaction((tx) => loadReports(tx, from, to, today), {
        isolationLevel: 'repeatable read',
        accessMode: 'read only',
      });
      return c.json<ReportsDto>(reports);
    });
}
