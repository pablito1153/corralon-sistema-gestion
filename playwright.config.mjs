import {defineConfig} from '@playwright/test';
// Pruebas de navegador contra el backend SIMULADO local (scripts/mock-supabase.mjs) con datos sintéticos. Nunca producción.
export default defineConfig({
  testDir: 'e2e', timeout: 90000, workers: 1, reporter: 'list',
  use: {baseURL: 'http://localhost:3177', viewport: {width: 1366, height: 900}, screenshot: 'only-on-failure'},
  webServer: {command: 'node scripts/dev-isolated.mjs', url: 'http://localhost:3177', timeout: 180000, reuseExistingServer: false, env: {MOCK_SEED_P0: '1', MOCK_SEED_P2: '1', ISOLATED_APP_PORT: '3177', MOCK_SUPABASE_PORT: '54377'}}
});
