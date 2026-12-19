import { vbProps, vbWebhookTrigger } from '@activepieces/vb-pieces-common'

export const formSubmitted = vbWebhookTrigger({
  name: 'form_submitted',
  displayName: 'Form submitted',
  description: 'Starts when someone sends a form on your site.',
  kind: 'form.submitted',
  props: {
    project: vbProps.project({ kind: 'site', displayName: 'Site' }),
    form: vbProps.form(),
  },
  sampleData: {
    id: 'sub_1',
    form: 'contact',
    fields: { name: 'Ada Lovelace', email: 'ada@example.com', message: 'Hello!' },
    pageUrl: 'https://example.com/contact',
    submittedAt: '2026-12-18T10:00:00Z',
  },
  scope: (values) => ({ projectId: values.project, form: values.form }),
})
