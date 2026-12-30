import {test, expect} from '@playwright/test';
// Cambios del 17/12/2026 en Chromium real contra el backend SIMULADO (scripts/mock-supabase.mjs). Nunca producción.
const MOCK = 'http://127.0.0.1:54377';
const mockState = async request => (await (await request.get(MOCK + '/__mock/state')).json());
const CLAVE = 'qa-local-only';
async function entrar(page, usuario) {
  await page.setViewportSize({width: 1366, height: 900});
  await page.goto('/');
  await page.getByLabel(/usuario o correo/i).fill(usuario);
  await page.locator('input[type=password]').fill(CLAVE);
  await page.getByRole('button', {name: /ingresar|entrar|iniciar/i}).click();
  await page.waitForSelector('#content', {timeout: 60000});
}
const ir = (page, id) => page.locator(`[data-nav="${id}"]`).first().click();
const foto = async (page, nombre) => { await page.waitForTimeout(800); return page.screenshot({path: `test-results/cambios-2026-12-17/${nombre}.png`, fullPage: false}); };
test.beforeEach(async ({request}) => { await request.post(MOCK + '/__mock/reset'); });

test('el Dueño crea un usuario sin correo y esa persona ingresa con su nombre de usuario', async ({page, request}) => {
  await entrar(page, 'dueno@aislado.invalid');
  await ir(page, 'usuarios');
  await page.locator('#usr-nuevo').click();
  await page.locator('#uf-nombre').fill('QA testing Mostrador');
  await page.locator('#uf-email').fill('qa.mostrador');
  await page.locator('#uf-password').fill(CLAVE);
  await foto(page, 'usuario-nuevo-formulario');
  await page.locator('#uf-save').click();
  await expect.poll(async () => (await mockState(request)).log.find(l => l.rpc === 'usuario.alta')?.email)
    .toBe('qa.mostrador@usuarios.corralondonpeuser.com.ar');
  await page.waitForSelector('#content');
  await ir(page, 'usuarios');
  await expect(page.locator('#content tbody tr', {hasText: 'QA testing Mostrador'})).toContainText('qa.mostrador');
  await expect(page.locator('#content tbody tr', {hasText: 'QA testing Mostrador'})).not.toContainText('@usuarios.');
  await foto(page, 'usuarios-lista');

  await page.context().clearCookies();
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await entrar(page, 'QA.Mostrador');
  await expect(page.locator('#content')).toBeVisible();
});

test('ingreso: un usuario inexistente muestra «Usuario o contraseña incorrectos»', async ({page}) => {
  await page.goto('/');
  await page.getByLabel(/usuario o correo/i).fill('nadie.qa');
  await page.locator('input[type=password]').fill(CLAVE);
  await page.getByRole('button', {name: /ingresar|entrar|iniciar/i}).click();
  await expect(page.getByText('Usuario o contraseña incorrectos.')).toBeVisible();
  await foto(page, 'login-usuario');
});

test('Adm. general ve Categorías, Ofertas y Combos en Artículos e inventario; Administración no', async ({page}) => {
  await entrar(page, 'admin@aislado.invalid');
  await ir(page, 'inventario');
  for (const tab of ['categorias', 'ofertas', 'combos']) await expect(page.locator(`[data-ivista="${tab}"]`)).toBeVisible();
  await page.locator('[data-ivista="categorias"]').click(); await foto(page, 'inventario-categorias');
  await page.locator('[data-ivista="ofertas"]').click(); await expect(page.locator('#cfg-nueva-oferta')).toBeVisible(); await foto(page, 'inventario-ofertas');
  await page.locator('[data-ivista="combos"]').click(); await expect(page.locator('#inv-nuevo-combo')).toBeVisible(); await foto(page, 'inventario-combos');
  await ir(page, 'configuracion');
  await expect(page.locator('#content')).not.toContainText('Ofertas puntuales');
  await expect(page.locator('#content')).not.toContainText('Combos y kits');

  await page.context().clearCookies();
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await entrar(page, 'cajera@aislado.invalid');
  await ir(page, 'inventario');
  await expect(page.locator('.inv-tabs')).toBeVisible();
  for (const tab of ['categorias', 'ofertas', 'combos']) await expect(page.locator(`[data-ivista="${tab}"]`)).toHaveCount(0);
});

test('combo: al escribir se ven las coincidencias sin abrir el selector; clic y Enter agregan', async ({page}) => {
  await entrar(page, 'dueno@aislado.invalid');
  await ir(page, 'inventario'); await page.locator('[data-ivista="combos"]').click();
  await page.locator('#inv-nuevo-combo').click();
  await page.locator('#combo-buscar').pressSequentially('costo');
  const lista = page.locator('#combo-producto');
  await expect(lista).toHaveAttribute('size', /^[2-9]$/);
  await expect(lista.locator('option', {hasText: 'coincide'})).toHaveCount(1);
  await foto(page, 'combo-busqueda');
  await lista.locator('option:not([disabled])').first().click();
  await expect(page.locator('#combo-items-list .cart-row')).toHaveCount(1);
  await expect(page.locator('#combo-buscar')).toBeFocused();
  await page.locator('#combo-buscar').pressSequentially('art');
  await page.locator('#combo-buscar').press('ArrowDown'); await page.keyboard.press('ArrowDown');
  await expect(page.locator('#combo-items-list .cart-row')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page.locator('#combo-items-list .cart-row').first()).toBeVisible();
});

test('ticket: sin nada fiscal y con el logo chico (ticket de prueba, no guarda nada)', async ({page}) => {
  await entrar(page, 'dueno@aislado.invalid');
  await ir(page, 'pos');
  await page.getByRole('button', {name: /ticket de prueba/i}).click();
  const ticket = page.locator('.print-doc.ticket').first();
  await expect(ticket).toBeVisible();
  await expect(ticket).not.toContainText(/IVA|fiscal|Subtotal/i);
  const ancho = await ticket.locator('.logo-mark').evaluate(e => e.getBoundingClientRect().width);
  expect(ancho).toBeLessThan(120);
  await foto(page, 'ticket-prueba');
});

test('cuenta corriente: número de cliente y período del historial', async ({page}) => {
  await entrar(page, 'dueno@aislado.invalid');
  await ir(page, 'cuentascorrientes');
  await page.locator('.cc-ver').first().click();
  await expect(page.locator('#cc-periodo')).toBeVisible();
  await expect(page.locator('#modal-box')).toContainText(/N° \d+/);
  await page.locator('#cc-periodo').selectOption('2m');
  await expect(page.locator('#cc-periodo-texto')).toContainText('Desde el');
  await foto(page, 'cc-periodo');
  await page.locator('#modal-close').click();
  await page.locator('#confirm-ok').click();
  await ir(page, 'clientes');
  await expect(page.locator('#content thead')).toContainText('N°');
  await foto(page, 'clientes-numero');
});

test('punto de venta: forma de pago para presupuestar', async ({page}) => {
  await entrar(page, 'dueno@aislado.invalid');
  await ir(page, 'pos');
  await page.locator('.product-pick').first().click();
  await page.locator('#pos-fp-medio').selectOption('Tarjeta');
  await expect(page.locator('#pos-fp')).toBeVisible();
  await page.locator('#pos-fp').scrollIntoViewIfNeeded();
  await foto(page, 'pos-forma-pago');
});

test('caja y tablas sin desplazamiento horizontal', async ({page}) => {
  await entrar(page, 'dueno@aislado.invalid');
  await ir(page, 'caja');
  await expect(page.locator('.caja-pedidos-tabla thead')).not.toContainText('Sucursal');
  await expect(page.locator('.caja-pedidos-tabla thead')).not.toContainText('Productos');
  await foto(page, 'caja-escritorio');
  await page.setViewportSize({width: 390, height: 844});
  await foto(page, 'caja-celular');
  for (const id of ['cajadiaria', 'transporte']) {
    await page.evaluate(id => document.querySelector(`[data-nav="${id}"]`).click(), id);
    await foto(page, id + '-celular');
    const ancho = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(ancho).toBeLessThanOrEqual(1);
  }
});

test('calculadora: el dueño agrega un cálculo propio y se usa en el punto de venta', async ({page}) => {
  await entrar(page, 'dueno@aislado.invalid');
  await ir(page, 'configuracion');
  await page.locator('#cfg-calc-nuevo').click();
  await page.locator('#cp-nombre').fill('Revoque grueso QA');
  await page.locator('#cp-base').selectOption('m2cm');
  await page.locator('#cp-espesor').fill('2');
  const f = page.locator('#cp-materiales .calc-propio-mat').first();
  await f.locator('.cpm-nombre').fill('Cemento');
  await f.locator('.cpm-cantidad').fill('4');
  await f.locator('.cpm-unidad').fill('bolsas de 50 kg');
  await page.locator('#cp-agregar').click();
  const g = page.locator('#cp-materiales .calc-propio-mat').nth(1);
  await g.locator('.cpm-nombre').fill('Arena');
  await g.locator('.cpm-cantidad').fill('1.1');
  await g.locator('.cpm-unidad').fill('m³');
  await g.locator('.cpm-redondear').selectOption('0');
  await expect(page.locator('#cp-ejemplo')).toContainText('Ejemplo');
  await foto(page, 'calculo-propio-form');
  await page.locator('#cp-guardar').click();
  await expect(page.locator('#content')).toContainText('Revoque grueso QA');
  await foto(page, 'calculo-propio-lista');
  const estado = await mockState(page.request);
  expect(JSON.stringify(estado)).toContain('Revoque grueso QA');
  await ir(page, 'pos');
  await page.getByRole('button', {name: /Calculadora de materiales/}).click();
  await page.locator('#calc-modo').selectOption({label: 'Revoque grueso QA'});
  await page.locator('#calc-area').fill('50');
  await expect(page.locator('#calc-resultado')).toContainText('Arena');
  await foto(page, 'calculo-propio-pos');
  await page.locator('#modal-close').click();
  await page.locator('#confirm-ok').click();
  await page.setViewportSize({width: 390, height: 844});
  await page.evaluate(() => document.querySelector('[data-nav="configuracion"]').click());
  await page.locator('#cfg-calc-nuevo').click();
  await foto(page, 'calculo-propio-form-celular');
});

test('transferencias: alias en Configuración, quién transfirió y alias al cobrar', async ({page}) => {
  await entrar(page, 'dueno@aislado.invalid');
  await ir(page, 'configuracion');
  for (const alias of ['peuser.mp', 'peuser.nacion']) {
    await page.locator('#cfg-alias-nuevo').click();
    await page.locator('#al-alias').fill(alias);
    await page.locator('#al-guardar').click();
    await expect(page.locator('#content')).toContainText(alias);
  }
  await foto(page, 'alias-config');
  await ir(page, 'caja');
  await page.locator('.caja-ver').first().click();
  await page.locator('.ep-medio').first().selectOption('Transferencia');
  if (await page.locator('.ep-mismo').count()) { await foto(page, 'alias-cobro-mismo-cliente'); await page.locator('.ep-mismo').uncheck(); }
  await page.locator('.ep-ordenante').fill('Juan Pérez QA');
  await page.locator('.ep-alias').selectOption({label: 'peuser.nacion'});
  await foto(page, 'alias-cobro');
  await page.locator('#cobro-confirmar').click();
  await ir(page, 'reportes');
  await foto(page, 'alias-reportes');
});
