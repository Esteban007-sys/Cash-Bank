// Componente compartido de navegación responsive de Cash Bank.
// Permite montar o sincronizar la barra móvil en cualquier vista interna (actual o futura).

export const CASHBANK_NAV_ITEMS = Object.freeze([
  { key: 'dashboard', label: 'Inicio', mobileLabel: 'Inicio', icon: '⌂', href: '../dashboard/dashboard.html' },
  { key: 'cuentas', label: 'Mis Productos', mobileLabel: 'Cuentas', icon: '▣', href: '../cuentas/cuentas.html' },
  { key: 'historial', label: 'Movimientos', mobileLabel: 'Movimientos', icon: '↻', href: '../historial/historial.html' },
]);

export function createMobileNav(activeKey = '') {
  const nav = document.createElement('nav');
  nav.className = 'mobile-nav';
  nav.setAttribute('aria-label', 'Navegación móvil');

  const list = document.createElement('div');
  list.className = 'mobile-nav-list';

  for (const item of CASHBANK_NAV_ITEMS) {
    const link = document.createElement('a');
    const isActive = item.key === activeKey;
    link.className = isActive ? 'mobile-nav-link-active' : 'mobile-nav-link';
    link.href = item.href;
    if (isActive) {
      link.setAttribute('aria-current', 'page');
    }

    const icon = document.createElement('span');
    icon.className = 'text-xl';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = item.icon;

    link.append(icon, document.createTextNode(item.mobileLabel));
    list.append(link);
  }

  nav.append(list);
  return nav;
}

export function ensureMobileNav(activeKey = '') {
  if (document.querySelector('.mobile-nav')) return;
  document.body.append(createMobileNav(activeKey));
}
