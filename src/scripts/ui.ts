/**
 * Interfaz (sin animaciones):
 *  - Panel lateral de contacto: abre con «Contacto», cierra con «Cerrar», Escape o clic fuera,
 *    y devuelve el foco al control que lo abrió.
 *  - Pestañas: marca la sección visible en la portada.
 *  - Idioma: el enlace al otro idioma conserva la sección del ancla (#experiencia → #experience).
 *  - Proyectos: muestra una sola ficha y cambia entre ellas con las pestañas, el explorador o el ancla.
 * Sin JS, «Contacto» es un enlace al pie y las pestañas son enlaces normales.
 */
const panel = document.getElementById('contact-panel') as HTMLDialogElement | null;

if (panel && typeof panel.showModal === 'function') {
  let opener: HTMLElement | null = null;
  const openers = document.querySelectorAll<HTMLButtonElement>('[data-contact-open]');

  document.querySelectorAll<HTMLElement>('[data-contact-fallback]').forEach((el) => (el.hidden = true));
  openers.forEach((button) => {
    button.hidden = false;
    button.addEventListener('click', () => {
      opener = button;
      panel.showModal();
      button.setAttribute('aria-expanded', 'true');
    });
  });

  panel.querySelector('[data-contact-close]')?.addEventListener('click', () => panel.close());
  // Clic en el fondo (fuera de .panel__inner) cierra el panel.
  panel.addEventListener('click', (event) => {
    if (event.target === panel) panel.close();
  });
  // Escape dispara `cancel` y después `close` de forma nativa.
  panel.addEventListener('close', () => {
    openers.forEach((b) => b.setAttribute('aria-expanded', 'false'));
    opener?.focus();
    opener = null;
  });
}

const tabs = new Map<string, HTMLElement>();
document.querySelectorAll<HTMLElement>('[data-tab]').forEach((tab) => {
  if (tab.dataset.tab) tabs.set(tab.dataset.tab, tab);
});
const sections = [...tabs.keys()]
  .map((id) => document.getElementById(id))
  .filter((el): el is HTMLElement => el !== null && el.tagName === 'SECTION');

// Solo si existen las tres secciones.
if (sections.length === tabs.size && 'IntersectionObserver' in window) {
  const setActive = (id: string) =>
    tabs.forEach((tab, key) => (key === id ? tab.setAttribute('data-active', '') : tab.removeAttribute('data-active')));

  const visible = new Map<string, number>();
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => visible.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0));
      const best = [...visible.entries()].sort((a, b) => b[1] - a[1])[0];
      if (best && best[1] > 0) setActive(best[0]);
    },
    { rootMargin: '-20% 0px -45% 0px', threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] },
  );
  sections.forEach((s) => observer.observe(s));
}

// Proyectos: una ficha visible a la vez. La eligen las pestañas, el explorador y cualquier enlace #panel-<id>.
// Sin JS las fichas quedan apiladas y esos mismos enlaces llevan a cada una.
const sheets = [...document.querySelectorAll<HTMLElement>('[data-sheet-panel]')];
const showSheet = (sheet: HTMLElement) => {
  sheets.forEach((s) => (s.hidden = s !== sheet));
  document.querySelectorAll<HTMLElement>('[data-explorer-item]').forEach((item) => {
    if (item.dataset.explorerItem === sheet.dataset.sheetPanel) item.setAttribute('aria-current', 'true');
    else item.removeAttribute('aria-current');
  });
};
const sheetFromHash = () => sheets.find((s) => '#' + s.id === location.hash);

if (sheets.length > 0) {
  const initial = sheetFromHash();
  showSheet(initial ?? sheets[0]);
  initial?.scrollIntoView({ behavior: 'instant' });

  // Experiencia, Atrás/Adelante: la ficha estaba oculta, así que hay que llevar la página hasta ella.
  window.addEventListener('hashchange', () => {
    const sheet = sheetFromHash();
    if (!sheet) return;
    showSheet(sheet);
    sheet.scrollIntoView();
  });

  // Pestañas y explorador: cambian de ficha sin mover la página; el ancla se actualiza para compartir, recargar o
  // cambiar de idioma. Solo si el inicio de la ficha ha quedado por encima de la pantalla se vuelve a él, sin animación.
  const openSheet = (sheet: HTMLElement) => {
    showSheet(sheet);
    history.replaceState(history.state, '', '#' + sheet.id);
    updateLangLinks();
    const top = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const y = sheet.getBoundingClientRect().top;
    if (y < 0 || y > window.innerHeight - top) sheet.scrollIntoView({ behavior: 'instant' });
  };
  const openTab = (index: number) => {
    const sheet = sheets[(index + sheets.length) % sheets.length];
    openSheet(sheet);
    sheet.querySelector<HTMLElement>('[data-sheet-tab][aria-current]')?.focus({ preventScroll: true });
  };
  const plainClick = (event: MouseEvent) => !(event.ctrlKey || event.metaKey || event.shiftKey);
  document.querySelectorAll<HTMLAnchorElement>('[data-explorer-item]').forEach((item) => {
    const sheet = sheets.find((s) => s.dataset.sheetPanel === item.dataset.explorerItem);
    item.addEventListener('click', (event) => {
      if (!sheet || !plainClick(event)) return;
      event.preventDefault();
      openSheet(sheet);
    });
  });
  sheets.forEach((sheet, current) => {
    sheet.querySelectorAll<HTMLAnchorElement>('[data-sheet-tab]').forEach((tab, index) => {
      tab.addEventListener('click', (event) => {
        if (!plainClick(event)) return;
        event.preventDefault();
        openTab(index);
      });
      // Flechas izquierda/derecha entre pestañas, como en un editor.
      tab.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        openTab(current + (event.key === 'ArrowRight' ? 1 : -1));
      });
    });
  });
}

// Control de idioma: mantiene el ancla equivalente en el otro idioma (las de ficha son iguales en ambos).
function updateLangLinks(): void {
  const current = decodeURIComponent(location.hash.slice(1));
  document.querySelectorAll<HTMLAnchorElement>('[data-lang-switch]').forEach((link) => {
    const map = JSON.parse(link.dataset.hashMap ?? '{}') as Record<string, string>;
    const target = (link.getAttribute('href') ?? '').split('#')[0];
    const anchor = map[current] ?? (sheetFromHash() ? current : undefined);
    link.setAttribute('href', anchor ? target + '#' + anchor : target);
  });
}
updateLangLinks();
window.addEventListener('hashchange', updateLangLinks);
