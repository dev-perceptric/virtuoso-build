import { createAction, PieceAuth, Property } from '@activepieces/pieces-framework'
import { vbClient } from '@activepieces/vb-pieces-common'

export const sendEmail = createAction({
  auth: PieceAuth.None(),
  requireAuth: false,
  name: 'send_email',
  displayName: 'Send email',
  description: 'Sends an email from your workspace. You can send to workspace members, the owner, or addresses on your workspace email list.',
  props: {
    to: Property.ShortText({ displayName: 'To', description: 'One email address.', required: true }),
    subject: Property.ShortText({ displayName: 'Subject', required: true }),
    html: Property.LongText({ displayName: 'Message', description: 'HTML or plain text.', required: true }),
  },
  async run(ctx) {
    return vbClient(ctx).sendEmail({
      to: ctx.propsValue.to.trim(),
      subject: ctx.propsValue.subject,
      html: ctx.propsValue.html,
      causedByFlowId: ctx.flows.current.id,
    })
  },
})
