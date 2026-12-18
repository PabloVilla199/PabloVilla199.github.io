/**
 * «Zaragoza, trazo a trazo» en 3D: maqueta lineal original y simplificada.
 * Ejes: X a lo largo del Ebro (oeste → este), Z de orilla a orilla (sur negativo, norte positivo), Y hacia arriba.
 *  - Ebro: franja de agua entre dos orillas (z = ±BANK), con ondas en el agua.
 *  - Puente de Piedra: cruza el río de la orilla norte a la sur (a lo largo de Z); siete arcos por cara,
 *    pretil, farolas sobre los pilares y un león sobre el pedestal de cada esquina.
 *  - Pilar: en la orilla sur, cerca del puente: cuerpo con cornisa y ventanas, cuatro torres que arrancan del
 *    suelo en cada esquina (cuerpo, campanario, octógono y chapitel) y once cúpulas (la central, la mayor).
 * Además de las líneas hay volúmenes (SOLIDS: tapan lo que queda detrás), ventanas (WINDOWS), farolas (LAMPS) y
 * destellos en el agua (GLINTS), que se encienden al terminar el dibujo.
 * Cada parte es una lista de polilíneas independientes (no se unen entre sí). Lo usan el visor Three.js
 * (src/scripts/zaragoza-scene.ts) y la versión estática SVG (proyección en ZaragozaScene.astro).
 */
export type Vec3 = readonly [number, number, number];
export type Polyline = Vec3[];
export interface Part {
  id: 'ebro' | 'puente' | 'pilar';
  name: { es: string; en: string };
  /** Duración del trazo de la parte, en ms (se reparte entre sus líneas según su longitud). */
  duration: number;
  tone: 'main' | 'soft' | 'faint';
  lines: Polyline[];
  /** Líneas tenues que se trazan después de las principales (p. ej. ondas del agua). */
  faintLines?: Polyline[];
}

export const BANK = 1.6;
/** Punto de partida del dibujo: el extremo oeste de la orilla norte. */
export const START: Vec3 = [-3.7, 0, BANK];
const RIVER = [START[0], 4.2] as const;
export const SIGNATURE = 'Pablo Villa';

const r = (n: number) => Math.round(n * 1000) / 1000;
const range = (steps: number) => Array.from({ length: steps + 1 }, (_, i) => i / steps);

/** Línea a lo largo de X con una ondulación suave en Z (orillas y ondas del agua). */
const waveX = (x0: number, x1: number, z: number, amp: number, periods: number, y = 0): Polyline =>
  range(64).map((t): Vec3 => [r(x0 + (x1 - x0) * t), y, r(z + amp * Math.sin(t * periods * Math.PI * 2))]);

/** Trazos discontinuos a lo largo de X (ondas del agua): `pieces` tramos con huecos entre ellos. */
const dashesX = (x0: number, x1: number, z: number, pieces: number, amp: number): Polyline[] =>
  Array.from({ length: pieces }, (_, i) => {
    const step = (x1 - x0) / pieces;
    const a = x0 + step * i;
    return range(8).map((t): Vec3 => [r(a + step * 0.62 * t), 0, r(z + amp * Math.sin(t * Math.PI * 2))]);
  });

/** Semielipse en el plano x = const, de z0 a z1, apoyada en y = base. */
const archZ = (x: number, z0: number, z1: number, base: number, rise: number): Polyline =>
  range(16).map((t): Vec3 => {
    const a = Math.PI * t;
    return [x, r(base + rise * Math.sin(a)), r((z0 + z1) / 2 - ((z1 - z0) / 2) * Math.cos(a))];
  });

/**
 * Aristas de una caja, en orden de construcción: rectángulo de base, cuatro verticales (de abajo arriba)
 * y rectángulo superior. Así el trazo «crece» desde la base.
 */
function boxEdges(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Polyline[] {
  const rect = (y: number): Polyline => [
    [x0, y, z0],
    [x1, y, z0],
    [x1, y, z1],
    [x0, y, z1],
    [x0, y, z0],
  ];
  const corners: [number, number][] = [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
  ];
  return [rect(y0), ...corners.map(([x, z]): Polyline => [[x, y0, z], [x, y1, z]]), rect(y1)];
}

/** Volumen opaco: caja, cuerpo de revolución (perfil [radio, altura]) o silueta [z, altura] con grosor en X. */
export type Solid =
  | { kind: 'box'; x: [number, number]; y: [number, number]; z: [number, number] }
  | { kind: 'lathe'; cx: number; cz: number; profile: [number, number][]; sides: number }
  | { kind: 'slab'; x: [number, number]; shape: [number, number][] };
export const SOLIDS: Solid[] = [];
/** Ventanas con arco: contorno cerrado de WINDOW_POINTS vértices; se iluminan al final. */
export const WINDOWS: Polyline[] = [];
const ARCH_STEPS = 6;
export const WINDOW_POINTS = ARCH_STEPS + 3;

const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Polyline[] => {
  SOLIDS.push({ kind: 'box', x: [x0, x1], y: [y0, y1], z: [z0, z1] });
  return boxEdges(x0, x1, y0, y1, z0, z1);
};

/** Ventana sobre una pared: centro de la base, ángulo de la normal (0 = +X, 90° = +Z), ancho y alto. */
function archWindow(x: number, z: number, normal: number, y: number, w: number, h: number): void {
  const [nx, nz] = [Math.cos(normal), Math.sin(normal)];
  const at = (u: number, v: number): Vec3 => [r(x + nx * 0.012 - nz * u), r(y + v), r(z + nz * 0.012 + nx * u)];
  const side = h - w / 2;
  WINDOWS.push([
    at(-w / 2, 0),
    at(w / 2, 0),
    ...range(ARCH_STEPS).map((t) => at((w / 2) * Math.cos(Math.PI * t), side + (w / 2) * Math.sin(Math.PI * t))),
  ]);
}

/** Los nervios van girados 22,5°, así que las caras (y sus ventanas) miran a los ejes y a las diagonales. */
const RIB = Math.PI / 8;

/** Cuerpo de revolución: anillos en las alturas indicadas y `ribs` nervios completos (suben, cruzan y bajan). */
function revolve(cx: number, cz: number, profile: [number, number][], sides: number, rings: number[], ribs: number): Polyline[] {
  SOLIDS.push({ kind: 'lathe', cx, cz, profile, sides });
  const at = (radius: number, y: number, a: number): Vec3 => [r(cx + radius * Math.cos(a)), r(y), r(cz + radius * Math.sin(a))];
  return [
    ...rings.map((i) => range(sides).map((t) => at(profile[i][0], profile[i][1], RIB + t * Math.PI * 2))),
    ...Array.from({ length: ribs }, (_, k): Polyline => {
      const a = RIB + (Math.PI * k) / ribs;
      return [...profile.map(([d, y]) => at(d, y, a)), ...[...profile].reverse().map(([d, y]) => at(d, y, a + Math.PI))];
    }),
  ];
}

/**
 * Torre del Pilar: arranca del suelo encajada en una esquina del edificio (`sx`, `sz` = hacia dónde crece desde la
 * esquina). De abajo arriba: cuerpo cuadrado, cornisa, campanario, octógono, chapitel bulboso y aguja.
 */
function tower(cornerX: number, cornerZ: number, sx: 1 | -1, sz: 1 | -1) {
  const W = 0.46;
  const cx = r(cornerX + (sx * W) / 2);
  const cz = r(cornerZ + (sz * W) / 2);
  const square = (half: number, y0: number, y1: number) => box(r(cx - half), r(cx + half), y0, y1, r(cz - half), r(cz + half));
  const faces = [0, 1, 2, 3].map((k) => (k * Math.PI) / 2);
  const onFaces = (dist: number, y: number, w: number, h: number) =>
    faces.forEach((a) => archWindow(cx + dist * Math.cos(a), cz + dist * Math.sin(a), a, y, w, h));
  onFaces(W / 2, 0.84, 0.1, 0.2);
  onFaces(0.18, 1.2, 0.14, 0.24);
  onFaces(0.15 * Math.cos(RIB), 1.56, 0.06, 0.14);
  const lines: Polyline[] = [
    ...square(W / 2, 0, 1.1),
    ...square(W / 2 + 0.03, 1.1, 1.15).slice(-1),
    ...square(0.18, 1.15, 1.5).slice(1),
    ...revolve(cx, cz, [[0.15, 1.5], [0.15, 1.76], [0.18, 1.8], [0.16, 1.9], [0.08, 1.99], [0.06, 2.08], [0, 2.14]], 8, [1], 4),
    [[cx, 2.14, cz], [cx, 2.34, cz]],
  ];
  return { x: cx, z: cz, lines };
}

/** Cúpula: tambor, casquete con nervios y, si procede, linterna y cruz. */
function dome(cx: number, cz: number, base: number, radius: number, height: number, drum: number, ribs: number, lantern = 0): Polyline[] {
  const top = base + drum;
  const cap = range(8).map((t): [number, number] => [r(radius * Math.cos((t * Math.PI) / 2)), r(top + height * Math.sin((t * Math.PI) / 2))]);
  const lines = revolve(cx, cz, [[radius, base], ...cap], 32, [0, 1], ribs);
  if (lantern) {
    const w = radius * 0.2;
    const y = top + height - 0.02;
    lines.push(
      ...revolve(cx, cz, [[w, y], [w, r(y + lantern * 0.5)], [w * 0.7, r(y + lantern * 0.68)], [0, r(y + lantern * 0.8)]], 8, [1], 2),
      [[cx, r(y + lantern * 0.8), cz], [cx, r(y + lantern * 1.25), cz]],
    );
  }
  return lines;
}

// --- Puente de Piedra ------------------------------------------------------------------------
const BRIDGE_X = -2.1;
const BRIDGE_W = 0.6;
const DECK = { road: 0.5, top: 0.6, reach: 2.2 };
const faces = [BRIDGE_X - BRIDGE_W / 2, BRIDGE_X + BRIDGE_W / 2].map(r);
const ARCHES = 7;
const PIER = 0.07;
const archWidth = (2 * BANK) / ARCHES;
const arches = Array.from({ length: ARCHES }, (_, i) => ({
  z0: r(-BANK + archWidth * i + PIER / 2),
  z1: r(-BANK + archWidth * (i + 1) - PIER / 2),
  // el arco central es algo más alto, como en el puente real
  rise: r(0.42 - 0.02 * Math.abs(i - (ARCHES - 1) / 2)),
}));
SOLIDS.push({
  kind: 'slab',
  x: [faces[0], faces[1]],
  shape: [
    [-DECK.reach, DECK.top],
    [-DECK.reach, 0],
    ...arches.flatMap((a) => archZ(0, a.z0, a.z1, 0, a.rise).map(([, y, z]): [number, number] => [z, y])),
    [DECK.reach, 0],
    [DECK.reach, DECK.top],
  ],
});

/** Farolas sobre los pilares alternos, en los dos pretiles. */
export const LAMPS: Vec3[] = faces.flatMap((x) =>
  [0, 2, 4, 6].map((i): Vec3 => [x, 0.86, r(-BANK + archWidth * (i + 0.5))]),
);
const PEDESTAL = { x: 0.09, z: 0.25, top: 0.74 };

type Profile = [number, number][];
/** León en pie sobre su pedestal, mirando hacia fuera del puente (`dir` = sentido en Z). Perfiles en [largo, alto]. */
function lion(x: number, z: number, dir: 1 | -1): Polyline[] {
  const K = 1.25;
  const lines: Polyline[] = [];
  /** Pieza con grosor: volumen + contorno en las caras `outline` + aristas que unen ambas caras. */
  const piece = (profile: Profile, x0: number, x1: number, outline: number[], edges: number[] = []) => {
    const shape = profile.map(([u, v]): [number, number] => [r(z + dir * (u + 0.01) * K), r(PEDESTAL.top + v * K)]);
    const at = (side: number, i: number): Vec3 => [r(x + side * K), shape[i][1], shape[i][0]];
    SOLIDS.push({ kind: 'slab', x: [r(x + x0 * K), r(x + x1 * K)], shape });
    outline.forEach((side) => lines.push([...shape.map((_, i) => at(side, i)), at(side, 0)]));
    edges.forEach((i) => lines.push([at(x0, i), at(x1, i)]));
  };
  const shift = (profile: Profile, du: number) => profile.map(([u, v]): [number, number] => [u + du, v]);
  const hind: Profile = [[-0.18, 0.18], [-0.11, 0.16], [-0.115, 0.1], [-0.145, 0.06], [-0.14, 0.02], [-0.11, 0.015], [-0.11, 0], [-0.165, 0], [-0.17, 0.05], [-0.175, 0.1]];
  const fore: Profile = [[0.045, 0.16], [0.105, 0.16], [0.1, 0.08], [0.095, 0.02], [0.125, 0.015], [0.125, 0], [0.07, 0], [0.065, 0.07]];
  // torso, con el lomo algo hundido
  piece([[-0.17, 0.12], [-0.06, 0.125], [0.07, 0.1], [0.12, 0.14], [0.1, 0.24], [0.02, 0.225], [-0.08, 0.215], [-0.145, 0.222], [-0.182, 0.195], [-0.185, 0.15]], -0.035, 0.035, [-0.035, 0.035], [7, 8]);
  // patas: las de cada lado van a distinto paso
  for (const side of [-1, 1] as const) {
    const [a, b] = side < 0 ? [-0.05, -0.015] : [0.015, 0.05];
    piece(shift(hind, side * 0.022), a, b, [side * 0.05]);
    piece(shift(fore, side * -0.03), a, b, [side * 0.05]);
  }
  // melena: más ancha que el cuerpo, con mechones en punta
  piece([[0.16, 0.315], [0.115, 0.335], [0.085, 0.315], [0.05, 0.31], [0.045, 0.27], [0.02, 0.245], [0.045, 0.205], [0.045, 0.165], [0.085, 0.155], [0.115, 0.125], [0.145, 0.155], [0.17, 0.18]], -0.06, 0.06, [-0.06, 0.06], [0, 1, 3, 5]);
  // cabeza: frente, hocico y mentón
  piece([[0.15, 0.3], [0.185, 0.29], [0.2, 0.258], [0.24, 0.245], [0.245, 0.215], [0.22, 0.195], [0.165, 0.185]], -0.032, 0.032, [-0.032, 0.032], [1, 2, 3, 4, 5]);
  // cola, con su borla
  const tail: Profile = [[-0.182, 0.195], [-0.215, 0.195], [-0.238, 0.16], [-0.238, 0.11], [-0.225, 0.08], [-0.242, 0.05], [-0.215, 0.045], [-0.225, 0.08]];
  lines.push(tail.map(([u, v]): Vec3 => [x, r(PEDESTAL.top + v * K), r(z + dir * (u + 0.01) * K)]));
  return lines;
}
const bridgeLines: Polyline[] = [
  // pretil y calzada: cruzan de orilla a orilla
  ...faces.flatMap((x): Polyline[] => [
    [[x, DECK.top, -DECK.reach], [x, DECK.top, DECK.reach]],
    [[x, DECK.road, -DECK.reach], [x, DECK.road, DECK.reach]],
  ]),
  // cabezas del tablero sobre cada orilla
  ...[-DECK.reach, DECK.reach].map((z): Polyline => [
    [faces[0], 0, z],
    [faces[0], DECK.top, z],
    [faces[1], DECK.top, z],
    [faces[1], 0, z],
  ]),
  // arcos en ambas caras, apoyados en el agua
  ...faces.flatMap((x) => arches.map((a) => archZ(x, a.z0, a.z1, 0, a.rise))),
  // un pedestal con su león en cada esquina
  ...faces.flatMap((x) =>
    ([-1, 1] as const).flatMap((dir) => [
      ...box(r(x - PEDESTAL.x), r(x + PEDESTAL.x), 0, PEDESTAL.top, r(dir * DECK.reach - PEDESTAL.z), r(dir * DECK.reach + PEDESTAL.z)).slice(1),
      ...lion(x, dir * DECK.reach, dir),
    ]),
  ),
  // farolas
  ...LAMPS.map(([x, y, z]): Polyline => [[x, DECK.top, z], [x, y, z]]),
];

// --- Basílica del Pilar (orilla sur, cerca del puente) -------------------------------------------
const PILAR = { x0: -0.9, x1: 3.5, z0: -4.1, z1: -2.2, height: 0.72 };
const pcx = r((PILAR.x0 + PILAR.x1) / 2);
const pcz = r((PILAR.z0 + PILAR.z1) / 2);
// Cada torre crece hacia el interior desde su esquina: [x, z, sentido x, sentido z, azimut de su vista de cerca].
const pilarCorners: [number, number, 1 | -1, 1 | -1, number][] = [
  [PILAR.x0, PILAR.z1, 1, -1, -30],
  [PILAR.x1, PILAR.z1, -1, -1, 38],
  [PILAR.x1, PILAR.z0, -1, 1, 142],
  [PILAR.x0, PILAR.z0, 1, 1, 218],
];
// Ventanas de las cuatro fachadas, entre las torres
for (let i = -4; i <= 4; i++) {
  archWindow(pcx + i * 0.37, PILAR.z1, Math.PI / 2, 0.2, 0.13, 0.32);
  archWindow(pcx + i * 0.37, PILAR.z0, -Math.PI / 2, 0.2, 0.13, 0.32);
}
for (let i = -1; i <= 1; i++) {
  archWindow(PILAR.x0, pcz + i * 0.3, Math.PI, 0.2, 0.13, 0.32);
  archWindow(PILAR.x1, pcz + i * 0.3, 0, 0.2, 0.13, 0.32);
}
const NAVE = { x: 1.5, z: 0.34, top: 0.9 };
const CENTRAL = { radius: 0.42, drum: 0.24, height: 0.44 };
for (let k = 0; k < 8; k++) {
  const a = (k * Math.PI) / 4;
  const d = CENTRAL.radius;
  archWindow(pcx + d * Math.cos(a), pcz + d * Math.sin(a), a, NAVE.top + 0.05, 0.09, 0.15);
}
/** Las cuatro torres, de la orilla hacia atrás: cada una presenta un proyecto. */
export const TOWERS = pilarCorners.map(([x, z, sx, sz, azimuth]) => ({ ...tower(x, z, sx, sz), azimuth }));
const pilarLines: Polyline[] = [
  ...box(PILAR.x0, PILAR.x1, 0, PILAR.height, PILAR.z0, PILAR.z1),
  // cornisa
  [
    [PILAR.x0, 0.64, PILAR.z0],
    [PILAR.x1, 0.64, PILAR.z0],
    [PILAR.x1, 0.64, PILAR.z1],
    [PILAR.x0, 0.64, PILAR.z1],
    [PILAR.x0, 0.64, PILAR.z0],
  ],
  ...TOWERS.flatMap((t) => t.lines),
  // nave central elevada, base de las tres cúpulas mayores
  ...box(r(pcx - NAVE.x), r(pcx + NAVE.x), PILAR.height, NAVE.top, r(pcz - NAVE.z), r(pcz + NAVE.z)).slice(1),
  // once cúpulas: ocho menores alrededor, dos medianas y la central
  ...[-1.36, -0.5, 0.5, 1.36].flatMap((dx) => [-0.6, 0.6].flatMap((dz) => dome(r(pcx + dx), r(pcz + dz), PILAR.height, 0.15, 0.15, 0.07, 2))),
  ...[-1, 1].flatMap((dx) => dome(r(pcx + dx), pcz, NAVE.top, 0.25, 0.25, 0.1, 4, 0.16)),
  ...dome(pcx, pcz, NAVE.top, CENTRAL.radius, CENTRAL.height, CENTRAL.drum, 4, 0.34),
];

/** Destellos en el agua, bajo las farolas y delante del Pilar: trazos cortos y sueltos, más estrechos al alejarse. */
export const GLINTS: Polyline[] = [
  ...LAMPS.flatMap(([x, , z], i) =>
    [0, 1, 2].map((k): [number, number, number] => [x + (i < 4 ? -1 : 1) * (0.16 + 0.2 * k), z + 0.05 * (k % 2 ? 1 : -1), 0.13 - 0.03 * k]),
  ),
  ...Array.from({ length: 22 }, (_, i): [number, number, number] => {
    const row = i % 4;
    return [pcx - 1.95 + ((i * 1.7) % 3.9), -BANK + 0.22 + row * 0.24 + 0.05 * Math.sin(i * 2.3), 0.16 - 0.025 * row];
  }),
].map(([x, z, half]): Polyline => [[r(x - half), 0.005, r(z)], [r(x + half), 0.005, r(z)]]);

export const PARTS: Part[] = [
  {
    id: 'ebro',
    name: { es: 'Ebro', en: 'Ebro' },
    duration: 600,
    tone: 'main',
    lines: [
      // orillas: muelle de doble línea a cada lado de la franja de agua
      waveX(RIVER[0], RIVER[1], BANK, 0.02, 1.5),
      waveX(RIVER[0], RIVER[1], BANK + 0.16, 0.02, 1.5),
      waveX(RIVER[0], RIVER[1], -BANK, 0.02, 1.8),
      waveX(RIVER[0], RIVER[1], -BANK - 0.16, 0.02, 1.8),
    ],
    // ondas del agua, discontinuas y tenues
    faintLines: [...dashesX(-3.5, 4.1, 0.85, 6, 0.05), ...dashesX(-3.2, 4.2, 0, 7, 0.05), ...dashesX(-3.6, 3.9, -0.85, 6, 0.05)],
  },
  { id: 'puente', name: { es: 'Puente de Piedra', en: 'Stone Bridge' }, duration: 1100, tone: 'main', lines: bridgeLines },
  { id: 'pilar', name: { es: 'Pilar', en: 'Pilar' }, duration: 2000, tone: 'main', lines: pilarLines, faintLines: WINDOWS.map((w) => [...w, w[0]]) },
];

/** Encuadre inicial (tres cuartos desde la orilla norte): ángulos en grados, distancia y punto de mira. */
export const VIEW = {
  azimuth: 48,
  polar: 60,
  distance: 14.2,
  target: [0.6, 0.2, -1.1] as Vec3,
  minPolar: 18,
  maxPolar: 76,
};

/** Encuadre de cámara: ángulos en grados, distancia y punto de mira. */
export interface Shot {
  azimuth: number;
  polar: number;
  distance: number;
  target: Vec3;
}
/** Vistas de cerca. Desde una torre se abre la ventana de su proyecto. */
export const CLOSEUPS: { bridge: Shot; pilar: Shot; towers: Shot[] } = {
  bridge: { azimuth: 50, polar: 74, distance: 6.6, target: [BRIDGE_X, 0.45, 0.5] },
  pilar: { azimuth: 32, polar: 64, distance: 9, target: [pcx, 0.85, pcz] },
  towers: TOWERS.map(({ x, z, azimuth }) => ({ azimuth, polar: 72, distance: 5.4, target: [x, 1.1, z] })),
};

/** Zonas que responden al puntero, algo mayores que el dibujo: [x0, x1], [y0, y1], [z0, z1]. */
type Area = { x: [number, number]; y: [number, number]; z: [number, number] };
export const AREAS: { bridge: Area[]; pilar: Area[]; towers: Area[] } = {
  bridge: [{ x: [faces[0] - 0.1, faces[1] + 0.1], y: [0, 1.1], z: [-DECK.reach - 0.2, DECK.reach + 0.2] }],
  pilar: [
    { x: [PILAR.x0, PILAR.x1], y: [0, 1.2], z: [PILAR.z0, PILAR.z1] },
    { x: [pcx - 0.45, pcx + 0.45], y: [1, 2], z: [pcz - 0.45, pcz + 0.45] },
  ],
  towers: TOWERS.map(({ x, z }) => ({ x: [x - 0.3, x + 0.3], y: [0, 2.4], z: [z - 0.3, z + 0.3] })),
};

/** Proyección ortográfica para el SVG estático (mismo encuadre que la vista inicial). Devuelve [x, y] de pantalla. */
export function project([x, y, z]: Vec3, azimuthDeg = VIEW.azimuth, polarDeg = VIEW.polar): [number, number] {
  const az = (azimuthDeg * Math.PI) / 180;
  const el = Math.PI / 2 - (polarDeg * Math.PI) / 180;
  const tx = x - VIEW.target[0];
  const ty = y - VIEW.target[1];
  const tz = z - VIEW.target[2];
  const sx = tx * Math.cos(az) - tz * Math.sin(az);
  const depth = tx * Math.sin(az) + tz * Math.cos(az);
  const sy = ty * Math.cos(el) - depth * Math.sin(el);
  return [r(sx), r(-sy)];
}

/** ¿Está el punto dentro de algún volumen? (solo para ocultar líneas en la versión estática) */
function insideSolid([x, y, z]: Vec3): boolean {
  return SOLIDS.some((s) => {
    if (s.kind === 'lathe') {
      const d = Math.hypot(x - s.cx, z - s.cz);
      return s.profile.some(([r1, y1], i) => {
        if (!i) return false;
        const [r0, y0] = s.profile[i - 1];
        return y >= y0 && y <= y1 && y1 > y0 && d < r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
      });
    }
    if (x <= s.x[0] || x >= s.x[1]) return false;
    if (s.kind === 'box') return y > s.y[0] && y < s.y[1] && z > s.z[0] && z < s.z[1];
    // punto en polígono (paridad de cruces)
    return s.shape.reduce((inside, [z1, y1], i) => {
      const [z0, y0] = s.shape[(i || s.shape.length) - 1];
      return y0 > y !== y1 > y && z < z0 + ((z1 - z0) * (y - y0)) / (y1 - y0) ? !inside : inside;
    }, false);
  });
}

/** Visible desde el encuadre inicial: ningún volumen entre el punto y la cámara. */
export function isVisible([x, y, z]: Vec3): boolean {
  const az = (VIEW.azimuth * Math.PI) / 180;
  const po = (VIEW.polar * Math.PI) / 180;
  const d: Vec3 = [Math.sin(po) * Math.sin(az), Math.cos(po), Math.sin(po) * Math.cos(az)];
  for (let t = 0.035; t < 5; t += 0.035) if (insideSolid([x + d[0] * t, y + d[1] * t, z + d[2] * t])) return false;
  return true;
}
