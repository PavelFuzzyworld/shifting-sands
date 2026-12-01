// Q834: a terrain chunk = the engine's HeightMap plus a SKIRT: a strip hanging SKIRT_DEPTH m below the chunk's four edges, in the edge's colour and normals, in the same mesh (so it is rebuilt with it and costs no extra draw).
// Two neighbouring chunks meshed at different sand times (the dunes drift and the re-mesh takes the chunks a few a frame) can differ by a few cm along their shared edge; without a skirt the sky shows through that crack
// as a thin bright line (Pavel 2026-11-30, at dusk). With one, the crack shows the ground's own colour instead. The ring and triangles are src/sim/sandMesh.ts (pure, tested).
import { HeightMap, vec2, vec3, type Mesh } from 'littlejsengine'
import { SKIRT_DEPTH, skirtIndices, skirtRing } from '../sim/sandMesh.ts'

export class GroundChunk extends HeightMap {
  buildMesh(smooth?: boolean): Mesh {
    const mesh = super.buildMesh(smooth)
    const n = this.columns, ring = skirtRing(n), p = this.pos3D, size = this.mapSize, colors = this.colors, pts = [], nrm = [], uvs = [], cols = []
    for (const [r, c] of ring) {
      const lx = (c / (n - 1) - 0.5) * size.x, lz = (r / (n - 1) - 0.5) * size.y, y = this.heights[r]![c]! * this.height
      const nm = this.getNormal(lx + p.x, lz + p.z), col = colors ? colors[r]![c]! : undefined, uv = vec2(c / (n - 1), r / (n - 1))
      for (const dy of [0, -SKIRT_DEPTH]) { pts.push(vec3(lx, y + dy, lz)); nrm.push(nm); uvs.push(uv); if (col) cols.push(col) }
    }
    mesh.addTriangles(pts, skirtIndices(ring.length), nrm, uvs, cols.length ? cols : undefined)
    return mesh
  }
}
