import {test, expect} from '@playwright/test';
// Recorrido de la aplicación completa en Chromium real contra el backend SIMULADO (datos sintéticos; nunca producción): barrido de todas las
// secciones sin errores de página y verificación de las funciones corregidas que se ven en pantalla. Deja capturas en test-results/recorrido/.
const MOCK = 'http://127.0.0.1:54377';
const mockState = async request => (await (await request.get(MOCK + '/__mock/state')).json());
const errores = [];
async function entrar(page, email = 'dueno@aislado.invalid') {
  page.on('pageerror', e => errores.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/favicon|DevTools|Failed to load resource/.test(m.text())) errores.push('console: ' + m.text()); });
  await page.setViewportSize({width: 1366, height: 900});
  await page.goto('/');
  await page.getByLabel(/correo|email/i).fill(email);
  await page.locator('input[type=password]').fill('qa-local-only');
  await page.getByRole('button', {name: /ingresar|entrar|iniciar/i}).click();
  await page.waitForSelector('#content', {timeout: 60000});
}
const ir = (page, id) => page.locator(`[data-nav="${id}"]`).first().click();
const foto = (page, nombre) => page.screenshot({path: `test-results/recorrido/${nombre}.png`});
test.beforeEach(async ({request}) => { errores.length = 0; await request.post(MOCK + '/__mock/reset'); });

test('Barrido: todas las secciones del Dueño abren con contenido y sin errores de página', async ({page}) => {
  await entrar(page);
  await page.waitForSelector('[data-nav]');
  const ids = await page.locator('[data-nav]').evaluateAll(els => els.filter(e => e.offsetParent !== null).map(e => e.dataset.nav));
  expect(ids.length).toBeGreaterThan(15);
  for (const id of ids) {
    await ir(page, id);
    await expect(page.locator('#content')).not.toBeEmpty();
    expect((await page.locator('#content').innerText()).trim().length, 'sección ' + id).toBeGreaterThan(20);
    await foto(page, 'seccion-' + id);
  }
  expect(errores, errores.join('\n')).toEqual([]);
});

test('Barrido: todos los reportes del catálogo abren sin errores y los grupos son desplegables (R36)', async ({page}) => {
  await entrar(page); await ir(page, 'reportes');
  await page.locator('[data-rtab2="catalogo"]').click();
  const grupos = page.locator('details.rep-grupo');
  expect(await grupos.count()).toBeGreaterThan(5);
  const abiertos = await grupos.evaluateAll(d => d.filter(x => x.open).length);
  expect(abiertos).toBeLessThan(await grupos.count());
  await grupos.nth(1).locator('summary').click();
  await foto(page, 'reportes-catalogo');
  await grupos.evaluateAll(d => d.forEach(x => x.open = true));
  const ids = await page.locator('.nav-rep').evaluateAll(els => els.map(e => e.dataset.rep));
  expect(ids.length).toBeGreaterThan(40);
  for (const id of ids) {
    await page.locator(`.nav-rep[data-rep="${id}"]`).click();
    await expect(page.locator('#content')).not.toContainText(/NaN|undefined|Infinity/);
    await page.locator('[data-rtab2="catalogo"]').click().catch(() => {});
    await grupos.evaluateAll(d => d.forEach(x => x.open = true));
  }
  expect(errores, errores.join('\n')).toEqual([]);
});

test('R7/R20 · artículos y clientes salen en orden alfabético', async ({page}) => {
  await entrar(page);
  await ir(page, 'inventario');
  const arts = (await page.locator('.inv-product-name').allInnerTexts()).map(s => s.trim());
  expect(arts.length).toBeGreaterThan(3);
  expect(arts).toEqual([...arts].sort((a, b) => a.localeCompare(b, 'es', {sensitivity: 'base'})));
  await foto(page, 'articulos-orden');
  await ir(page, 'clientes');
  const cli = (await page.locator('table tbody tr td:nth-child(2)').allInnerTexts()).map(s => s.trim().split('\n')[0]).filter(Boolean);
  expect(cli.length).toBeGreaterThan(3);
  expect(cli).toEqual([...cli].sort((a, b) => a.localeCompare(b, 'es', {sensitivity: 'base'})));
  await foto(page, 'clientes-orden');
});

test('R1 · en el punto de venta se busca el cliente escribiendo (con tildes), como en artículos', async ({page}) => {
  await entrar(page); await ir(page, 'pos');
  await page.locator('#pos-cliente-q').fill('alvarez');
  const opciones = page.locator('#pos-cliente-lista .cli-op');
  await expect(opciones.first()).toContainText('Álvarez Cliente');
  await opciones.first().click();
  await expect(page.locator('#pos-cliente')).toHaveValue('ca');
  await foto(page, 'pos-buscar-cliente');
});

test('R2 · sin stock no se emite un retiro inmediato (hay que elegir reparto o acopio)', async ({page, request}) => {
  const antes = (await mockState(request)).tables.ventas.length;
  await entrar(page); await ir(page, 'pos');
  await page.locator('#pos-cliente').evaluate(el => { el.value = 'cli'; el.dispatchEvent(new Event('change', {bubbles: true})); });
  await page.locator('.product-pick[data-codigo="SS"]').click();
  await expect(page.locator('#pos-aviso-stock')).toContainText('No se puede emitir el ticket como retiro inmediato');
  await page.locator('#pos-submit').click();
  await page.waitForTimeout(800);
  expect((await mockState(request)).tables.ventas.length).toBe(antes);
  await foto(page, 'pos-sin-stock');
});

test('R12 · un artículo sin costo explica por qué el precio automático es $0', async ({page}) => {
  await entrar(page); await ir(page, 'inventario');
  await page.locator('.inv-ver[data-codigo="SC"]').click();
  await page.getByRole('button', {name: /Editar artículo/}).click();
  await expect(page.locator('#modal-box')).toContainText('no tiene costo cargado');
  await foto(page, 'articulo-sin-costo');
});

test('R9 · el Dueño agrega un rubro desde Configuración y queda en el despacho por rubro', async ({page, request}) => {
  await entrar(page); await ir(page, 'configuracion');
  await page.locator('#cfg-rubro-nuevo').fill('Sanitarios QA');
  await page.locator('#cfg-rubro-add').click();
  await expect(page.locator('.cfg-desp[data-rubro="Sanitarios QA"]')).toHaveCount(1);
  const cfg = (await mockState(request)).tables.configuracion_empresa[0];
  expect(JSON.stringify(cfg)).toContain('Sanitarios QA');
  await foto(page, 'configuracion-rubros');
});

test('R34 · la ficha de cuenta corriente tiene «Imprimir»', async ({page}) => {
  await entrar(page); await ir(page, 'cuentascorrientes');
  await page.locator('.cc-ver[data-ccid="cli"]').click();
  await expect(page.locator('#cc-imprimir')).toBeVisible();
  await foto(page, 'cc-ficha');
});

test('R22/R37 · el reporte TOBA muestra la liquidación «Por definir» (sin inventar fórmula)', async ({page}) => {
  await entrar(page); await ir(page, 'reportes');
  await page.locator('[data-rtab2="toba"]').click();
  await expect(page.locator('#content')).toContainText(/Por definir/);
  await foto(page, 'toba');
});

test('Vendedor: ve solo lo suyo, sin acciones de administración de usuarios ni de precios', async ({page}) => {
  await entrar(page, 'vendedor@aislado.invalid');
  await page.waitForSelector('[data-nav]');
  const ids = await page.locator('[data-nav]').evaluateAll(els => els.filter(e => e.offsetParent !== null).map(e => e.dataset.nav));
  expect(ids.length).toBeGreaterThan(0);
  expect(ids).not.toContain('usuarios');
  expect(ids).not.toContain('configuracion');
  await ir(page, 'pos');
  await foto(page, 'vendedor-pos');
  expect(errores, errores.join('\n')).toEqual([]);
});
