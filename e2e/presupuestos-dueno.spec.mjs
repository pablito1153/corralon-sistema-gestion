import {test, expect} from '@playwright/test';
// 23/12/2026 · Módulo Presupuestos del Dueño, en Chromium real contra el backend SIMULADO. Nunca producción.
const MOCK = 'http://127.0.0.1:54377';
const CLAVE = 'qa-local-only';
async function entrar(page, usuario) {
  await page.goto('/');
  await page.getByLabel(/usuario o correo/i).fill(usuario);
  await page.locator('input[type=password]').fill(CLAVE);
  await page.getByRole('button', {name: /ingresar|entrar|iniciar/i}).click();
  await page.waitForSelector('#content', {timeout: 60000});
}
const foto = async (page, nombre) => { await page.waitForTimeout(800); return page.screenshot({path: `test-results/presupuestos-dueno/${nombre}.png`}); };
test.beforeEach(async ({request}) => { await request.post(MOCK + '/__mock/reset'); });

test('el vendedor pide la mejora desde su botón y el Dueño la resuelve en el módulo, sin modal', async ({page}) => {
  // El backend simulado no le entrega precios al vendedor: el presupuesto lo carga el Dueño y el vendedor pide la mejora.
  await entrar(page, 'dueno@aislado.invalid');
  await page.locator('[data-nav="pos"]').click();
  await page.locator('#pos-cliente').evaluate(el => { el.value = 'cli'; el.dispatchEvent(new Event('change', {bubbles: true})); });
  await page.locator('.product-pick[data-codigo="SS"]').click();
  await page.locator('#pos-presupuesto').click();
  await page.locator('#content').getByRole('button', {name: /Volver/}).click();
  await expect(page.locator('#pos-mejorar')).toHaveCount(0);
  await page.context().clearCookies();
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await entrar(page, 'vendedor@aislado.invalid');
  await expect(page.locator('[data-nav="presupuestos"]')).toBeHidden();
  await page.locator('[data-nav="pos"]').click();
  await page.getByRole('button', {name: /Presupuestos vigentes/}).click();
  await page.locator('[data-pedir-mejora]').first().click();
  await page.locator('#mj-obs').fill('En otro corralón lo consigue más barato');
  await page.locator('#mj-pedir').click();
  await expect(page.locator('#modal-body')).toContainText('Esperando al Dueño');
  await foto(page, 'vendedor');

  await page.context().clearCookies();
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await entrar(page, 'dueno@aislado.invalid');
  await expect(page.locator('[data-nav-n="presupuestos"]')).toHaveText('1');
  await page.locator('[data-nav="presupuestos"]').click();
  await expect(page.locator('#pres-tabs .active')).toContainText('A mejorar (1)');
  await foto(page, 'a-mejorar');
  await page.locator('[data-mejorar]').click();
  await expect(page.locator('#mj-form')).toBeVisible();
  await expect(page.locator('.modal-overlay.open')).toHaveCount(0);
  await page.locator('#mj-pct').fill('3');
  await page.locator('#mj-resp').fill('Le hacemos 3%');
  await foto(page, 'mejorar');
  await page.setViewportSize({width: 390, height: 844});
  await foto(page, 'mejorar-celular');
  await page.setViewportSize({width: 1366, height: 900});
  await page.locator('#mj-guardar').click();
  await expect(page.locator('#pres-tabs')).toBeVisible();
  await page.locator('[data-prestab="todos"]').click();
  await expect(page.locator('#parcial-pres-lista')).toContainText('Mejorado');
  await foto(page, 'todos');
  // «Ver» abre el documento y «Volver» regresa al módulo.
  await page.locator('[data-pres-ver]').first().click();
  await expect(page.locator('.print-doc').first()).toBeVisible();
  await page.locator('#content').getByRole('button', {name: /Volver/}).click();
  await expect(page.locator('#pres-tabs')).toBeVisible();
});
