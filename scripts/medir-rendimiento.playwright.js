async (page) => {
  await page.setViewportSize({width: 1440, height: 900});
  await page.goto('http://localhost:3100');
  const t0 = Date.now();
  await page.waitForSelector('[data-nav="inventario"]', {timeout: 180000});
  const carga = Date.now() - t0;
  await page.waitForTimeout(2000);
  return await page.evaluate(async (carga) => {
    const espera = ms => new Promise(r => setTimeout(r, ms));
    const pintado = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    const quieto = async () => { await pintado(); await espera(60); };
    const med = async fn => { const t = performance.now(); await fn(); await pintado(); return Math.round(performance.now() - t); };
    /* Bloqueo total: incluye trabajo posterior al pintado (guardados diferidos), medido hasta que el hilo queda libre. */
    const medTotal = async fn => { const t = performance.now(); await fn(); await pintado(); await new Promise(r => setTimeout(r, 0)); await pintado(); return Math.round(performance.now() - t); };
    const nav = s => document.querySelector('[data-nav="' + s + '"]').click();
    const mediana = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
    const r = {cargaInicialMs: carga, entrar: {}, pestanas: {}, modales: {}, busquedas: {}, operaciones: {}};
    const secs = [...document.querySelectorAll('[data-nav]')].map(n => n.dataset.nav);
    for (const s of secs) {
      const ts = [];
      for (let i = 0; i < 3; i++) { nav('inicio'); await espera(250); ts.push(await medTotal(() => nav(s))); await espera(150); }
      r.entrar[s] = mediana(ts);
    }
    /* Pestañas: primeras pestañas de cada sección que las tenga. */
    for (const s of ['inventario', 'entregas', 'personal', 'transporte', 'cajadiaria', 'comprobantes', 'reportes']) {
      nav(s); await espera(500);
      const tabs = [...document.querySelectorAll('#content .tab-btn:not(.active), #content [role=tab]:not([aria-selected=true])')].slice(0, 2);
      const ts = [];
      for (const tb of tabs) { const id = tb.dataset.rtab || tb.dataset.tab || tb.textContent.trim(); const el = [...document.querySelectorAll('#content .tab-btn, #content [role=tab]')].find(x => (x.dataset.rtab || x.dataset.tab || x.textContent.trim()) === id); if (el) ts.push(await medTotal(() => el.click())); await espera(150); }
      if (ts.length) r.pestanas[s] = Math.max(...ts);
    }
    const cerrar = async () => { const c = document.getElementById('modal-close'); if (document.getElementById('modal-overlay').classList.contains('open')) { c.click(); await espera(120); if (document.getElementById('confirm-overlay').classList.contains('open')) document.getElementById('confirm-ok').click(); await espera(120); } };
    nav('inventario'); await espera(600); document.querySelector('#content .tab-btn')?.click(); await espera(400);
    r.modales.nuevoArticulo = await med(() => document.getElementById('inv-nuevo').click()); await cerrar();
    r.modales.panelArticulo = await med(() => document.querySelector('.inv-ver').click()); await cerrar();
    nav('clientes'); await espera(600);
    r.modales.nuevoCliente = await med(() => [...document.querySelectorAll('#content button')].find(b => /nuevo cliente/i.test(b.textContent)).click()); await cerrar();
    r.modales.fichaCliente = await med(() => (document.querySelector('.cli-ver') || document.querySelector('.fila-click[data-cid]')).click()); await cerrar();
    nav('cuentascorrientes'); await espera(600);
    const cc = document.querySelector('.fila-click[data-ccid]'); if (cc) { r.modales.cuentaCorriente = await med(() => cc.click()); await cerrar(); }
    const teclear = async (sel, txt) => { const el = document.querySelector(sel); if (!el) return null; const ts = []; let v = ''; for (const ch of txt) { v += ch; const t = performance.now(); const e2 = document.querySelector(sel); e2.value = v; e2.dispatchEvent(new Event('input', {bubbles: true})); await pintado(); ts.push(Math.round(performance.now() - t)); } await espera(250); const e3 = document.querySelector(sel); e3.value = ''; e3.dispatchEvent(new Event('input', {bubbles: true})); await espera(250); return Math.max(...ts); };
    nav('inventario'); await espera(400); document.querySelector('#content .tab-btn')?.click(); await espera(300);
    for (const [s, sel, txt] of [['inventario', '#inv-search', 'cemento'], ['pos', '#pos-search', 'cemento'], ['clientes', '#cli-search', 'garcia'], ['cuentascorrientes', '#cc-search', 'garcia'], ['proveedores', '#prov-search', 'simulado'], ['acopios', '#ac-buscar', 'garcia'], ['pedidos', '#pv-search', 'cemento']]) { nav(s); await espera(500); r.busquedas[s] = await teclear(sel, txt); }
    /* Operaciones frecuentes del punto de venta (sin emitir: no se guarda nada). */
    nav('pos'); await espera(800);
    const s = document.getElementById('pos-search');
    r.operaciones.escanearYAgregar = await medTotal(async () => { for (const ch of 'V00007') { s.value += ch; s.dispatchEvent(new Event('input', {bubbles: true})); } document.getElementById('pos-search').dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true})); });
    await quieto();
    r.operaciones.buscarYElegirConEnter = await medTotal(async () => { const b = document.getElementById('pos-search'); b.value = 'cal'; b.dispatchEvent(new Event('input', {bubbles: true})); await pintado(); document.getElementById('pos-search').dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowDown', bubbles: true, cancelable: true})); document.getElementById('pos-search').dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true})); });
    await quieto();
    r.operaciones.cambiarCategoria = await medTotal(() => document.querySelectorAll('.pos-chip')[2]?.click());
    await quieto();
    r.operaciones.quitarDelCarrito = await medTotal(() => document.querySelector('.pos-remove')?.click());
    await quieto(); document.querySelector('.pos-remove')?.click(); await quieto();
    nav('inventario'); await espera(600);
    r.operaciones.ordenarInventario = await medTotal(() => { const o = document.getElementById('inv-orden'); o.value = 'stock-asc'; o.dispatchEvent(new Event('change', {bubbles: true})); });
    r.operaciones.paginaSiguiente = await medTotal(() => document.getElementById('inv-pag-sig')?.click());
    r.nodos = {pos: (nav('pos'), await espera(600), document.getElementById('content').getElementsByTagName('*').length)};
    nav('inicio'); await espera(300);
    return r;
  }, carga);
}
