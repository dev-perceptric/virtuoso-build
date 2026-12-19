import { createAction, PieceAuth } from '@activepieces/pieces-framework'
import { vbClient, vbProps } from '@activepieces/vb-pieces-common'

const STATS_DAYS = 30

export const getSiteStats = createAction({
  auth: PieceAuth.None(),
  requireAuth: false,
  name: 'get_site_stats',
  displayName: 'Get site stats',
  description: 'Gets page views and visitors for the last 30 days.',
  props: {
    project: vbProps.project({ kind: 'site', displayName: 'Site' }),
  },
  async run(ctx) {
    return vbClient(ctx).siteStats({ projectId: ctx.propsValue.project, days: STATS_DAYS })
  },
})
