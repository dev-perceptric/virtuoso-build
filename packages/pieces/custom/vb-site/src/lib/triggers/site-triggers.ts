import { vbProps, vbWebhookTrigger } from '@activepieces/vb-pieces-common'

export const sitePublished = vbWebhookTrigger({
  name: 'site_published',
  displayName: 'Site published',
  description: 'Starts when a new version of your site goes live.',
  kind: 'site.published',
  props: { project: vbProps.project({ kind: 'site', displayName: 'Site' }) },
  sampleData: { siteId: 'site_1', deployId: 'dep_1', url: 'https://example.com', publishedAt: '2026-12-18T10:00:00Z' },
  scope: (values) => ({ projectId: values.project }),
})

export const deployFailed = vbWebhookTrigger({
  name: 'deploy_failed',
  displayName: 'Deploy failed',
  description: 'Starts when your site fails to publish.',
  kind: 'site.deploy_failed',
  props: { project: vbProps.project({ kind: 'site', displayName: 'Site' }) },
  sampleData: { siteId: 'site_1', deployId: 'dep_2', error: 'Build failed', failedAt: '2026-12-18T10:00:00Z' },
  scope: (values) => ({ projectId: values.project }),
})
