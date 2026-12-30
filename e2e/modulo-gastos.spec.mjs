import {test, expect} from '@playwright/test';
// Módulo Gastos (29/12/2026) en Chromium real contra el backend SIMULADO. Nunca producción.
const MOCK = 'http://127.0.0.1:54377';
const estado = async request => (await (await request.get(MOCK + '/__mock/state')).json());
async function entrar(page) {
  await page.goto('/');
  await page.getByLabel(/usuario o correo/i).fill('dueno@aislado.invalid');
  await page.locator('input[type=password]').fill('qa-local-only');
  await page.getByRole('button', {name: /ingresar|entrar|iniciar/i}).click();
  await page.waitForSelector('#content', {timeout: 60000});
}
const ir = (page, id) => page.locator(`[data-nav="${id}"]`).first().click();
const foto = async (page, nombre) => { await page.waitForTimeout(400); await page.screenshot({path: `test-results/modulo-gastos/${nombre}.png`}); };
const sinDesborde = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
test.beforeEach(async ({request}) => { await request.post(MOCK + '/__mock/reset'); });

test('el Dueño carga un gasto de sus cuentas y lo ve en Gastos, Reparto y Reportes', async ({page}) => {
  const errores = []; page.on('pageerror', e => errores.push(String(e)));
  await entrar(page); await ir(page, 'gastos'); await expect(page.locator('#gs-tabla')).toBeVisible(); await foto(page, '1-vacio');
  await page.locator('#gs-nuevo').click(); await page.locator('#gf-monto').fill('45000'); await page.locator('#gf-rubro').selectOption('Alquiler');
  await page.locator('#gf-det').fill('Alquiler del depósito'); await page.locator('#gf-origen').selectOption('dueno'); await page.locator('#gf-comp').fill('B 0001-22'); await foto(page, '2-formulario');
  await page.locator('#gf-ok').click(); await expect(page.locator('#gs-tabla')).toContainText('Alquiler del depósito'); await expect(page.locator('#gs-total')).toContainText('73.000');
  await page.locator('#gs-nuevo').click(); await page.locator('#gf-rubro').selectOption('Comida y viáticos'); await expect(page.locator('#gf-emp-campo')).toBeVisible();
  await page.locator('#gf-monto').fill('8000'); await page.locator('#gf-det').fill('Viaje a buscar mercadería'); await page.locator('#gf-emp').selectOption('-'); await page.locator('#gf-origen').selectOption('dueno'); await page.locator('#gf-ok').click();
  await expect(page.locator('#gs-viaticos')).toContainText('8.000'); await foto(page, '3-lista');
  await page.locator('#gs-buscar').fill('depósito'); await expect(page.locator('#gs-total')).toContainText('45.000'); await page.locator('#gs-buscar').fill('');
  await page.setViewportSize({width: 390, height: 844}); await foto(page, '4-celular'); expect(await sinDesborde(page)).toBe(true);
  await page.locator('#gs-nuevo').click(); await foto(page, '5-formulario-celular'); expect(await sinDesborde(page)).toBe(true); await page.locator('#modal-foot .btn').first().click();
  await page.setViewportSize({width: 1366, height: 900});
  await ir(page, 'reparto'); await expect(page.locator('#rg-total')).toBeVisible(); if (await page.locator('#rg-sig').isEnabled()) await page.locator('#rg-sig').click(); await expect(page.locator('#rg-cuenta')).toContainText('Gastos de las cuentas del Dueño'); await foto(page, '6-reparto');
  await ir(page, 'reportes'); await page.locator('[data-rtab2="mensual"]').click(); await expect(page.locator('#content')).toContainText('Gastos de las cuentas del Dueño'); await foto(page, '7-reporte');
  expect(errores).toEqual([]);
});

test('pagar a un proveedor en efectivo pregunta de dónde sale la plata', async ({page, request}) => {
  await entrar(page); await ir(page, 'proveedores'); await page.locator('.prov-ver').first().click(); await page.locator('#pv-pagar').click();
  await page.locator('#pp-monto').fill('1000'); await page.locator('#pp-medio').selectOption('Efectivo'); await foto(page, '8-pago-proveedor');
  await expect(page.locator('#pp-origen')).toBeVisible(); await page.setViewportSize({width: 390, height: 844}); expect(await sinDesborde(page)).toBe(true); await foto(page, '9-pago-celular');
  await page.locator('#pp-origen').selectOption('dueno'); await page.locator('#pp-ok').click();
  await expect.poll(async () => JSON.stringify(await estado(request))).toContain('origenPago');
});

test('los rubros se agregan y renombran sin salir de Gastos', async ({page, request}) => {
  await entrar(page); await ir(page, 'gastos'); await page.locator('#gs-rubros-ver').click();
  await page.locator('#cfg-gasto-nuevo').fill('Publicidad'); await page.locator('#cfg-gasto-add').click();
  await expect(page.locator('[data-rubro="Publicidad"]')).toBeVisible();
  await page.locator('[data-rubro="Publicidad"] [data-rubro-renombrar]').click(); await expect(page.locator('#gr-nombre')).toBeFocused(); await foto(page, '10-rubros');
  await page.locator('#gr-nombre').fill('Publicidad y carteles'); await page.locator('#gr-guardar').click();
  await expect(page.locator('[data-rubro="Publicidad y carteles"]')).toBeVisible();
  await expect.poll(async () => JSON.stringify(await estado(request))).toContain('Publicidad y carteles');
  await page.setViewportSize({width: 390, height: 844}); await page.locator('#gs-rubros-editar').scrollIntoViewIfNeeded(); expect(await sinDesborde(page)).toBe(true);
  await page.locator('[data-rubro="Alquiler"] [data-rubro-renombrar]').click(); await foto(page, '11-rubros-celular'); expect(await sinDesborde(page)).toBe(true);
});
