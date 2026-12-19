import { defineConfig, devices } from '@playwright/test'

const CHROMIUM_PATH = process.env.VB_E2E_CHROMIUM

export default defineConfig({
    testDir: '.',
    testMatch: '*.spec.ts',
    timeout: 180_000,
    retries: 0,
    workers: 1,
    reporter: [['list']],
    use: {
        ...devices['Desktop Chrome'],
        baseURL: process.env.VB_E2E_APP_URL ?? 'http://localhost:4200',
        headless: true,
        trace: 'off',
        ...(CHROMIUM_PATH ? { launchOptions: { executablePath: CHROMIUM_PATH } } : {}),
    },
})
