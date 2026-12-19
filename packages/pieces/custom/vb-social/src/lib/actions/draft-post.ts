import { createAction, PieceAuth, Property } from '@activepieces/pieces-framework'
import { vbClient } from '@activepieces/vb-pieces-common'

export const draftPost = createAction({
  auth: PieceAuth.None(),
  requireAuth: false,
  name: 'draft_post',
  displayName: 'Draft social post',
  description: 'Saves a social post as a draft for your brand. It is never published from here.',
  props: {
    text: Property.LongText({ displayName: 'Text', required: true }),
    channels: Property.MultiSelectDropdown({
      auth: PieceAuth.None(),
      displayName: 'Channels',
      required: true,
      refreshers: [],
      options: async (_propsValue, context) => {
        const channels = await vbClient(context).listSocialChannels()
        return channels.length === 0
          ? { options: [], disabled: true, placeholder: 'Connect a social channel in VirtuosoBuild first.' }
          : { options: channels.map((channel) => ({ label: `${channel.name} (${channel.network})`, value: channel.id })) }
      },
    }),
    imageUrl: Property.ShortText({ displayName: 'Image URL', required: false }),
  },
  async run(ctx) {
    return vbClient(ctx).draftPost({
      text: ctx.propsValue.text,
      channels: ctx.propsValue.channels,
      imageUrl: ctx.propsValue.imageUrl ?? undefined,
      causedByFlowId: ctx.flows.current.id,
    })
  },
})
