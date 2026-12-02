import { queryOptions } from '@tanstack/react-query';
import { api, unwrap } from '../lib/api';

/** GET /api/reports: Reflect's income, spending, net worth and Age of Money for the months `from` … `to`. */
export const reportsQuery = ({ from, to }: { from: string; to: string }) =>
  queryOptions({
    queryKey: ['reports', from, to],
    queryFn: () => unwrap(api.api.reports.$get({ query: { from, to } })),
  });
