import {test, expect} from '@playwright/test';
// P1 · R25 en Chromium real (backend simulado, datos sintéticos): el botón Cobrar queda visible sin desplazar a 1024, 1100 y 1280 px.
for (const width of [1024, 1100, 1280]) {
  test(`R25 · «Esperando cobro» muestra el botón Cobrar a ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 800});
    await page.goto('/');
    await page.getByLabel(/correo|email/i).fill('dueno@aislado.invalid');
    await page.locator('input[type=password]').fill('qa-local-only');
    await page.getByRole('button', {name: /ingresar|entrar|iniciar/i}).click();
    await page.waitForSelector('#content', {timeout: 60000});
    await page.getByText('Caja (cobros)', {exact: false}).first().click();
    const boton = page.locator('.caja-ver', {hasText: 'Cobrar'}).first();
    await expect(boton).toBeVisible();
    const box = await boton.boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    await page.screenshot({path: `test-results/p1-r25-${width}.png`});
  });
}
