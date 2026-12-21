const fs = require('fs')
const path = require('path')
const { chromium } = require('playwright')

const ROOT = __dirname
const REGISTRY = path.join(ROOT, 'tools.json')
const OUT = path.join(ROOT, '..', 'site', 'assets', 'img', 'tools')
const WIDTH = 1600
const HEIGHT = 1000
const ACCEPT = /^(accept|accept all|accept all cookies|accept cookies|allow all|allow all cookies|agree|i agree|got it|ok|okay)$/i

async function main() {
    const registry = JSON.parse(fs.readFileSync(REGISTRY, 'utf8'))
    const wanted = process.argv.slice(2)
    const slugs = wanted.length > 0 ? wanted : Object.keys(registry)
    const unknown = slugs.filter((slug) => !registry[slug])
    if (unknown.length > 0) {
        throw new Error(`Add these to tools.json first: ${unknown.join(', ')}`)
    }
    fs.mkdirSync(OUT, { recursive: true })
    const today = new Date().toISOString().slice(0, 10)
    const browser = await chromium.launch()
    const results = []
    for (const slug of slugs) {
        const result = await shoot({ browser, slug, url: registry[slug].url })
        results.push(result)
        if (result.ok) {
            registry[slug].captured = today
            registry[slug].headline = result.headline
        }
        console.log(`${result.ok ? 'ok    ' : 'FAILED'} ${slug} ${result.note}`)
    }
    await browser.close()
    fs.writeFileSync(REGISTRY, JSON.stringify(sortKeys(registry), null, 2) + '\n')
    if (results.some((r) => !r.ok)) {
        process.exitCode = 1
    }
}

async function shoot({ browser, slug, url }) {
    const context = await browser.newContext({
        viewport: { width: WIDTH, height: HEIGHT },
        deviceScaleFactor: 1,
        locale: 'en-US',
        timezoneId: 'America/New_York',
        reducedMotion: 'reduce',
    })
    const page = await context.newPage()
    try {
        const response = await page.goto(url, { waitUntil: 'load', timeout: 60000 })
        const status = response ? response.status() : 0
        await page.waitForTimeout(3000)
        const title = await page.title()
        if (status >= 400 || /just a moment|attention required|security verification/i.test(title + (await bodyStart(page)))) {
            return { ok: false, note: `blocked or error page (HTTP ${status}, "${title}")` }
        }
        await dismissBanners(page)
        const headline = await page.evaluate(() => {
            const h1 = [...document.querySelectorAll('h1')].find((el) => el.offsetParent !== null && el.innerText.trim())
            const text = h1 ? h1.innerText.replace(/\s+/g, ' ').trim() : ''
            const half = text.slice(0, (text.length - 1) / 2)
            return text === `${half} ${half}` ? half : text
        })
        await page.evaluate(() => window.scrollTo(0, 0))
        await page.waitForTimeout(1200)
        const png = await page.screenshot({ type: 'png' })
        const webp = await toWebp({ browser, png })
        fs.writeFileSync(path.join(OUT, `${slug}.webp`), webp)
        return { ok: true, headline, note: `${Math.round(webp.length / 1024)} KB, "${headline}"` }
    }
    catch (error) {
        return { ok: false, note: error.message.split('\n')[0] }
    }
    finally {
        await context.close()
    }
}

async function bodyStart(page) {
    return page.evaluate(() => (document.body ? document.body.innerText.slice(0, 400) : ''))
}

async function dismissBanners(page) {
    const buttons = page.locator('button, a[role="button"], [role="button"]')
    const count = Math.min(await buttons.count(), 200)
    for (let i = 0; i < count; i++) {
        const button = buttons.nth(i)
        const text = ((await button.innerText({ timeout: 500 }).catch(() => '')) || '').trim()
        if (ACCEPT.test(text) && await button.isVisible().catch(() => false)) {
            await button.click({ timeout: 2000 }).catch(() => undefined)
            await page.waitForTimeout(600)
            break
        }
    }
    await page.evaluate(() => {
        const viewportArea = window.innerWidth * window.innerHeight
        for (const el of document.querySelectorAll('body *')) {
            const style = getComputedStyle(el)
            if (style.position !== 'fixed' && style.position !== 'sticky') {
                continue
            }
            const box = el.getBoundingClientRect()
            const text = (el.innerText || '').toLowerCase()
            const isBanner = /cookie|consent|privacy preferences/.test(text) && box.width * box.height < viewportArea * 0.6
            const isChat = /intercom|drift|hubspot-messages|chat-widget|launcher/.test((el.id + ' ' + el.className).toString().toLowerCase())
            if (isBanner || isChat) {
                el.style.setProperty('display', 'none', 'important')
            }
        }
    })
}

async function toWebp({ browser, png }) {
    const page = await browser.newPage()
    const dataUrl = await page.evaluate(async (src) => {
        const img = new Image()
        img.src = src
        await img.decode()
        const canvas = document.createElement('canvas')
        canvas.width = img.naturalWidth
        canvas.height = img.naturalHeight
        canvas.getContext('2d').drawImage(img, 0, 0)
        return canvas.toDataURL('image/webp', 0.82)
    }, `data:image/png;base64,${png.toString('base64')}`)
    await page.close()
    return Buffer.from(dataUrl.split(',')[1], 'base64')
}

function sortKeys(obj) {
    return Object.fromEntries(Object.keys(obj).sort().map((key) => [key, obj[key]]))
}

main().catch((error) => {
    console.error(error.message)
    process.exit(1)
})
