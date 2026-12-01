// Q815 follow-up (Pavel 2026-11-30: "it ends up making random spots in focus ... focus on the object in the center of the spyglass"): the spyglass's focus distance is the REAL rendered depth under the crosshair.
// The engine already draws the camera's depth every frame while render3D.depthTexture is on (render3D.cameraDepthTexture, a 24-bit depth texture the post shader reads). At the end of the frame (an engine render plugin, after the post pass, so the engine's own
// state is rebuilt by its next draw) a 1x1 pass samples 9 taps around the screen centre (a plus of 3 px steps), turns each into the distance along the view, takes the SECOND nearest (a single thin thing, a gap or a rope, does not pull the focus) and writes it as
// two bytes into a 1x1 RGBA8 target; readPixels puts that into a pixel pack buffer and a fence says when it can be read WITHOUT stalling the GPU (one read in flight, a frame or three late). The JS easing in src/sim/glassFx.ts then pulls the focus like a focus ring.
// Chosen over a shader ping-pong because the post pass's output is the picture itself (no place to keep a value between frames) and over a plain sync readPixels because that stalls the pipeline (an iPhone's GPU is tile based). Never throws: with no WebGL2 / a failure `centreDepth()` stays undefined.
import { engineAddPlugin, glContext, mainCanvasSize, render3D } from 'littlejsengine'

export interface CentreDepth { /** Metres from the eye along the view; 0 when nothing solid is there. */ dist: number; /** Nothing but sky (the far plane) at the centre. */ sky: boolean }
const MAX = 1024 // (m: the packed distance's range)
let wanted = false, last: CentreDepth | undefined
let gl: WebGL2RenderingContext | undefined, prog: WebGLProgram | undefined, vao: WebGLVertexArrayObject | undefined, fbo: WebGLFramebuffer | undefined, pbo: WebGLBuffer | undefined, fence: WebGLSync | undefined
let broken = false, installed = false
let locDepth: WebGLUniformLocation | null = null, locRange: WebGLUniformLocation | null = null
const bytes = new Uint8Array(4)

/** Installs the end-of-frame plugin (once, in gameInit, after the other plugins). */
export function installCentreDepth(): void {
  if (installed) return
  installed = true
  engineAddPlugin(undefined, step)
}
/** Turns the reading on while the glass needs it (the depth pass and the 1x1 pass cost nothing otherwise); off forgets the last value. */
export function wantCentreDepth(on: boolean): void {
  wanted = on
  if (!on) { last = undefined; if (fence && gl) { try { gl.deleteSync(fence) } catch { /* (context gone) */ } } fence = undefined } // (a read still in flight is discarded: a reopen cannot get a stale value)
}
/** The latest reading (a few frames old), or undefined (not wanted yet, no WebGL2, nothing read so far). */
export const centreDepth = (): CentreDepth | undefined => last
/** What the two bytes (and the sky flag byte) mean; pure, exported for the tests. */
export function unpackDepth(b: ArrayLike<number>): CentreDepth {
  const v = ((b[0]! * 256 + b[1]!) / 65535) * MAX, sky = b[2]! > 127
  return { dist: sky ? 0 : v, sky }
}

const VS = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2. - 1., 0., 1.); }`
const FS = `#version 300 es
precision highp float;
uniform highp sampler2D uDepth;
uniform vec2 uRange;
out vec4 o;
float lin(float d){ d = d * 2. - 1.; float n = uRange.x, f = uRange.y; return f > 0. ? 2. * n * f / (f + n - d * (f - n)) : 2. * n / max(1. - d, 1e-7); }
void main(){
  ivec2 sz = textureSize(uDepth, 0), c = sz / 2;
  const ivec2 O[9] = ivec2[9](ivec2(0), ivec2(3, 0), ivec2(-3, 0), ivec2(0, 3), ivec2(0, -3), ivec2(6, 0), ivec2(-6, 0), ivec2(0, 6), ivec2(0, -6));
  float m1 = 1e9, m2 = 1e9;
  for (int i = 0; i < 9; i++) {
    ivec2 off = O[i];
    float d = lin(texelFetch(uDepth, clamp(c + off, ivec2(0), sz - 1), 0).r);
    if (d < m1) { m2 = m1; m1 = d; } else if (d < m2) m2 = d;
  }
  bool sky = uRange.y > 0. && m2 > uRange.y * .98;
  float x = clamp(m2 / ${MAX}.0, 0., 1.) * 65535., hi = floor(x / 256.);
  o = vec4(hi / 255., (x - hi * 256.) / 255., sky ? 1. : 0., 1.);
}`

function setup(): boolean {
  const g = glContext as WebGL2RenderingContext | undefined
  if (!g || typeof g.createVertexArray !== 'function') return false
  const sh = (t: number, s: string): WebGLShader => { const x = g.createShader(t)!; g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(x) ?? 'shader'); return x }
  const p = g.createProgram()!; g.attachShader(p, sh(g.VERTEX_SHADER, VS)); g.attachShader(p, sh(g.FRAGMENT_SHADER, FS)); g.linkProgram(p)
  if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p) ?? 'link')
  const t = g.createTexture()!; g.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, null)
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST); g.bindTexture(g.TEXTURE_2D, null)
  const f = g.createFramebuffer()!; g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0); g.bindFramebuffer(g.FRAMEBUFFER, null)
  const b = g.createBuffer()!; g.bindBuffer(g.PIXEL_PACK_BUFFER, b); g.bufferData(g.PIXEL_PACK_BUFFER, 4, g.STREAM_READ); g.bindBuffer(g.PIXEL_PACK_BUFFER, null)
  locDepth = g.getUniformLocation(p, 'uDepth'); locRange = g.getUniformLocation(p, 'uRange')
  gl = g; prog = p; vao = g.createVertexArray()!; fbo = f; pbo = b
  return true
}

/** The plugin body: collect a finished read, or start one. */
function step(): void {
  if (!wanted || broken) return
  try {
    if (gl && gl.isContextLost()) { gl = prog = vao = fbo = pbo = fence = undefined; last = undefined; return } // (context lost: drop the dead objects, set up again lazily once it is back)
    if (!gl && glContext && (glContext as WebGL2RenderingContext).isContextLost?.()) return
    if (!gl && !setup()) { broken = true; return }
    const g = gl!, depth = (render3D as unknown as { cameraDepthTexture?: WebGLTexture }).cameraDepthTexture
    if (fence) {
      if (g.clientWaitSync(fence, 0, 0) === g.TIMEOUT_EXPIRED) return // (the last read is not done: wait, never block)
      g.deleteSync(fence); fence = undefined
      g.bindBuffer(g.PIXEL_PACK_BUFFER, pbo!); g.getBufferSubData(g.PIXEL_PACK_BUFFER, 0, bytes); g.bindBuffer(g.PIXEL_PACK_BUFFER, null)
      last = unpackDepth(bytes)
    }
    if (!depth || !render3D.depthTexture) return
    const cam = render3D.camera, dt = g.isEnabled(g.DEPTH_TEST), bl = g.isEnabled(g.BLEND), cf = g.isEnabled(g.CULL_FACE)
    g.bindFramebuffer(g.FRAMEBUFFER, fbo!); g.viewport(0, 0, 1, 1); g.disable(g.DEPTH_TEST); g.disable(g.BLEND); g.disable(g.CULL_FACE)
    g.useProgram(prog!); g.bindVertexArray(vao!)
    g.activeTexture(g.TEXTURE7); g.bindTexture(g.TEXTURE_2D, depth)
    g.uniform1i(locDepth, 7)
    g.uniform2f(locRange, cam?.near || 0.1, !cam || cam.far === Infinity ? 0 : cam.far)
    g.drawArrays(g.TRIANGLES, 0, 3)
    g.bindBuffer(g.PIXEL_PACK_BUFFER, pbo!); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, 0); g.bindBuffer(g.PIXEL_PACK_BUFFER, null)
    fence = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0) ?? undefined
    g.flush()
    g.bindTexture(g.TEXTURE_2D, null); g.activeTexture(g.TEXTURE0)
    if (dt) g.enable(g.DEPTH_TEST); if (bl) g.enable(g.BLEND); if (cf) g.enable(g.CULL_FACE)
    g.bindFramebuffer(g.FRAMEBUFFER, null); g.viewport(0, 0, mainCanvasSize.x, mainCanvasSize.y)
  } catch { broken = true }
}
