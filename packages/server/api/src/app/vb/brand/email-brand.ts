import { readFile } from 'node:fs/promises'
import path from 'node:path'
import Mustache from 'mustache'

export const vbEmailBrand = {
    vars({ publicUrl }: { publicUrl: string }): EmailBrandVars {
        const base = publicUrl.replace(TRAILING_SLASHES, '')
        return {
            platformName: VB_PRODUCT_NAME,
            fullLogoUrl: `${base}/vb/full-logo.png`,
            primaryColor: VB_PRIMARY_COLOR,
            primaryColorLight: VB_PRIMARY_COLOR_LIGHT,
            supportUrl: VB_SUPPORT_URL,
            footerContent: VB_FOOTER,
        }
    },
    async render({ template, publicUrl, values }: RenderParams): Promise<string> {
        const [body, footer] = await Promise.all([
            readFile(path.join(EMAIL_DIR, `${template}.html`), 'utf8'),
            readFile(path.join(EMAIL_DIR, 'footer.html'), 'utf8'),
        ])
        return Mustache.render(body, { ...values, ...vbEmailBrand.vars({ publicUrl }) }, { footer })
    },
}

const EMAIL_DIR = path.resolve(__dirname, '../../../assets/emails')
const TRAILING_SLASHES = /\/+$/
const VB_PRODUCT_NAME = 'VirtuosoBuild Automations'
const VB_PRIMARY_COLOR = '#111315'
const VB_PRIMARY_COLOR_LIGHT = '#f4f5f5'
const VB_SUPPORT_URL = 'https://virtuosobuild.com/contact'
const VB_FOOTER = 'VirtuosoBuild · virtuosobuild.com'

export type EmailBrandVars = {
    platformName: string
    fullLogoUrl: string
    primaryColor: string
    primaryColorLight: string
    supportUrl: string
    footerContent: string
}

type RenderParams = {
    template: string
    publicUrl: string
    values: Record<string, string>
}
