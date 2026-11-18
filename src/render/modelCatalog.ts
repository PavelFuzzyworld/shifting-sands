// Loads the Kenney glTF models the game places as props and normalises each one: base on y = 0, centred on x and z (the
// footprints in src/sim/modelFootprints.ts say where its box is, so the sim and the view agree). The SHIP is the exception:
// shipView.ts hard-codes the mast pivots in the model's own space, so the ship model is loaded untouched (loadShipModel).
import type { Color, GLTFModel, Mesh, TextureInfo } from 'littlejsengine'
import { loadGLTF, vec3 } from 'littlejsengine'
import { MODEL_FOOTPRINTS, type ModelFootprint } from '../sim/modelFootprints.ts'

export interface CatalogEntry {
  name: string
  /** All the model's parts as one mesh, tinted with the material colours, normalised. */
  mesh: Mesh
  footprint: ModelFootprint
  /** The texture to draw this model's mesh with: the shared colormap of its own folder (the pirate kit's models share one, the Watercraft Pack's `water/` models another: the two colormaps differ), undefined for the Nature Kit's (no texture, flat material colours). Drawing an untextured mesh WITH a colormap bound would tint it by whatever the colormap holds at its (meaningless) uvs. */
  texture: TextureInfo | undefined
  /** The model's parts (one per glTF primitive, normalised like `mesh`), for a view that moves one of them on its own (the sail boats' sail, src/render/sailRig.ts). */
  parts: readonly { name: string; mesh: Mesh; color: Color }[]
}

export interface Catalog {
  /** The shared colormap texture of the pirate kit's models (the first one found; kept for callers that draw them). Each entry says which texture its own mesh uses (`CatalogEntry.texture`). */
  texture: TextureInfo | undefined
  get(name: string): CatalogEntry
}

const modelUrl = (base: string, name: string): string => `${base}assets/models/${name}.glb`

/** The ship model exactly as stored (not normalised: the rig's pivots are in model space). */
export const loadShipModel = (base: string, name = 'ship-medium'): Promise<GLTFModel> => loadGLTF(modelUrl(base, name))

/** Loads and normalises the named models (in parallel). */
export async function loadCatalog(base: string, names: readonly string[], onLoaded?: (done: number, total: number) => void): Promise<Catalog> {
  const unique = [...new Set(names)]
  let loaded = 0 // (Q372: the loading screen counts the models one by one)
  const models = await Promise.all(unique.map((n) => loadGLTF(modelUrl(base, n)).then((m) => { onLoaded?.(++loaded, unique.length); return m })))
  const entries = new Map<string, CatalogEntry>()
  let texture: TextureInfo | undefined
  const folderTexture = new Map<string, TextureInfo>() // the first texture found in each folder (`water/x` is in `water`, `ship-medium` in ``)
  unique.forEach((name, i) => {
    const fp = MODEL_FOOTPRINTS[name]
    if (!fp) throw new Error(`no footprint for model ${name}: run node --experimental-strip-types --no-warnings tools/measure-models.mjs`)
    const model = models[i]!
    model.transform(vec3(-(fp.min[0] + fp.max[0]) / 2, -fp.min[1], -(fp.min[2] + fp.max[2]) / 2))
    // The textured models of one folder (the pirate kit at the top, the Watercraft Pack in water/) share ONE colormap: use the first instance of the folder so they draw exactly as before; an untextured model (nature-*) gets none.
    const folder = name.includes('/') ? name.slice(0, name.lastIndexOf('/')) : ''
    if (model.textureInfo && !folderTexture.has(folder)) folderTexture.set(folder, model.textureInfo)
    if (model.textureInfo && folder === '') texture ??= model.textureInfo
    entries.set(name, { name, mesh: model.mesh, footprint: fp, texture: model.textureInfo ? folderTexture.get(folder) : undefined, parts: model.parts.map((p) => ({ name: p.name, mesh: p.mesh, color: p.color })) })
  })
  return {
    texture,
    get(name) {
      const e = entries.get(name)
      if (!e) throw new Error(`model ${name} is not in the catalog`)
      return e
    },
  }
}
