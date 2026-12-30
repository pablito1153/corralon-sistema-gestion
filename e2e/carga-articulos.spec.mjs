import {test, expect} from '@playwright/test';
// Carga rápida de artículos (29/12/2026) en Chromium real contra el backend SIMULADO. Nunca producción.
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
const foto = async (page, nombre) => { await page.waitForTimeout(500); await page.screenshot({path: `test-results/carga-articulos/${nombre}.png`}); };
const sinDesborde = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
test.beforeEach(async ({request}) => { await request.post(MOCK + '/__mock/reset'); });

test('con el teclado: tres artículos seguidos sin tocar el mouse', async ({page}) => {
  await entrar(page); await ir(page, 'inventario'); await page.locator('#inv-nuevo').click();
  await page.locator('#ar-cat-sel').selectOption({index: 1});
  await page.locator('#ar-nom').click();
  await page.locator('#ar-prov').selectOption({index: 1}); await page.locator('#ar-costo-iva').selectOption('21'); await page.locator('#ar-nom').click();
  await foto(page, '1-vacia');
  for (const [nombre, costo] of [['QA Caño 1/2', '1200'], ['QA Codo 1/2', '350'], ['QA Tee 1/2', '420']]) {
    await expect(page.locator('#ar-nom')).toBeFocused();
    await expect(page.locator('#ar-ok')).toBeEnabled();
    await expect(page.locator('#ar-nom')).toHaveValue('');
    await page.keyboard.type(nombre); await page.keyboard.press('Tab'); await page.keyboard.type(costo); await page.keyboard.press('Enter');
    await expect(page.locator('#carga-recientes')).toContainText(nombre);
  }
  await expect(page.locator('#carga-recientes tbody tr')).toHaveCount(3);
  await expect(page.locator('#ar-costo-iva')).toHaveValue('21'); await expect(page.locator('#ar-prov')).not.toHaveValue('');
  await page.keyboard.type('qa cano'); await foto(page, '2-tres-cargados');
  /* Nombre repetido: el mismo Enter que guarda no tiene que aceptar la confirmación. */
  await page.locator('#ar-nom').fill('QA CAÑO 1/2'); await page.keyboard.press('Enter');
  await expect(page.locator('#confirm-overlay')).toHaveClass(/open/); await foto(page, '3-repetido'); await page.locator('#confirm-cancel').click();
  await expect(page.locator('#carga-recientes tbody tr')).toHaveCount(3);
  await page.locator('#ar-mas summary').click(); await foto(page, '4-mas-datos'); expect(await sinDesborde(page)).toBe(true);
  await page.locator('[data-carga-editar]').first().click(); await expect(page.locator('#modal-body #ar-nom')).toHaveValue('QA Tee 1/2');
  await page.locator('#modal-close').click(); await expect(page.locator('#ar-nom')).toHaveValue('QA CAÑO 1/2');
});

test('en el celular entra todo sin desbordar', async ({page}) => {
  await entrar(page); await ir(page, 'inventario'); await page.setViewportSize({width: 390, height: 844}); await page.locator('#inv-nuevo').click(); await foto(page, '5-celular');
  expect(await sinDesborde(page)).toBe(true);
});

test('en la compra: el artículo nuevo entra como renglón', async ({page, request}) => {
  await entrar(page); await ir(page, 'compras'); await page.locator('#oc-nueva').click();
  await page.locator('#oc-proveedor').selectOption({index: 1});
  await page.locator('#ocn-nom').fill('QA Pintura látex 20 L'); await page.locator('#ocn-cat').selectOption({index: 1});
  await page.locator('#ocn-cant').fill('6'); await page.locator('#ocn-precio').fill('15000'); await foto(page, '6-compra');
  await page.keyboard.press('Enter');
  await expect(page.locator('.oc-item')).toContainText('QA Pintura látex 20 L'); await expect(page.locator('#ocn-nom')).toBeFocused(); await expect(page.locator('#ocn-nom')).toHaveValue(''); await foto(page, '7-compra-agregado');
  await page.setViewportSize({width: 390, height: 844}); await page.locator('#ocn-nom').scrollIntoViewIfNeeded(); await foto(page, '8-compra-celular'); expect(await sinDesborde(page)).toBe(true);
  await page.setViewportSize({width: 1366, height: 900});
  await page.locator('#oc-confirmar').click();
  await expect.poll(async () => JSON.stringify(await estado(request))).toContain('QA Pintura látex 20 L');
});

test('varios proveedores: se suman, se quitan y quedan puestos para el siguiente', async ({page, request}) => {
  await entrar(page);
  for (const nombre of ['QA Segundo', 'QA Tercero']) {
    await ir(page, 'proveedores'); await page.locator('#prov-nuevo').click(); await page.locator('#modal-body input').first().fill(nombre);
    await page.locator('#modal-foot .btn-primary').click(); await expect(page.locator('#modal-overlay')).not.toHaveClass(/open/);
  }
  await ir(page, 'inventario'); await page.locator('#inv-nuevo').click();
  await page.locator('#ar-cat-sel').selectOption({index: 1}); await page.locator('#ar-prov').selectOption({label: 'Proveedor simulado'});
  await page.locator('#ar-otros-mas').selectOption({label: 'QA Segundo'}); await page.locator('#ar-otros-mas').selectOption({label: 'QA Tercero'});
  await page.locator('#ar-nom').fill('QA Arena'); await page.keyboard.press('Enter');
  await expect(page.locator('#carga-recientes')).toContainText('QA Arena'); await expect(page.locator('#ar-carga [data-otro-prov]')).toHaveCount(2); await foto(page, '9-proveedores');
  await page.locator('[data-otro-prov]').first().click(); await page.locator('#ar-nom').fill('QA Piedra'); await page.keyboard.press('Enter');
  await expect(page.locator('#carga-recientes')).toContainText('QA Piedra'); await expect(page.locator('#ar-carga [data-otro-prov]')).toHaveCount(1);
  await page.locator('#carga-volver').click(); await page.locator('.inv-ver').first().click(); await foto(page, '10-ficha');
  await ir(page, 'compras'); await page.locator('#oc-nueva').click(); await page.locator('#oc-proveedor').selectOption({label: 'QA Segundo'});
  await page.locator('#ocn-otros-mas').selectOption({label: 'QA Tercero'}); await page.locator('#ocn-iva-compra').selectOption('21');
  await expect(page.locator('#oc-iva')).toHaveValue('21'); await expect(page.locator('#oc-nuevo [data-otro-prov]')).toHaveCount(1); await foto(page, '11-compra-proveedores');
});
