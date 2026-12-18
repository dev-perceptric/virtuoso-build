import { FastifyInstance } from 'fastify'

export async function vbModule(app: FastifyInstance): Promise<void> {
    app.log.info({ vb: { edition: 'virtuosobuild' } }, 'VirtuosoBuild module loaded')
}
