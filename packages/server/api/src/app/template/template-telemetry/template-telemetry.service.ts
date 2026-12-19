import { TemplateTelemetryEvent } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'

// VB-SEAM: template events stay inside VirtuosoBuild and are never sent to Activepieces
export const templateTelemetryService = (log: FastifyBaseLogger) => ({
    sendEvent({ event, projectId }: SendEventParams): void {
        log.debug({ template: { event: event.eventType }, project: { id: projectId } }, 'Template telemetry is off')
    },

    sendEventForPlatform({ event, platformId }: SendEventForPlatformParams): void {
        log.debug({ template: { event: event.eventType }, platform: { id: platformId } }, 'Template telemetry is off')
    },
})

type SendEventParams = {
    event: TemplateTelemetryEvent
    projectId: string
}

type SendEventForPlatformParams = {
    event: TemplateTelemetryEvent
    platformId: string | null
}
