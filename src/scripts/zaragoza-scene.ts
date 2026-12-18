/**
 * Visor 3D «Zaragoza, trazo a trazo» (Three.js + Anime.js).
 *
 * - Al aparecer en pantalla invita a pulsar. Con un clic/toque, o sola a los 5 s, se dibuja trazo a trazo: Ebro →
 *   Puente de Piedra → Pilar; cada línea avanza de su primer punto al último con un punto luminoso en el extremo.
 *   Anime.js (createTimeline) encadena las líneas. Al terminar se enciende la ciudad y entra la firma.
 * - Ya dibujada: cada torre del Pilar es un proyecto (acerca la cámara y abre su ventana); el Pilar y el puente se
 *   ven de cerca al pulsarlos, y «Volver», pulsar de nuevo o fuera regresa a la vista general. Con el teclado
 *   aparecen botones equivalentes.
 * - Durante el dibujo se ignoran las pulsaciones. Con el foco, Intro/Espacio redibujan y Escape vuelve atrás.
 * - Los volúmenes (SOLIDS) son invisibles mientras se dibuja, pero tapan las líneas que quedan detrás.
 * - Pulsar ≠ arrastrar: arrastrar orbita la cámara (límites de inclinación) sin tocar el dibujo, y el ángulo
 *   se conserva al volver a dibujar. En táctil, el gesto horizontal orbita y el vertical desplaza la página.
 * - Movimiento reducido: el trazo se ve igual (decisión del propietario: no desplaza nada), pero la firma y
 *   «Zaragoza» aparecen con un fundido, los cambios de vista son inmediatos y el agua no centellea.
 * - Orden: orillas y río → puente → Pilar → luces → firma «Pablo Villa» → «Zaragoza».
 * - Sin WebGL (o si falla la carga) se queda la versión estática SVG del componente.
 */
import { animate, createTimeline, utils } from 'animejs';
import { AREAS, CLOSEUPS, GLINTS, LAMPS, PARTS, SOLIDS, START, TOWERS, VIEW, WINDOWS, type Polyline, type Shot, type Solid, type Vec3 } from '../data/zaragoza3d';

export const SCENE_MOTION = {
  /** Suavizado de la cámara (0–1 por fotograma de 60 Hz). */
  damping: 0.12,
  /** Viaje de la cámara entre vistas, en ms. */
  travel: 1300,
  rotateStep: 30,
  dragAzimuth: 0.45,
  dragPolar: 0.3,
  /** Píxeles de movimiento a partir de los que una pulsación se considera arrastre. */
  tapThreshold: 6,
  /** Tiempo para que el visitante pulse antes de que se dibuje sola, y encendido de la ciudad, en ms. */
  autoDelay: 5000,
  lights: 1500,
  /** Parte del viaje tras la que se abre la ventana del proyecto. */
  openAt: 0.6,
  caption: { duration: 700, ease: 'out(3)' },
} as const;

interface Labels {
  drawing: string;
  done: string;
  ariaStart: string;
  ariaDone: string;
  parts: string[];
}

const hasWebGL = () => {
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
};

const rad = (deg: number) => (deg * Math.PI) / 180;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Subdivide una polilínea para que el trazo avance de forma continua. */
function densify(line: Polyline, step = 0.05): Vec3[] {
  const out: Vec3[] = [line[0]];
  for (let i = 1; i < line.length; i++) {
    const [ax, ay, az] = line[i - 1];
    const [bx, by, bz] = line[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay, bz - az) / step));
    for (let k = 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n, az + ((bz - az) * k) / n]);
  }
  return out;
}

const lengthOf = (pts: Vec3[]) =>
  pts.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]) : 0), 0);

async function setup(root: HTMLElement): Promise<void> {
  const labels = JSON.parse(root.dataset.labels ?? '{}') as Labels;
  const stage = root.querySelector<HTMLElement>('[data-scene-stage]');
  const mount = root.querySelector<HTMLElement>('[data-scene-canvas]');
  const progress = root.querySelector<HTMLElement>('[data-scene-progress]');
  const signature = root.querySelector<HTMLElement>('[data-scene-signature]');
  const title = root.querySelector<HTMLElement>('[data-scene-title]');
  const unpend = () => document.documentElement.classList.remove('sketch-pending');
  const fallback = () => {
    root.setAttribute('data-fallback', '');
    unpend();
  };
  if (!stage || !mount || !progress) return fallback();
  if (!hasWebGL()) return fallback();

  let THREE: typeof import('three');
  let Line2: typeof import('three/examples/jsm/lines/Line2.js').Line2;
  let LineGeometry: typeof import('three/examples/jsm/lines/LineGeometry.js').LineGeometry;
  let LineSegments2: typeof import('three/examples/jsm/lines/LineSegments2.js').LineSegments2;
  let LineSegmentsGeometry: typeof import('three/examples/jsm/lines/LineSegmentsGeometry.js').LineSegmentsGeometry;
  let mergeGeometries: typeof import('three/examples/jsm/utils/BufferGeometryUtils.js').mergeGeometries;
  let LineMaterial: typeof import('three/examples/jsm/lines/LineMaterial.js').LineMaterial;
  try {
    const mods = await Promise.all([
      import('three'),
      import('three/examples/jsm/lines/Line2.js'),
      import('three/examples/jsm/lines/LineGeometry.js'),
      import('three/examples/jsm/lines/LineMaterial.js'),
      import('three/examples/jsm/lines/LineSegments2.js'),
      import('three/examples/jsm/lines/LineSegmentsGeometry.js'),
      import('three/examples/jsm/utils/BufferGeometryUtils.js'),
    ]);
    THREE = mods[0];
    Line2 = mods[1].Line2;
    LineGeometry = mods[2].LineGeometry;
    LineMaterial = mods[3].LineMaterial;
    LineSegments2 = mods[4].LineSegments2;
    LineSegmentsGeometry = mods[5].LineSegmentsGeometry;
    mergeGeometries = mods[6].mergeGeometries;
  } catch {
    return fallback();
  }

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  /** Solo en desarrollo: `?motion=1` fuerza la animación aunque el sistema pida movimiento reducido. */
  const forceMotion = import.meta.env.DEV && new URLSearchParams(location.search).has('motion');
  const animated = () => !reducedMotion.matches || forceMotion;

  // --- Renderizador, escena y cámara -----------------------------------------------------------
  let renderer: import('three').WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return fallback();
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);
  mount.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 16 / 11, 0.1, 100);
  /** `view` es el encuadre actual; `goal`, hacia el que tiende. */
  const toView = ({ azimuth, polar, distance, target: [x, y, z] }: Shot) => ({ az: azimuth, polar, d: distance, x, y, z });
  /** Vista general: con el visor apaisado (escritorio) la maqueta cabe más de cerca. */
  const overview = () => toView({ ...VIEW, distance: stage.clientWidth / stage.clientHeight > 1.4 ? VIEW.distance - 1 : VIEW.distance });
  const view = overview();
  const goal = overview();

  const css = getComputedStyle(document.documentElement);
  const accent = new THREE.Color(css.getPropertyValue('--color-accent').trim() || '#4ec9b0');
  const soft = new THREE.Color(css.getPropertyValue('--color-text-soft').trim() || '#a7c3bc');
  const light = new THREE.Color(css.getPropertyValue('--color-light').trim() || '#ffd08a');
  const dark = new THREE.Color(css.getPropertyValue('--color-bg').trim() || '#102522');
  const wall = new THREE.Color(css.getPropertyValue('--color-rule').trim() || '#2e4f4a');
  const materials = {
    main: new LineMaterial({ color: accent, linewidth: 1.7 }),
    soft: new LineMaterial({ color: soft, linewidth: 1.6 }),
    faint: new LineMaterial({ color: accent, linewidth: 1.2, transparent: true, opacity: 0.45 }),
    glint: new LineMaterial({ color: light, linewidth: 1.8, transparent: true, opacity: 0, depthWrite: false }),
  };

  // Cada torre con proyecto tiene su material: se ilumina al señalarla o elegirla.
  const cards = [...root.querySelectorAll<HTMLElement>('[data-scene-project]')];
  const towerMaterials = TOWERS.map(() => new LineMaterial({ color: accent, linewidth: 1.7 }));

  // --- Volúmenes: escriben profundidad desde el principio (ocultan lo que queda detrás) y, al encender la ciudad,
  // sus caras toman color. polygonOffset deja las aristas siempre por delante de su propia cara.
  const offset = { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 4 };
  const occluder = new THREE.MeshBasicMaterial({ ...offset, colorWrite: false });
  const facade = new THREE.MeshBasicMaterial({ ...offset, vertexColors: true, transparent: true, opacity: 0, depthWrite: false });
  const solidGeometry = (s: Solid): import('three').BufferGeometry => {
    if (s.kind === 'lathe') {
      const profile = s.profile.map(([d, y]) => new THREE.Vector2(d, y));
      return new THREE.LatheGeometry(profile, s.sides, Math.PI / 8).translate(s.cx, 0, s.cz);
    }
    const w = s.x[1] - s.x[0];
    if (s.kind === 'box') {
      const d = s.z[1] - s.z[0];
      const h = s.y[1] - s.y[0];
      return new THREE.BoxGeometry(w, h, d).translate(s.x[0] + w / 2, s.y[0] + h / 2, s.z[0] + d / 2);
    }
    // Silueta [z, y] extruida a lo ancho (x): muro del puente y leones.
    const shape = new THREE.Shape(s.shape.map(([z, y]) => new THREE.Vector2(z, y)));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
    const pos = geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) pos.setXYZ(i, s.x[0] + pos.getZ(i), pos.getY(i), pos.getX(i));
    return geometry;
  };
  const shaded = SOLIDS.map((s) => {
    const raw = solidGeometry(s);
    const geometry = raw.index ? raw.toNonIndexed() : raw;
    geometry.computeVertexNormals();
    // Un tono plano por orientación: los planos se distinguen sin luces ni degradados.
    const n = geometry.getAttribute('normal');
    const tint = new THREE.Color();
    const colors = new Float32Array(n.count * 3);
    for (let i = 0; i < n.count; i++) {
      tint.copy(dark).lerp(wall, 0.2 * Math.abs(n.getX(i)) + 0.5 * Math.abs(n.getZ(i)) + 0.75 * Math.abs(n.getY(i)));
      tint.toArray(colors, i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geometry;
  });
  const city = mergeGeometries(shaded);
  const mask = new THREE.Mesh(city, occluder);
  const faces = new THREE.Mesh(city, facade);
  faces.renderOrder = 1;
  scene.add(mask, faces);

  // --- Trazos: una Line2 por polilínea (independientes, sin uniones entre ellas) ------------------
  interface Stroke {
    part: number;
    line: import('three/examples/jsm/lines/Line2.js').Line2;
    pts: Vec3[];
    segs: number;
    length: number;
    state: { p: number };
  }
  const strokes: Stroke[] = [];
  PARTS.forEach((part, pi) => {
    const items = [
      ...part.lines.map((l) => ({ l, tone: part.tone })),
      ...(part.faintLines ?? []).map((l) => ({ l, tone: 'faint' as const })),
    ];
    items.forEach(({ l, tone }) => {
      const pts = densify(l);
      const geometry = new LineGeometry();
      geometry.setPositions(pts.flat());
      const tower = TOWERS.findIndex((t) => t.lines.includes(l));
      const line = new Line2(geometry, tower < 0 ? materials[tone] : towerMaterials[tower]);
      line.computeLineDistances();
      geometry.instanceCount = 0;
      line.renderOrder = tone === 'faint' ? 3 : 2;
      scene.add(line);
      strokes.push({ part: pi, line, pts, segs: pts.length - 1, length: lengthOf(pts), state: { p: 0 } });
    });
  });

  // Punto luminoso (extremo del trazo) y punto inicial.
  const glow = document.createElement('canvas');
  glow.width = glow.height = 64;
  const g = glow.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.25, 'rgba(255,255,255,0.9)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  }
  const glowTexture = new THREE.CanvasTexture(glow);
  const makeSprite = (size: number) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: accent, depthWrite: false, transparent: true }));
    sprite.scale.set(size, size, 1);
    scene.add(sprite);
    return sprite;
  };
  const tip = makeSprite(0.42);
  tip.visible = false;
  const startDot = makeSprite(0.28);
  startDot.position.set(...START);

  // --- Luces de la ciudad: ventanas (se encienden salteadas), farolas y destellos en el agua --------------------
  const order = WINDOWS.map((_, i) => i).sort((a, b) => ((a * 37) % WINDOWS.length) - ((b * 37) % WINDOWS.length));
  const panes = order.flatMap((i) => {
    const w = WINDOWS[i];
    return w.slice(1, -1).flatMap((p, k) => [...w[0], ...p, ...w[k + 2]]);
  });
  const paneGeometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(panes, 3));
  const paneMesh = new THREE.Mesh(paneGeometry, new THREE.MeshBasicMaterial({ color: light, side: THREE.DoubleSide, transparent: true, opacity: 0.92, depthWrite: false }));
  paneMesh.renderOrder = 2;
  scene.add(paneMesh);
  const paneVertices = panes.length / 3 / WINDOWS.length;

  const lamps = LAMPS.map((at) => {
    const sprite = makeSprite(0.27);
    sprite.position.set(...at);
    sprite.material.color = light;
    sprite.renderOrder = 4;
    return sprite;
  });
  const glints = new LineSegments2(new LineSegmentsGeometry().setPositions(GLINTS.flat(2)), materials.glint);
  glints.renderOrder = 3;
  scene.add(glints);

  /** Encendido, de 0 (a oscuras) a 1. */
  const lights = { v: 0 };
  const applyLights = () => {
    facade.opacity = clamp(lights.v * 2, 0, 1);
    paneGeometry.setDrawRange(0, Math.round(clamp((lights.v - 0.15) / 0.75, 0, 1) * WINDOWS.length) * paneVertices);
    lamps.forEach((lamp, i) => (lamp.material.opacity = clamp(lights.v * lamps.length - i, 0, 1)));
    materials.glint.opacity = clamp((lights.v - 0.4) / 0.6, 0, 1) * 0.75;
  };

  const applyStroke = (s: Stroke) => {
    startDot.visible = false; // solo marca el punto de partida antes del primer trazo
    const k = Math.round(clamp(s.state.p, 0, 1) * s.segs);
    s.line.geometry.instanceCount = k;
    if (s.state.p > 0 && s.state.p < 1) {
      tip.visible = true;
      tip.position.set(...s.pts[k]);
    }
  };

  // --- Cámara orbital con suavizado -------------------------------------------------------------
  const placeCamera = () => {
    const az = rad(view.az);
    const po = rad(view.polar);
    const { d, x, y, z } = view;
    camera.position.set(x + d * Math.sin(po) * Math.sin(az), y + d * Math.cos(po), z + d * Math.sin(po) * Math.cos(az));
    camera.lookAt(x, y, z);
  };

  let travel: ReturnType<typeof animate> | null = null;
  /** Lleva la cámara a otro encuadre, girando por el camino corto. */
  const travelTo = (to: ReturnType<typeof toView>) => {
    travel?.pause();
    travel = null;
    Object.assign(goal, to, { az: to.az + 360 * Math.round((view.az - to.az) / 360) });
    if (animated()) {
      travel = animate(view, { ...goal, duration: SCENE_MOTION.travel, ease: 'inOut(3)', onComplete: () => (travel = null) });
    } else Object.assign(view, goal);
  };

  const setGoal = (az: number, polar: number) => {
    // Arrastrar a mitad de un viaje lo interrumpe; el suavizado termina de llegar al punto de mira.
    travel?.pause();
    travel = null;
    goal.az = az;
    goal.polar = clamp(polar, VIEW.minPolar, VIEW.maxPolar);
    if (!animated()) {
      view.az = goal.az;
      view.polar = goal.polar;
    }
  };

  // --- Tamaño ----------------------------------------------------------------------------------
  const resize = () => {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    if (!root.dataset.view) view.d = goal.d = overview().d;
    camera.updateProjectionMatrix();
    [...Object.values(materials), ...towerMaterials].forEach((m) => m.resolution.set(w, h));
    // En móvil, trazo más fino: las torres son pequeñas
    [materials.main, ...towerMaterials].forEach((m) => (m.linewidth = w < 480 ? 1.3 : 1.7));
  };
  new ResizeObserver(resize).observe(stage);

  // Al abrir la portada se ve el bloque entero de un vistazo (título, maqueta, firma y frase): la maqueta
  // toma el alto que queda en la primera pantalla. Si el bloque empieza demasiado abajo (móvil), no se limita.
  const fit = () => {
    const top = stage.getBoundingClientRect().top + window.scrollY;
    const after = root.getBoundingClientRect().bottom - stage.getBoundingClientRect().bottom;
    const room = window.innerHeight - top - after - 16;
    if (room >= 224) root.style.setProperty('--scene-fit', `${Math.round(room)}px`);
    else root.style.removeProperty('--scene-fit');
  };
  fit();
  window.addEventListener('resize', fit);
  document.fonts?.ready.then(fit);

  // --- De la maqueta a la pantalla (rótulos HTML) --------------------------------------------------
  const projected = new THREE.Vector3();
  const toScreen = (at: Vec3) => {
    projected.set(...at).project(camera);
    return { x: ((projected.x + 1) / 2) * stage.clientWidth, y: ((1 - projected.y) / 2) * stage.clientHeight };
  };
  // --- Qué hay bajo el puntero: una torre (proyecto), el Pilar, el puente o nada ------------------------
  type Target = 'bridge' | 'pilar' | 'towers';
  type Hit = { to: Target; index: number } | null;
  const raycaster = new THREE.Raycaster();
  const hits = (Object.keys(AREAS) as Target[]).flatMap((to) =>
    AREAS[to].slice(0, to === 'towers' ? cards.length : undefined).map(({ x, y, z }, index) => {
      const geometry = new THREE.BoxGeometry(x[1] - x[0], y[1] - y[0], z[1] - z[0]);
      geometry.translate((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2);
      return { to, index, mesh: new THREE.Mesh(geometry) };
    }),
  );
  const pick = (clientX: number, clientY: number): Hit => {
    const box = stage.getBoundingClientRect();
    const at = new THREE.Vector2(((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2);
    raycaster.setFromCamera(at, camera);
    const [first] = raycaster.intersectObjects(hits.map((h) => h.mesh));
    const hit = first && hits.find((h) => h.mesh === first.object);
    return hit ? { to: hit.to, index: hit.index } : null;
  };

  // Rótulos de las torres: el de la señalada; en la vista del Pilar, todos.
  const tips = [...root.querySelectorAll<HTMLElement>('[data-scene-tip]')];
  let selected = -1;
  let hovered = -1;
  const towerAt = new THREE.Vector3();
  const towerDistance = (i: number) => towerAt.set(TOWERS[i].x, 2.4, TOWERS[i].z).distanceToSquared(camera.position);
  /** Manda la torre más cercana a la cámara: su rótulo va encima y oculta los de detrás que pisaría. */
  const placeTips = () => {
    const placed: { left: number; right: number; top: number; bottom: number }[] = [];
    const nearestFirst = tips.map((tip, i) => ({ tip, i, distance: towerDistance(i) })).sort((a, b) => a.distance - b.distance);
    nearestFirst.forEach(({ tip, i }, rank) => {
      let show = i !== selected && (i === hovered || root.dataset.view === 'pilar');
      if (show) {
        const at = toScreen([TOWERS[i].x, 2.4, TOWERS[i].z]);
        const half = tip.offsetWidth / 2;
        const x = clamp(at.x, half, stage.clientWidth - half);
        const y = Math.max(at.y, 28);
        const box = { left: x - half, right: x + half, top: y - tip.offsetHeight, bottom: y };
        show = !placed.some((p) => box.left < p.right && box.right > p.left && box.top < p.bottom && box.bottom > p.top);
        if (show) placed.push(box);
        tip.style.zIndex = String(tips.length - rank);
        tip.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      }
      tip.toggleAttribute('data-show', show);
    });
  };
  const paintTowers = () => towerMaterials.forEach((m, i) => m.color.copy(i === selected || i === hovered ? light : accent));
  const point = (hit: Hit) => {
    hovered = hit?.to === 'towers' ? hit.index : -1;
    mount.toggleAttribute('data-hit', hit !== null);
    paintTowers();
  };

  // --- Bucle de render (solo mientras el panel es visible) ----------------------------------------
  let onScreen = true;
  new IntersectionObserver(([entry]) => (onScreen = entry.isIntersecting)).observe(stage);
  let last = 0;
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    const ms = clamp(now - last, 0, 100);
    last = now;
    if (!onScreen) return;
    const k = animated() ? 1 - (1 - SCENE_MOTION.damping) ** (ms / (1000 / 60)) : 1;
    if (!travel) (Object.keys(view) as (keyof typeof view)[]).forEach((key) => (view[key] += (goal[key] - view[key]) * k));
    // Centelleo suave del agua con la ciudad encendida
    if (lights.v === 1 && animated()) materials.glint.opacity = 0.62 + 0.16 * Math.sin(performance.now() / 900);
    placeCamera();
    renderer.render(scene, camera);
    placeTips();
  };

  // --- Dibujo -----------------------------------------------------------------------------------
  let busy = false;
  let signatureAnim: ReturnType<typeof createTimeline> | null = null;
  const fill = (template: string, part: string) => template.replace('{part}', part);

  /**
   * Final de la secuencia: se enciende la ciudad y entran igual la firma y «Zaragoza», una tras otra.
   * Con movimiento reducido aparecen con un fundido, sin desplazamiento.
   */
  const captions = [signature, title].filter((el) => el !== null);
  const showSignature = () => {
    const { duration, ease } = SCENE_MOTION.caption;
    const enter = { opacity: [0, 1], translateY: animated() ? [10, 0] : 0, duration, ease };
    signatureAnim = createTimeline().add(lights, { v: [0, 1], duration: SCENE_MOTION.lights, ease: 'linear', onUpdate: applyLights, onComplete: applyLights }, 0);
    captions.forEach((el, n) => signatureAnim?.add(el, enter, 500 + n * 450));
  };

  const clear = () => {
    signatureAnim?.pause();
    signatureAnim = null;
    utils.set(captions, { opacity: 0, translateY: 0 });
    strokes.forEach((s) => {
      s.state.p = 0;
      s.line.geometry.instanceCount = 0;
    });
    tip.visible = false;
    startDot.visible = true;
    lights.v = 0;
    applyLights();
  };

  // Termina en cuanto se completa el último trazo: la firma entra aparte y un clic durante su entrada
  // ya vuelve a dibujar.
  const finish = () => {
    busy = false;
    tip.visible = false;
    stage.removeAttribute('aria-busy');
    root.setAttribute('data-drawn', ''); // muestra los botones de vista
    progress.textContent = `${labels.ariaDone} ${labels.done}`;
    showSignature();
  };

  const draw = () => {
    if (busy) return; // durante el dibujo se ignoran las pulsaciones
    point(null);
    if (root.dataset.view) go();
    clear();
    busy = true;
    root.setAttribute('data-started', ''); // oculta la invitación
    root.removeAttribute('data-drawn');
    stage.setAttribute('aria-busy', 'true');

    const tl = createTimeline({ onComplete: finish });
    let at = 0;
    PARTS.forEach((part, pi) => {
      const list = strokes.filter((s) => s.part === pi);
      const total = list.reduce((sum, s) => sum + s.length, 0) || 1;
      tl.call(() => {
        progress.textContent = fill(labels.drawing, labels.parts[pi]);
      }, at);
      list.forEach((s) => {
        const duration = Math.max(6, (part.duration * s.length) / total);
        tl.add(s.state, { p: [0, 1], duration, ease: 'linear', onUpdate: () => applyStroke(s), onComplete: () => applyStroke(s) }, at);
        at += duration;
      });
    });
  };

  // --- Vistas: general, puente, Pilar y torres (cada una abre la ventana de su proyecto) -------------------------
  const dialog = root.querySelector<HTMLDialogElement>('[data-scene-dialog]');
  const tabs = root.querySelectorAll<HTMLElement>('[data-scene-tab]');
  let opening = 0;
  function go(to?: Target, index = 0): void {
    if (busy) return;
    clearTimeout(opening);
    if (to) root.dataset.view = to;
    else delete root.dataset.view;
    selected = to === 'towers' ? index : -1;
    paintTowers();
    travelTo(!to ? overview() : toView(to === 'towers' ? CLOSEUPS.towers[index] : CLOSEUPS[to]));
    if (to !== 'towers' || !dialog) return;
    cards.forEach((c, i) => (c.hidden = i !== index));
    tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === index)));
    dialog.scrollTop = 0;
    // Primero se ve llegar a la torre; después se abre la ventana.
    if (!dialog.open) opening = window.setTimeout(() => dialog.showModal(), animated() ? SCENE_MOTION.travel * SCENE_MOTION.openAt : 250);
  }
  root.querySelectorAll<HTMLElement>('[data-scene-go]').forEach((b) =>
    b.addEventListener('click', () => go(b.dataset.sceneGo as Target, Number(b.dataset.index ?? 0))),
  );
  tabs.forEach((tab, i) => tab.addEventListener('click', () => go('towers', i)));
  root.querySelector('[data-scene-redraw]')?.addEventListener('click', () => draw());
  // «Volver» desaparece al usarlo: el foco pasa a la maqueta.
  const back = () => {
    go();
    stage.focus({ preventScroll: true });
  };
  root.querySelector('[data-scene-back]')?.addEventListener('click', back);
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && root.dataset.view && !dialog?.open) back();
  });
  // Cerrar la ventana (botón, Escape, clic fuera o ir a la ficha completa) devuelve la vista general.
  dialog?.addEventListener('close', () => go());
  dialog?.addEventListener('click', (e) => {
    const link = (e.target as HTMLElement).closest('[data-scene-full], [data-scene-close]');
    if (link || e.target === dialog) dialog.close();
  });

  // --- Interacción: pulsar dibuja o elige, arrastrar orbita ----------------------------------------------
  let pointer: { id: number; x: number; y: number; az: number; polar: number; drag: boolean; touch: boolean } | null = null;
  mount.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, az: goal.az, polar: goal.polar, drag: false, touch: e.pointerType === 'touch' };
  });
  mount.addEventListener('pointermove', (e) => {
    if (!pointer && e.pointerType === 'mouse' && root.hasAttribute('data-drawn')) point(pick(e.clientX, e.clientY));
    if (!pointer || e.pointerId !== pointer.id) return;
    const dx = e.clientX - pointer.x;
    const dy = e.clientY - pointer.y;
    if (!pointer.drag && Math.hypot(dx, dy) > SCENE_MOTION.tapThreshold) {
      // En táctil, un gesto vertical es scroll de la página: no es ni toque ni órbita.
      if (pointer.touch && Math.abs(dy) > Math.abs(dx)) {
        pointer = null;
        return;
      }
      pointer.drag = true;
      point(null);
      try {
        mount.setPointerCapture(e.pointerId);
      } catch {
        /* el puntero ya no está activo: se sigue sin captura */
      }
    }
    if (pointer.drag) {
      setGoal(pointer.az - dx * SCENE_MOTION.dragAzimuth, pointer.touch ? goal.polar : pointer.polar - dy * SCENE_MOTION.dragPolar);
    }
  });
  mount.addEventListener('pointerup', (e) => {
    if (!pointer || e.pointerId !== pointer.id) return;
    const wasDrag = pointer.drag;
    pointer = null;
    if (wasDrag || busy) return;
    const hit = root.hasAttribute('data-drawn') ? pick(e.clientX, e.clientY) : null;
    if (hit && (hit.to === 'towers' || hit.to !== root.dataset.view)) go(hit.to, hit.index);
    else if (root.dataset.view) go();
    else draw(); // primer toque/clic, o fuera de los edificios: (re)dibuja
  });
  mount.addEventListener('pointercancel', () => (pointer = null));
  mount.addEventListener('pointerleave', () => point(null));

  // Teclado: Intro/Espacio dibujan; flechas izquierda/derecha giran; Inicio vuelve al encuadre inicial.
  stage.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!e.repeat) draw();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      setGoal(goal.az + (e.key === 'ArrowRight' ? 1 : -1) * SCENE_MOTION.rotateStep, goal.polar);
    } else if (e.key === 'Home') {
      e.preventDefault();
      if (busy) travelTo(overview());
      else go();
    }
  });

  // --- Arranque ----------------------------------------------------------------------------------
  resize();
  clear();
  progress.textContent = labels.ariaStart;
  stage.setAttribute('role', 'button');
  stage.setAttribute('tabindex', '0');
  stage.setAttribute('aria-label', stage.dataset.action ?? '');
  stage.setAttribute('aria-describedby', 'scene-desc scene-help');
  root.setAttribute('data-ready', '');
  unpend();
  requestAnimationFrame(frame);

  // Primer dibujo: lo inicia el visitante o, si no pulsa, empieza solo a los 5 s de ver al menos media maqueta.
  const first = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      first.disconnect();
      setTimeout(() => {
        if (!root.hasAttribute('data-started')) draw();
      }, SCENE_MOTION.autoDelay);
    },
    { threshold: 0.5 },
  );
  first.observe(stage);

  if (import.meta.env.DEV) {
    // Ganchos de prueba en desarrollo: estado de cámara y dibujo.
    (window as unknown as Record<string, unknown>).__zaragoza = {
      view,
      goal,
      setGoal,
      go,
      draw,
      drawn: () => strokes.map((s) => s.line.geometry.instanceCount / s.segs),
      parts: () => PARTS.map((_, pi) => strokes.filter((s) => s.part === pi).every((s) => s.line.geometry.instanceCount === s.segs)),
      busy: () => busy,
    };
  }
}

document.querySelectorAll<HTMLElement>('[data-scene]').forEach((root) => {
  void setup(root);
});
