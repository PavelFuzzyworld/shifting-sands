// Loads the Kenney glTF models the game places as props and normalises each one: base on y = 0, centred on x and z (the
// footprints in src/sim/modelFootprints.ts say where its box is, so the sim and the view agree). The SHIP is the exception:
// shipView.ts hard-codes the mast pivots in the model's own space, so the ship model is loaded untouched (loadShipModel).
import type { GLTFModel, Mesh, TextureInfo } from 'littlejsengine'
import { loadGLTF, vec3 } from 'littlejsengine'
import { MODEL_FOOTPRINTS, type ModelFootprint } from '../sim/modelFootprints.ts'

export interface CatalogEntry {
  name: string
  /** All the model's parts as one mesh, tinted with the material colours, normalised. */
  mesh: Mesh
  footprint: ModelFootprint
  /** The texture to draw this model's mesh with: the shared colormap for the pirate kit's models, undefined for the Nature Kit's (no texture, flat material colours). Drawing an untextured mesh WITH the colormap bound would tint it by whatever the colormap holds at its (meaningless) uvs. */
  texture: TextureInfo | undefined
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
export async function loadCatalog(base: string, names: readonly string[]): Promise<Catalog> {
  const unique = [...new Set(names)]
  const models = await Promise.all(unique.map((n) => loadGLTF(modelUrl(base, n))))
  const entries = new Map<string, CatalogEntry>()
  let texture: TextureInfo | undefined
  unique.forEach((name, i) => {
    const fp = MODEL_FOOTPRINTS[name]
    if (!fp) throw new Error(`no footprint for model ${name}: run node tools/measure-models.mjs`)
    const model = models[i]!
    model.transform(vec3(-(fp.min[0] + fp.max[0]) / 2, -fp.min[1], -(fp.min[2] + fp.max[2]) / 2))
    // Textured models (the pirate kit) all share ONE colormap: use the first instance so they draw exactly as before; an untextured model (nature-*) gets none.
    if (model.textureInfo) texture ??= model.textureInfo
    entries.set(name, { name, mesh: model.mesh, footprint: fp, texture: model.textureInfo ? texture : undefined })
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
