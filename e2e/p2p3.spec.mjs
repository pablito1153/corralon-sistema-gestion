import {test, expect} from '@playwright/test';
// P2/P3 en Chromium real contra el backend SIMULADO (scripts/mock-supabase.mjs, datos sintéticos). NO es Supabase real: las reglas
// de precio, tope, venta bajo costo y archivado se prueban contra PostgreSQL en supabase/tests/*.sql; acá se prueba la interfaz.
const MOCK = 'http://127.0.0.1:54377';
const mockState = async request => (await (await request.get(MOCK + '/__mock/state')).json());
async function entrar(page, email = 'dueno@aislado.invalid', {sensibles = false} = {}) {
  if (sensibles) await page.addInitScript(() => { window.__PEUSER_ENABLE_SENSITIVE_USER_OPS__ = true; });
  await page.setViewportSize({width: 1366, height: 900});
  await page.goto('/');
  await page.getByLabel(/correo|email/i).fill(email);
  await page.locator('input[type=password]').fill('qa-local-only');
  await page.getByRole('button', {name: /ingresar|entrar|iniciar/i}).click();
  await page.waitForSelector('#content', {timeout: 60000});
}
const ir = (page, id) => page.locator(`[data-nav="${id}"]`).first().click();
/** Categorías, ofertas y combos están en pestañas de Artículos e inventario (solo Dueño y Adm. general). */
const irTab = async (page, tab) => { await ir(page, 'inventario'); await page.locator(`[data-ivista="${tab}"]`).click(); };
const confirmarConMotivo = async (page, motivo = 'Motivo de prueba automatizada') => {
  await page.locator('#confirm-motivo').fill(motivo);
  await page.locator('#confirm-ok').click();
};
/** Algunas acciones piden confirmación y otras actúan directo: se acepta solo si el diálogo aparece. */
const aceptarSiPregunta = page => page.locator('#confirm-ok').click({timeout: 2500}).catch(() => {});
test.beforeEach(async ({request}) => { await request.post(MOCK + '/__mock/reset'); });

test('D5 · crear una oferta por porcentaje con vigencia (interfaz)', async ({page, request}) => {
  await entrar(page); await irTab(page, 'ofertas');
  await page.locator('#cfg-nueva-oferta').click();
  await page.locator('#of-prod').selectOption('OK');
  await page.locator('#of-valor').fill('15');
  await page.locator('#of-desde').fill('2026-12-01'); await page.locator('#of-hasta').fill('2026-12-31');
  await page.locator('#of-ok').click();
  await expect(page.getByText('Oferta creada')).toBeVisible();
  const o = (await mockState(request)).tables.ofertas;
  expect(o).toHaveLength(1); expect(o[0]).toMatchObject({producto_codigo: 'OK', tipo: 'porcentaje', activa: true}); expect(Number(o[0].valor)).toBe(15);
});

test('D6 · el margen individual cambia el precio automático y se guarda', async ({page, request}) => {
  await entrar(page); await ir(page, 'inventario');
  await page.locator('.inv-ver[data-codigo="OK"]').click();
  await page.getByRole('button', {name: /Editar artículo/}).click();
  await expect(page.locator('#ar-precio-pos')).toHaveValue(/^1\.?200$/);
  await page.locator('#ar-margen').fill('40');
  await expect(page.locator('#ar-precio-pos')).toHaveValue(/^1\.?400$/);
  await page.locator('#ar-ok').click();
  await expect.poll(async () => Number((await mockState(request)).tables.productos[0].margen_pct)).toBe(40);
});

test('D8 · combos: el archivado se ve y se puede reactivar; el vencido muestra su vigencia', async ({page, request}) => {
  await entrar(page); await irTab(page, 'combos');
  const fila = id => page.locator('tr', {has: page.locator(`.combo-arch[data-id="${id}"]`)});
  await expect(fila('ka')).toContainText('Archivado');
  await expect(fila('kv')).not.toContainText('Archivado');
  await expect(fila('kx')).toContainText('–');
  await page.locator('.combo-arch[data-id="ka"]').click(); await aceptarSiPregunta(page);
  await expect.poll(async () => (await mockState(request)).tables.combos.find(k => k.id === 'ka').archivado).toBe(false);
});

test('R19 · archivar una zona la conserva con su marca y no la borra', async ({page, request}) => {
  await entrar(page); await ir(page, 'configuracion');
  await page.locator('.cfg-zona-arch[data-id="z2"]').click(); await aceptarSiPregunta(page);
  await expect.poll(async () => (await mockState(request)).tables.zonas_entrega.find(z => z.id === 'z2')?.activa).toBe(false);
  await expect(page.getByText('Archivada').first()).toBeVisible();
  expect((await mockState(request)).tables.clientes[0].zona_id).toBe('z1');
});

test('R33 · la ficha de cuenta corriente muestra el número de orden de cada movimiento', async ({page}) => {
  await entrar(page); await ir(page, 'cuentascorrientes');
  await page.locator('.cc-ver[data-ccid="cli"]').click();
  await expect(page.locator('th', {hasText: 'N°'}).first()).toBeVisible();
  const numeros = await page.locator('.modal tbody tr td:first-child').allInnerTexts();
  expect(numeros.map(s => s.trim()).filter(Boolean)).toEqual(expect.arrayContaining(['1', '2', '3']));
});

const VEND = '44444444-4444-4444-8444-444444444444';
test('R5 · archivar y reactivar un usuario pide motivo y queda registrado', async ({page, request}) => {
  await entrar(page, undefined, {sensibles: true}); await ir(page, 'usuarios');
  await page.locator(`.usr-archivar[data-id="${VEND}"]`).click();
  await confirmarConMotivo(page);
  await expect.poll(async () => (await mockState(request)).tables && (await mockState(request)).log.some(l => l.operation === 'usuario.archivar' && l.target === VEND)).toBe(true);
  await page.waitForSelector('#content'); await ir(page, 'usuarios');
  await expect(page.locator(`.usr-archivar[data-id="${VEND}"]`)).toHaveText('Reactivar');
  await page.locator(`.usr-archivar[data-id="${VEND}"]`).click(); await confirmarConMotivo(page);
  await expect.poll(async () => (await mockState(request)).log.some(l => l.operation === 'usuario.reactivar' && l.target === VEND)).toBe(true);
  // El Dueño y uno mismo no se pueden archivar desde la interfaz.
  await expect(page.locator('.usr-archivar[data-id="11111111-1111-4111-8111-111111111111"]')).toHaveCount(0);
});

test('R3 · «Enviar enlace de recuperación» usa el flujo seguro de Auth y no muestra contraseñas', async ({page, request}) => {
  await entrar(page); await ir(page, 'usuarios');
  await page.locator(`.usr-editar[data-id="${VEND}"]`).click();
  await expect(page.locator('#uf-password')).toHaveValue('');
  await page.locator('#uf-reset').click(); await page.locator('#confirm-ok').click();
  await expect.poll(async () => (await mockState(request)).log.some(l => l.rpc === 'auth.recover' && l.email === 'vendedor@aislado.invalid')).toBe(true);
});

test('R4 · cambiar el acceso (correo → nombre de usuario) exige motivo y queda auditado', async ({page, request}) => {
  await entrar(page, undefined, {sensibles: true}); await ir(page, 'usuarios');
  await page.locator(`.usr-editar[data-id="${VEND}"]`).click();
  await page.locator('#uf-email').fill('nuevo.vendedor');
  await page.locator('#uf-save').click();
  await confirmarConMotivo(page, 'La persona cambió de correo');
  await expect.poll(async () => (await mockState(request)).log.some(l => l.rpc === 'usuario.email' && l.despues === 'nuevo.vendedor@usuarios.corralondonpeuser.com.ar' && /cambió de correo/.test(l.motivo))).toBe(true);
});

test('R6 · «También es empleado» vincula manualmente a la persona con un empleado libre', async ({page, request}) => {
  await entrar(page); await ir(page, 'usuarios');
  await page.locator(`.usr-editar[data-id="${VEND}"]`).click();
  await expect(page.locator('#uf-empleado option')).toHaveCount(3);
  await page.locator('#uf-empleado').selectOption('emp2');
  await page.locator('#uf-save').click();
  await expect.poll(async () => (await mockState(request)).tables.empleados.find(e => e.id === 'emp2')?.usuario_id).toBe(VEND);
  expect((await mockState(request)).tables.empleados.find(e => e.id === 'emp').usuario_id ?? null).toBeNull();
});

// ---- Prioridad de precios (D6) y venta bajo costo, en el navegador. El servidor es SIMULADO: la regla real se prueba en SQL. ----
const vender = async (page, codigo) => {
  await ir(page, 'pos');
  await page.locator('#pos-cliente').evaluate(el => { el.value = 'cli'; el.dispatchEvent(new Event('change', {bubbles: true})); });
  await page.locator(`.product-pick[data-codigo="${codigo}"]`).click();
};
test('D6 · prioridad de precios en el punto de venta: manual por canal > margen individual > margen de la lista', async ({page}) => {
  await entrar(page);
  for (const [codigo, precio] of [['MAN', /1\.?500/], ['IND', /1\.?400/], ['OK', /1\.?200/]]) {
    await vender(page, codigo);
    await expect(page.locator('#pos-cart-list')).toContainText(precio);
    await page.reload(); await page.waitForSelector('#content');
  }
});
test('Venta bajo costo: el Dueño la autoriza con motivo y queda registrada', async ({page, request}) => {
  await entrar(page); await vender(page, 'BAJO');
  await page.locator('#pos-submit').click();
  await expect(page.locator('#confirm-motivo')).toBeVisible();
  await expect(page.locator('#confirm-msg')).toContainText(/por debajo del costo/i);
  await confirmarConMotivo(page, 'Liquidación autorizada del stock');
  await expect.poll(async () => (await mockState(request)).log.some(l => l.rpc === 'venta.bajo_costo' && /Liquidación/.test(l.motivo))).toBe(true);
  expect((await mockState(request)).tables.ventas.length).toBeGreaterThan(2);
});
test('Venta bajo costo: si el Dueño cancela la autorización no se guarda ninguna venta', async ({page, request}) => {
  const antes = (await mockState(request)).tables.ventas.length;
  await entrar(page); await vender(page, 'BAJO');
  await page.locator('#pos-submit').click();
  await expect(page.locator('#confirm-motivo')).toBeVisible();
  await page.locator('#confirm-cancel').click();
  await page.waitForTimeout(800);
  const estado = await mockState(request);
  expect(estado.tables.ventas.length).toBe(antes);
  expect(estado.log.some(l => l.rpc === 'venta.bajo_costo')).toBe(false);
});
test('Venta bajo costo: un vendedor sin autoridad recibe el rechazo y no se guarda la venta', async ({page, request}) => {
  const antes = (await mockState(request)).tables.ventas.length;
  await entrar(page, 'vendedor@aislado.invalid'); await vender(page, 'BAJO');
  await page.locator('#pos-submit').click();
  await expect(page.getByText(/por debajo del costo/i).first()).toBeVisible();
  await expect(page.locator('#confirm-motivo')).toBeHidden();
  const estado = await mockState(request);
  expect(estado.tables.ventas.length).toBe(antes);
  expect(estado.log.some(l => l.rpc === 'venta.bajo_costo')).toBe(false);
});
test('Venta al costo exacto no se bloquea (el bloqueo es solo por debajo)', async ({page, request}) => {
  await entrar(page); await vender(page, 'OK');
  await page.locator('#pos-submit').click();
  await expect(page.locator('#confirm-motivo')).toBeHidden();
  await expect.poll(async () => (await mockState(request)).tables.ventas.length).toBeGreaterThan(2);
});
