import { isNil } from '@activepieces/core-utils'
import dayjs from 'dayjs'
import { GithubComment, GithubFile, GithubIssue, GithubRepository } from './github-api'

export const githubText = {
    documentsIn(files: GithubFile[]): GithubFile[] {
        return files
            .filter((file) => file.type === 'blob' && isDocument(file.path) && (file.size ?? 0) > 0 && (file.size ?? 0) <= MAX_FILE_BYTES)
            .sort((a, b) => orderOf(a.path) - orderOf(b.path) || a.path.localeCompare(b.path))
    },
    addressOf({ repository, path }: { repository: GithubRepository, path: string }): string {
        const parts = [...repository.default_branch.split('/'), ...path.split('/')].map((part) => encodeURIComponent(part))
        return `${repository.html_url}/blob/${parts.join('/')}`
    },
    document({ repository, path, raw }: { repository: GithubRepository, path: string, raw: string }): { title: string, text: string } {
        const { title, body } = withoutPreface(raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'))
        const text = MARKDOWN.test(path) || !/\.[a-z]+$/i.test(path) ? plain(body) : headings(body)
        const ownTitle = title ?? /^#{1,2} +(.+)$/m.exec(text)?.[1]?.trim()
        return { title: (isNil(ownTitle) || ownTitle.length === 0 ? path : ownTitle).slice(0, MAX_TITLE), text: text.length === 0 ? '' : `${repository.full_name}: ${path}\n\n${text}` }
    },
    isByRobot(item: { user?: { login: string, type?: string } | null }): boolean {
        return item.user?.type === 'Bot' || (item.user?.login ?? '').endsWith('[bot]')
    },
    issue({ repository, issue, comments }: { repository: GithubRepository, issue: GithubIssue, comments: GithubComment[] }): { title: string, text: string } {
        const kind = isNil(issue.pull_request) ? 'Issue' : 'Pull request'
        const state = isNil(issue.pull_request?.merged_at) ? issue.state : 'merged'
        const labels = issue.labels.map((label) => typeof label === 'string' ? label : label.name ?? '').filter((label) => label.length > 0)
        const about = [
            `${kind} #${issue.number} in ${repository.full_name}, ${state}. Opened by ${nameOf(issue.user)} on ${dayOf(issue.created_at)}.`,
            ...(labels.length === 0 ? [] : [`Labels: ${labels.join(', ')}`]),
        ].join('\n')
        const said = comments
            .filter((comment) => !githubText.isByRobot(comment))
            .map((comment) => `# Comment by ${nameOf(comment.user)}, ${dayOf(comment.created_at)}\n\n${below(plain(comment.body ?? ''))}`)
        return {
            title: `#${issue.number} ${issue.title}`.slice(0, MAX_TITLE),
            text: [about, plain(issue.body ?? ''), ...said].filter((part) => part.length > 0).join('\n\n'),
        }
    },
}

function isDocument(path: string): boolean {
    const folders = path.toLowerCase().split('/')
    const name = folders.pop() ?? ''
    if (folders.some((folder) => SKIPPED_FOLDERS.has(folder) || (folder.startsWith('.') && folder !== '.github'))) {
        return false
    }
    if (SKIPPED_FILES.test(name)) {
        return false
    }
    return DOCUMENT_ENDINGS.test(name) || name === 'readme'
}

function orderOf(path: string): number {
    const depth = path.split('/').length
    const isReadme = /(^|\/)readme(\.[a-z]+)?$/i.test(path)
    return depth * 2 - (isReadme ? 1 : 0) - (/^docs?\//i.test(path) ? 2 : 0)
}

function withoutPreface(text: string): { title: string | null, body: string } {
    const preface = /^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(text)
    if (isNil(preface)) {
        return { title: null, body: text }
    }
    const title = /^title:[ \t]*(["']?)(.+?)\1[ \t]*$/m.exec(preface[1])?.[2] ?? null
    return { title, body: text.slice(preface[0].length) }
}

function plain(markdown: string): string {
    return markdown
        .split(CODE)
        .map((part, index) => index % 2 === 1 ? part : prose(part))
        .join('')
        .replace(/[ \t]+$/gm, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
}

function prose(text: string): string {
    return text
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/^(?:import|export)\s.+(?:from\s+['"].+['"]|;)\s*$/gm, '')
        .replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, '')
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\*\*(?=\S)([^*\n]+?)\*\*/g, '$1')
        .replace(/<h([1-6])\b[^>]*>\s*/gi, (_, level: string) => `\n\n${'#'.repeat(Number(level))} `)
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(?:p|div|li|tr|h[1-6]|details|summary|table)>/gi, '\n\n')
        .replace(/<\/?[a-z][\w.-]*(?:\s[^<>]*)?\/?>/gi, '')
}

function headings(text: string): string {
    return text
        .replace(/^(={1,6}) (\S.*)$/gm, (_, marks: string, title: string) => `${'#'.repeat(marks.length)} ${title}`)
        .replace(/^(\S[^\n]*)\n([=\-~^"*]{3,})[ \t]*$/gm, (whole: string, title: string, line: string) => line.length < title.length ? whole : `${line.startsWith('=') ? '#' : '##'} ${title}`)
        .replace(/\n{3,}/g, '\n\n')
        .trim()
}

function below(text: string): string {
    return text.replace(/^(#{1,5}) /gm, '#$1 ')
}

function nameOf(writer: { login: string } | null | undefined): string {
    return writer?.login ?? 'someone'
}

function dayOf(date: string): string {
    return dayjs(date).format('YYYY-MM-DD')
}

const MAX_FILE_BYTES = 1024 * 1024
const MAX_TITLE = 300
const MARKDOWN = /\.(?:md|mdx|markdown)$/i
const DOCUMENT_ENDINGS = /\.(?:md|mdx|markdown|rst|adoc|asciidoc|txt)$/
const SKIPPED_FILES = /^(?:licen[cs]e.*|copying.*|notice.*|cmakelists\.txt|robots\.txt|llms(?:-full)?\.txt|(?:.*-)?requirements(?:[-_.].*)?\.txt|constraints\.txt)$/
const SKIPPED_FOLDERS = new Set(['node_modules', 'vendor', 'third_party', 'dist', 'build', 'out', 'target', 'coverage', 'fixtures', '__fixtures__', 'testdata', '__snapshots__', 'site-packages'])
const CODE = /(```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)|`[^`\n]+`)/
