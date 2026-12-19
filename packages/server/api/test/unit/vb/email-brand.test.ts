import { readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { vbEmailBrand } from '../../../src/app/vb/brand/email-brand'

const TEMPLATES = readdirSync(path.resolve(__dirname, '../../../src/assets/emails'))
    .filter((file) => file.endsWith('.html') && file !== 'footer.html')
    .map((file) => file.replace('.html', ''))

describe('VirtuosoBuild email brand', () => {
    it('uses an absolute PNG logo from the public URL', () => {
        const vars = vbEmailBrand.vars({ publicUrl: 'https://automations.virtuosobuild.com/' })
        expect(vars.fullLogoUrl).toBe('https://automations.virtuosobuild.com/vb/full-logo.png')
        expect(vars.platformName).toBe('VirtuosoBuild Automations')
    })

    it.each(TEMPLATES)('renders %s with the VirtuosoBuild brand', async (template) => {
        const html = await vbEmailBrand.render({
            template,
            publicUrl: 'https://automations.virtuosobuild.com',
            values: {},
        })
        expect(html).toContain('virtuosobuild.com&#x2F;vb&#x2F;full-logo.png')
        expect(html).toContain('#f4f5f5')
        expect(html).not.toMatch(/activepieces/i)
        expect(html).not.toContain('{{')
    })
})
