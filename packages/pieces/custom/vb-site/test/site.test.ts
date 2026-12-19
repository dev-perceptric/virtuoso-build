import { afterEach, describe, expect, test, vi } from 'vitest'
import { API, fakeVb, hookContext, memoryStore } from '../../vb-common/test/harness'
import { vbSite } from '../src'
import { getSiteStats } from '../src/lib/actions/get-site-stats'

afterEach(() => vi.unstubAllGlobals())

describe('sites', () => {
  test('the piece has two triggers and one action', () => {
    expect(Object.keys(vbSite.triggers()).sort()).toEqual(['deploy_failed', 'site_published'])
    expect(Object.keys(vbSite.actions())).toEqual(['get_site_stats'])
  })

  test('get_site_stats asks for 30 days', async () => {
    const seen = fakeVb({ [`GET ${API}/sites/site_1/stats`]: { views: 120, visitors: 80, days: 30 } })
    expect(await getSiteStats.run(hookContext({ store: memoryStore(), propsValue: { project: 'site_1' } }))).toEqual({ views: 120, visitors: 80, days: 30 })
    expect(seen[0].query).toEqual({ days: '30' })
  })

  test('the site dropdown lists sites from the workspace', async () => {
    const seen = fakeVb({ [`GET ${API}/projects`]: { data: [{ id: 'site_1', name: 'Acme', kind: 'site' }] } })
    const options = await getSiteStats.props.project.options({}, hookContext({ store: memoryStore() }))
    expect(options).toEqual({ options: [{ label: 'Acme', value: 'site_1' }] })
    expect(seen[0].query).toEqual({ kind: 'site' })
  })
})
