/** Operational layout. Authentication is owned by BusinessSession at the app root. */
export function Shell(){return <>
 <div id="progress-bar"/><div id="splash" aria-hidden="true"/>
 <div id="app">
  <aside id="sidebar"><div className="brand-stripe"/><div className="brand"><div className="brand-lockup" data-logo="1"/></div><label className="nav-search" htmlFor="nav-buscar"><span data-ico="search"/><input type="search" id="nav-buscar" placeholder="Buscar módulo…" aria-label="Buscar módulo" aria-controls="nav-list" autoComplete="off" spellCheck={false} enterKeyHint="go"/></label><nav id="nav-list"/><button type="button" className="nav-mini-toggle" id="nav-mini-toggle" aria-pressed="false" title="Contraer el menú"><span data-ico="panel"/><span className="nav-mini-label">Contraer menú</span></button><div className="sidebar-footer sidebar-credit"><a href="https://trioni.net" target="_blank" rel="noopener noreferrer">Desarrollado por <b>Trioni</b></a></div></aside>
  <div id="main-wrap">
   <div id="topbar">
    <button id="hamburger" aria-label="Menú"><span data-ico="menu"/></button>
    <div className="tb-brand" data-logo="1"/>
    <div className="tb-group" id="tb-sucursal-group"><label htmlFor="sel-sucursal">Sucursal</label><select id="sel-sucursal"/><b id="sucursal-fija" style={{display:'none',fontSize:13}}/></div>
    <div className="spacer"/>
    <button className="btn btn-sm" id="btn-guia" title="Guía del sistema"><span data-ico="guia"/> <span className="tb-text">Guía</span> <span className="guia-dot"/></button>
    <button className="btn btn-sm" id="btn-bell" title="Avisos"><span data-ico="bell"/> <span className="tb-text">Avisos</span> <span id="bell-count" className="bell-count" style={{display:'none'}}/></button>
    <button className="btn btn-sm btn-icon theme-toggle" data-theme-toggle title="Cambiar tema" aria-label="Cambiar entre tema claro y oscuro"><span data-ico="moon" className="i-moon"/><span data-ico="sun" className="i-sun"/></button>
    <div className="tb-cuenta" id="tb-cuenta">
     <button type="button" className="who" id="btn-cuenta" aria-haspopup="menu" aria-expanded="false" aria-controls="menu-cuenta"><span className="who-avatar" id="who-inicial" aria-hidden="true"/><span className="who-text"><b id="who-name"/><span id="who-role"/></span><span data-ico="chevron" className="who-chev"/></button>
     <div className="menu-pop" id="menu-cuenta" role="menu" hidden>
      <a className="menu-item" role="menuitem" id="nav-catalogo-web" href="/catalogo"><span data-ico="external"/> Catálogo web</a>
      <a className="menu-item" role="menuitem" id="nav-consultas-web" href="/consultas"><span data-ico="external"/> Consultas web</a>
      <div className="menu-sep" role="separator"/>
      <button type="button" className="menu-item" role="menuitem" id="btn-password"><span data-ico="key"/> Cambiar contraseña</button>
      <button type="button" className="menu-item menu-item-danger" role="menuitem" id="btn-logout"><span data-ico="logout"/> Salir</button>
     </div>
    </div>
   </div>
   <div id="content"/>
  </div>
 </div>
 <div id="toast-wrap" role="status" aria-live="polite" aria-relevant="additions"/>
 <div className="modal-overlay" id="modal-overlay"><div className="modal" id="modal-box" role="dialog" aria-modal="true" aria-labelledby="modal-title" tabIndex={-1}><div className="modal-head"><h2 id="modal-title"/><button className="modal-close" id="modal-close" aria-label="Cerrar">×</button></div><div className="modal-body" id="modal-body"/><div className="modal-foot" id="modal-foot"/></div></div>
 <div className="modal-overlay confirm-overlay" id="confirm-overlay" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-msg"><div className="modal modal-confirm"><div className="modal-head"><h2 id="confirm-title">Confirmar</h2></div><div className="modal-body"><p className="confirm-msg" id="confirm-msg"/><div className="field confirm-motivo" id="confirm-motivo-wrap" hidden><label htmlFor="confirm-motivo">Motivo (obligatorio)</label><textarea id="confirm-motivo" maxLength={500} rows={3}/><div className="hint text-danger" id="confirm-motivo-err" role="alert"/></div></div><div className="modal-foot"><button className="btn" id="confirm-cancel">Cancelar</button><button className="btn btn-primary" id="confirm-ok">Aceptar</button></div></div></div>
</>;}
