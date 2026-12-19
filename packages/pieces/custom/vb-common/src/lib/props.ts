import { PieceAuth, Property } from '@activepieces/pieces-framework'
import { vbClient } from './client'

export const vbProps = {
  project({ kind, displayName }: { kind: 'app' | 'site', displayName: string }) {
    return Property.Dropdown({
      auth: PieceAuth.None(),
      displayName,
      required: true,
      refreshers: [],
      options: async (_propsValue, context) => {
        const projects = await vbClient(context).listProjects(kind)
        return projects.length === 0
          ? { options: [], disabled: true, placeholder: `No ${kind === 'app' ? 'apps' : 'sites'} in this workspace yet.` }
          : { options: projects.map((project) => ({ label: project.name, value: project.id })) }
      },
    })
  },
  entity() {
    return Property.Dropdown({
      auth: PieceAuth.None(),
      displayName: 'Data type',
      required: true,
      refreshers: ['project'],
      options: async ({ project }, context) => {
        if (typeof project !== 'string' || project.length === 0) {
          return { options: [], disabled: true, placeholder: 'Pick an app first.' }
        }
        const entities = await vbClient(context).listEntities(project)
        return { options: entities.map((entity) => ({ label: entity.label, value: entity.name })) }
      },
    })
  },
  form() {
    return Property.Dropdown({
      auth: PieceAuth.None(),
      displayName: 'Form',
      required: true,
      refreshers: ['project'],
      options: async ({ project }, context) => {
        if (typeof project !== 'string' || project.length === 0) {
          return { options: [], disabled: true, placeholder: 'Pick a site first.' }
        }
        const forms = await vbClient(context).listForms(project)
        return { options: forms.map((form) => ({ label: form.label, value: form.name })) }
      },
    })
  },
}
