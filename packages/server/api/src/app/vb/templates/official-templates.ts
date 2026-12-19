import { createHash } from 'crypto'
import { existsSync, readdirSync, readFileSync } from 'fs'
import path from 'path'
import { isNil } from '@activepieces/core-utils'
import { CreateTemplateRequestBody, Template, TemplateStatus, TemplateType } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../../core/db/repo-factory'
import { templateValidator } from '../../template/template-validator'
import { TemplateEntity } from '../../template/template.entity'

const templateRepo = repoFactory<Template>(TemplateEntity)

export const vbOfficialTemplates = {
    files(): OfficialTemplateFile[] {
        const dir = findTemplatesDir()
        if (isNil(dir)) {
            return []
        }
        return readdirSync(dir)
            .filter((file) => file.endsWith('.json'))
            .sort()
            .map((file) => ({
                slug: file.replace(JSON_EXTENSION, ''),
                body: CreateTemplateRequestBody.parse(JSON.parse(readFileSync(path.join(dir, file), 'utf8'))),
            }))
    },
    idFor(slug: string): string {
        return `${ID_PREFIX}${createHash('sha256').update(slug).digest('hex').slice(0, ID_LENGTH - ID_PREFIX.length)}`
    },
    async seed(log: FastifyBaseLogger): Promise<number> {
        const files = vbOfficialTemplates.files()
        const saved = await Promise.all(files.map(async ({ slug, body }) => {
            const { flows, pieces } = await templateValidator.validateAndPrepare({ flows: body.flows, log })
            await templateRepo().save({
                id: vbOfficialTemplates.idFor(slug),
                name: body.name,
                type: TemplateType.OFFICIAL,
                summary: body.summary,
                description: body.description,
                platformId: null,
                tags: body.tags ?? [],
                blogUrl: body.blogUrl,
                metadata: body.metadata,
                author: body.author,
                categories: body.categories,
                pieces,
                flows,
                status: TemplateStatus.PUBLISHED,
            })
            return slug
        }))
        await templateRepo().createQueryBuilder()
            .delete()
            .where('id LIKE :prefix', { prefix: `${ID_PREFIX}%` })
            .andWhere('type = :type', { type: TemplateType.OFFICIAL })
            .andWhere('id NOT IN (:...kept)', { kept: saved.length > 0 ? saved.map((slug) => vbOfficialTemplates.idFor(slug)) : [''] })
            .execute()
        log.info({ vb: { officialTemplates: saved.length } }, '[vbOfficialTemplates] official templates ready')
        return saved.length
    },
    categories(): string[] {
        return [...new Set(vbOfficialTemplates.files().flatMap(({ body }) => body.categories))].sort()
    },
}

function findTemplatesDir(): string | null {
    const candidates = [process.cwd(), __dirname].flatMap((start) => ancestorsOf(start))
    return candidates.map((dir) => path.join(dir, TEMPLATES_RELATIVE_PATH)).find((dir) => existsSync(dir)) ?? null
}

function ancestorsOf(start: string): string[] {
    const parent = path.dirname(start)
    if (parent === start) {
        return [start]
    }
    return [start, ...ancestorsOf(parent)]
}

const TEMPLATES_RELATIVE_PATH = path.join('vb', 'templates')
const JSON_EXTENSION = /\.json$/
const ID_PREFIX = 'vbtpl'
const ID_LENGTH = 21

export type OfficialTemplateFile = {
    slug: string
    body: CreateTemplateRequestBody
}
