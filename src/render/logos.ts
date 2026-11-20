// Sail logos (Q366), drawn: one atlas of the white Kenney icons (src/sim/logos.ts LOGO_ICONS, each with a dark rim so a pale colour still reads on a cream sail),
// tinted with the logo's colour. The player's ship (ship-medium) gets a decal on each face of both sails, bent to the sail's belly and parented to the sail
// part, so it follows the bracing and the flutter (src/render/shipView.ts). The fleet's sail boats (water/boat-sail-a) get one decal per side of their sail,
// drawn as two instanced sets that copy the hull's transform, each instance with its own icon (uv rect) and colour. Decals are opaque and alpha cut (the 3D pass
// drops texels under half alpha), so they need no sorting and shade like the sail under them.
import type { EngineObject3D as EngineObject3DType, GLTFObject, InstancedMesh3D as InstancedMesh3DType, Vector3 } from 'littlejsengine'
import { Color, EngineObject3D, InstancedMesh3D, Mesh, TextureInfo, TileInfo, buildMatrix, vec2, vec3 } from 'littlejsengine'
import { SKIFF_MAIN, SKIFF_MAST_Z, rigMatrix } from './sailRig.ts'
import { LOGO_COLOURS, LOGO_ICONS, type Logo } from '../sim/logos.ts'
import { MODEL_FOOTPRINTS } from '../sim/modelFootprints.ts'

const CELL = 128, COLS = 8
const ROWS = Math.ceil(LOGO_ICONS.length / COLS)
/** How far (px) the dark rim reaches past the icon. */
const RIM = 5

export interface LogoAtlas {
  texture: TextureInfo
  /** The icon's tile (for 2D drawing: the map, the menu preview). */
  tile(icon: number): TileInfo
  /** The icon's uv rect in the atlas (x, y, w, h; 0..1). */
  uv(icon: number): readonly [number, number, number, number]
}

export const logoColor = (colour: number, a = 1): Color => { const c = LOGO_COLOURS[colour]?.rgb ?? [1, 1, 1]; return new Color(c[0], c[1], c[2], a) }

const loadImage = (src: string): Promise<HTMLImageElement | undefined> => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(undefined); i.src = src })

/** Loads the icons and builds the atlas (a missing icon leaves its cell empty: that logo then draws nothing). */
export async function loadLogoAtlas(base: string): Promise<LogoAtlas> {
  const images = await Promise.all(LOGO_ICONS.map((ic) => loadImage(`${base}assets/logos/${ic.id}.png`)))
  const c = document.createElement('canvas')
  c.width = COLS * CELL; c.height = ROWS * CELL
  const g = c.getContext('2d')!
  // A scratch cell for the rim: the icon's silhouette in black, stamped round a circle under the white icon.
  const s = document.createElement('canvas')
  s.width = s.height = CELL
  const sg = s.getContext('2d')!
  const fit = CELL - 2 * RIM - 4
  images.forEach((img, i) => {
    if (!img) return
    const k = Math.min(fit / img.width, fit / img.height), w = img.width * k, h = img.height * k, ox = (CELL - w) / 2, oy = (CELL - h) / 2
    sg.globalCompositeOperation = 'source-over'
    sg.clearRect(0, 0, CELL, CELL)
    sg.drawImage(img, ox, oy, w, h)
    sg.globalCompositeOperation = 'source-in'
    sg.fillStyle = '#000'
    sg.fillRect(0, 0, CELL, CELL)
    const x = (i % COLS) * CELL, y = Math.floor(i / COLS) * CELL
    for (let a = 0; a < 16; a++) g.drawImage(s, x + Math.cos(a * Math.PI / 8) * RIM, y + Math.sin(a * Math.PI / 8) * RIM)
    g.drawImage(img, x + ox, y + oy, w, h)
  })
  const texture = new TextureInfo(c, true, false, false)
  const tiles = LOGO_ICONS.map((_, i) => new TileInfo(vec2((i % COLS) * CELL, Math.floor(i / COLS) * CELL), vec2(CELL, CELL), texture))
  const uvs = LOGO_ICONS.map((_, i) => [(i % COLS) / COLS, Math.floor(i / COLS) / ROWS, 1 / COLS, 1 / ROWS] as const)
  return { texture, tile: (i) => tiles[i] ?? tiles[0]!, uv: (i) => uvs[i] ?? uvs[0]! }
}

/** A decal: a grid whose vertex (u, v) (u to the viewer's right, v down, both 0..1) is at `at(u, v)`; faces the viewer (counter clockwise seen from the front). */
function decalMesh(at: (u: number, v: number) => Vector3, nu: number, nv: number): Mesh {
  const pts: Vector3[] = [], uvs = [], idx: number[] = []
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { pts.push(at(i / nu, j / nv)); uvs.push(vec2(i / nu, j / nv)) }
  const row = nu + 1
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const tl = j * row + i, tr = tl + 1, bl = tl + row, br = bl + 1
    idx.push(tl, bl, br, tl, br, tr)
  }
  return new Mesh().addTriangles(pts, idx, undefined, uvs).computeNormals(true)
}

/** z of a sail face at height y (piecewise linear through [y, z] points, flat beyond the ends). */
const profile = (pts: readonly (readonly [number, number])[], y: number): number => {
  if (y <= pts[0]![0]) return pts[0]![1]
  for (let i = 1; i < pts.length; i++) { const [y0, z0] = pts[i - 1]!, [y1, z1] = pts[i]!; if (y <= y1) return z0 + (z1 - z0) * (y - y0) / (y1 - y0) }
  return pts[pts.length - 1]![1]
}

/** The square sails of the ship models (ship-small has sail-a, ship-medium and -large sail-a and sail-b), in model space (the glTF node's translation added to the vertices read from the file): the canvas is flat across x and bellies
 *  toward the bow (+z); `aft`/`fore` are its two faces as [y, z] points, `y` its centre height and `size` the logo's side (m). The sail's own translation (ty, tz) comes from the model's node (src/sim/modelFootprints.ts): the sails are the same shape on every ship. */
const SHIP_SAILS: Record<string, { aft: [number, number][]; fore: [number, number][]; y: number; size: number }> = {
  'sail-a': { aft: [[0.39, 0.09], [1.39, 0.58], [2.36, 0.74], [3.34, 0.58], [4.33, 0.09]], fore: [[0.33, 0.22], [1.3, 0.91], [2.36, 1.07], [3.42, 0.91], [4.1, 0.21]], y: 2.36, size: 2.6 },
  'sail-b': { aft: [[0.37, 0.12], [1.1, 0.49], [1.81, 0.61], [2.52, 0.49], [3.25, 0.12]], fore: [[0.55, 0.21], [1.04, 0.74], [1.81, 0.86], [2.59, 0.74], [3.08, 0.21]], y: 1.81, size: 2.0 },
}
/** The gap (m) between a decal and the canvas. */
const LIFT = 0.04

export interface PlayerLogoView { set(l: Logo): void }

/** Decals on both faces of the player's sails (one on ship-small, two on the others), children of the sail parts; `model` = which ship model it is (Q497 tiers). */
export function attachPlayerLogo(ship: GLTFObject, atlas: LogoAtlas, l: Logo, model = 'ship-medium'): PlayerLogoView {
  const decals: EngineObject3DType[] = []
  const nodes = MODEL_FOOTPRINTS[model]?.nodes ?? []
  ship.model.parts.forEach((p, i) => {
    const sail = SHIP_SAILS[p.name], t = nodes.find((n) => n.name === p.name)?.t
    if (!sail || !t) return
    const s = { ...sail, ty: t[1]!, tz: t[2]! }
    const part = ship.parts[i] as EngineObject3DType
    const h = s.size, half = h / 2
    // Seen from astern (viewer at -z, facing +z) the viewer's right is -x; from ahead it is +x.
    const aft = decalMesh((u, v) => { const yl = s.y + half - v * h; return vec3(half - u * h, s.ty + yl, s.tz + profile(s.aft, yl) - LIFT) }, 6, 12)
    const fore = decalMesh((u, v) => { const yl = s.y + half - v * h; return vec3(u * h - half, s.ty + yl, s.tz + profile(s.fore, yl) + LIFT) }, 6, 12)
    for (const m of [aft, fore]) {
      const d = new EngineObject3D(vec3(), m, atlas.tile(l.icon), logoColor(l.colour))
      part.addChild(d)
      d.pos3D = vec3()
      decals.push(d)
    }
  })
  // A hidden decal (the sand ship hidden while the player sails the dinghy or the sailboat: showDeep in main.ts takes its mesh away) must not get a tile back:
  // a tile without a mesh draws as a flat square at the sail part's origin, low by the hull. main.ts calls set() again once the ship is shown.
  return { set(n) { for (const d of decals) { d.color = logoColor(n.colour); if (d.mesh) d.tileInfo = atlas.tile(n.icon) } } }
}

/** water/boat-sail-a's sail (model space, normalised like the catalog mesh): a fore-and-aft canvas at x = +-0.09, round the mast at z = SKIFF_MAST_Z (0.475); the logo sits on the main, aft of the mast. */
const SKIFF_SAIL = { x: 0.09 + LIFT, y: 2.72, z: -0.105, size: 0.75 }

/** One fleet sail boat to mark: its pose (as the hull draws it) and its logo. */
export interface FleetLogoItem { x: number; y: number; z: number; pitch: number; heading: number; roll: number; scale: number; logo: Logo; /** The angle its sails are turned to (Q416, src/render/sailRig.ts). */ sail: number }

export interface FleetLogoView {
  update(items: readonly FleetLogoItem[]): void
  destroy(): void
}

const matTmp = buildMatrix(vec3())

/** The fleet's sail boats' logos: a port and a starboard set, each instance placed exactly like the boat's main sail (src/render/sailRig.ts rigMatrix: the decal is built
 *  in model space less the mast's z, so it swings round the mast with the sail). */
export function buildFleetLogos(atlas: LogoAtlas, capacity: number, radius: number): FleetLogoView {
  const k = SKIFF_SAIL, half = k.size / 2
  // Viewer to port (+x, facing -x): right is -z. To starboard (-x, facing +x): right is +z.
  const port = decalMesh((u, v) => vec3(k.x, k.y + half - v * k.size, k.z - SKIFF_MAST_Z + half - u * k.size), 1, 1)
  const star = decalMesh((u, v) => vec3(-k.x, k.y + half - v * k.size, k.z - SKIFF_MAST_Z - half + u * k.size), 1, 1)
  let cap = Math.max(8, capacity)
  const make = (m: Mesh): InstancedMesh3DType => { const s: InstancedMesh3DType = new InstancedMesh3D(m, cap, atlas.texture); s.radius = radius; s.count = 0; return s }
  let sets = [make(port), make(star)]
  return {
    update(items) {
      if (items.length > cap) { cap = items.length * 2; for (const s of sets) s.destroy(); sets = [make(port), make(star)] }
      items.forEach((it, i) => {
        rigMatrix(it, it.scale, SKIFF_MAIN, it.sail, matTmp)
        const [ux, uy, uw, uh] = atlas.uv(it.logo.icon), rgb = LOGO_COLOURS[it.logo.colour]?.rgb ?? [1, 1, 1], c = [Math.fround(rgb[0]), Math.fround(rgb[1]), Math.fround(rgb[2])] as const
        for (const s of sets) {
          s.setMatrixAt(i, matTmp)
          const d = s.colorData, o = i * 8
          if (d[o] !== c[0] || d[o + 1] !== c[1] || d[o + 2] !== c[2] || d[o + 4] !== Math.fround(ux) || d[o + 5] !== Math.fround(uy)) {
            d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 1; d[o + 4] = ux; d[o + 5] = uy; d[o + 6] = uw; d[o + 7] = uh
            s.markColorDirty(i)
          }
        }
      })
      for (const s of sets) s.count = items.length
    },
    destroy() { for (const s of sets) s.destroy() },
  }
}
