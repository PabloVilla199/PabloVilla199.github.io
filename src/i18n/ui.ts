/**
 * Idiomas, rutas y textos de interfaz. Los datos personales y de proyectos viven en src/content/;
 * aquí solo están las cadenas de la plantilla (navegación, etiquetas, nombres accesibles…).
 */
export const languages = ['es', 'en'] as const;
export type Lang = (typeof languages)[number];
export const defaultLang: Lang = 'es';

/** Texto traducido ya normalizado por el esquema. */
export type Localized = { es: string; en: string };
export const t = (value: Localized, lang: Lang) => value[lang];

/** Anclas de sección por idioma (la clave es estable; el valor es el id en la página). */
export const sectionIds = {
  es: { about: 'sobre-mi', experience: 'experiencia', projects: 'proyectos', contact: 'contacto' },
  en: { about: 'about', experience: 'experience', projects: 'projects', contact: 'contact' },
} as const;
export type SectionKey = keyof (typeof sectionIds)['es'];

const base = import.meta.env.BASE_URL.replace(/\/$/, '');

export const homeUrl = (lang: Lang, section?: SectionKey) =>
  `${base}/${lang}/${section ? `#${sectionIds[lang][section]}` : ''}`;
/** Ancla de la ficha de un proyecto en la portada (igual en los dos idiomas; ui.ts reconoce el prefijo). */
export const projectAnchor = (id: string) => `panel-${id}`;
export const projectUrl = (lang: Lang, id: string) => `${base}/${lang}/#${projectAnchor(id)}`;
export const assetUrl = (path: string) => `${base}${path}`;
export const otherLang = (lang: Lang): Lang => (lang === 'es' ? 'en' : 'es');

export const ui = {
  es: {
    locale: 'es-ES',
    langName: 'Español',
    skip: 'Saltar al contenido',
    homeLabel: 'Ir al inicio',
    navLabel: 'Secciones',
    nav: { about: 'Sobre mí', experience: 'Experiencia', projects: 'Proyectos', contact: 'Contacto' },
    switchLabel: 'Ver esta página en español',
    present: 'Actualidad',
    until: 'hasta',
    openProject: 'Ver ficha del proyecto',
    explorerLabel: 'Índice de proyectos',
    explorerRoot: 'proyectos',
    context: 'Contexto',
    work: 'Aportaciones',
    techLabel: 'Tecnologías',
    education: 'Estudios',
    gradeLabel: 'Nota',
    linkLabels: { publicWebsite: 'Ver web', source: 'Ver código' },
    externalHint: '(sitio externo)',
    projectTabs: 'Fichas de proyecto',
    contactTitle: 'Dónde encontrarme',
    newTab: '(se abre en una pestaña nueva)',
    contactLabels: { github: 'GitHub', linkedin: 'LinkedIn', email: 'Gmail' },
    noLinks: 'Todavía no hay enlaces de contacto configurados.',
    close: 'Cerrar',
    scene: {
      title: 'Zaragoza',
      label: 'Maqueta 3D de Zaragoza. Pulsa Intro o Espacio para dibujarla; flechas izquierda y derecha para girarla; Escape para volver a la vista general.',
      action: 'Dibujar Zaragoza',
      invite: 'Pulsa para dibujar',
      views: 'Vistas de la maqueta',
      bridge: 'Ver el puente',
      pilar: 'Ver el Pilar',
      redraw: 'Volver a dibujar',
      back: 'Volver',
      hint: 'Pulsa una torre del Pilar y verás un proyecto en el que he trabajado.',
      hintMore: 'Si pulsas el Pilar o el puente, los verás en detalle.',
      full: 'Ver ficha completa',
      drawing: 'Dibujando: {part}',
      done: 'Zaragoza dibujada. A continuación hay botones para ver los proyectos, el puente y el Pilar, o volver a dibujar.',
      ariaStart: 'Maqueta de Zaragoza sin dibujar: solo un punto en la orilla norte del Ebro.',
      ariaDone: 'Maqueta de Zaragoza dibujada: el Ebro entre sus dos orillas, el Puente de Piedra cruzándolo de una orilla a la otra, y la basílica del Pilar en la orilla sur, con sus cuatro torres y once cúpulas. Las ventanas y las farolas están encendidas. Firmada «Pablo Villa».',
    },
    titleSep: ' | ',
  },
  en: {
    locale: 'en-GB',
    langName: 'English',
    skip: 'Skip to content',
    homeLabel: 'Go to home page',
    navLabel: 'Sections',
    nav: { about: 'About', experience: 'Experience', projects: 'Projects', contact: 'Contact' },
    switchLabel: 'View this page in English',
    present: 'Present',
    until: 'to',
    openProject: 'View project',
    explorerLabel: 'Project index',
    explorerRoot: 'projects',
    context: 'Context',
    work: 'What I did',
    techLabel: 'Technologies',
    education: 'Education',
    gradeLabel: 'Grade',
    linkLabels: { publicWebsite: 'Visit website', source: 'View source' },
    externalHint: '(external site)',
    projectTabs: 'Project sheets',
    contactTitle: 'Where to find me',
    newTab: '(opens in a new tab)',
    contactLabels: { github: 'GitHub', linkedin: 'LinkedIn', email: 'Gmail' },
    noLinks: 'No contact links have been configured yet.',
    close: 'Close',
    scene: {
      title: 'Zaragoza',
      label: '3D model of Zaragoza. Press Enter or Space to draw it; left and right arrows to rotate it; Escape to return to the overview.',
      action: 'Draw Zaragoza',
      invite: 'Press to draw',
      views: 'Model views',
      bridge: 'See the bridge',
      pilar: 'See the Pilar',
      redraw: 'Draw again',
      back: 'Back',
      hint: 'Press a tower of the Pilar to see a project I have worked on.',
      hintMore: 'Press the Pilar or the bridge to see them in detail.',
      full: 'View full project',
      drawing: 'Drawing: {part}',
      done: 'Zaragoza drawn. Next there are buttons to see the projects, the bridge and the Pilar, or draw it again.',
      ariaStart: 'Model of Zaragoza, not drawn yet: just a point on the north bank of the Ebro.',
      ariaDone: 'Finished model of Zaragoza: the Ebro between its two banks, the Stone Bridge crossing it from one bank to the other, and the Pilar basilica on the south bank, with its four towers and eleven domes. The windows and street lamps are lit. Signed “Pablo Villa”.',
    },
    titleSep: ' | ',
  },
} as const;

export type UI = (typeof ui)[Lang];
