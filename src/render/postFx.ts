// The one full-screen post pass (LittleJS allows only one PostProcessPlugin): ambient occlusion (Q232), then the bloom the game already had.
// The occlusion is the engine's own '3D Ambient Occlusion' example (KilledByAPixel/LittleJS examples/shorts/render3dAmbientOcclusion.js) with its numbers scaled to our metres: for each pixel
// 16 pairs of depth samples on a spiral; where both of a pair are nearer than the pixel it sits in a crease and is darkened. It reads render3D.depthTexture, which makes the renderer draw the
// depth every frame: both are switched off together (updatePostFx) when the setting says off, and the shader skips its loop at strength 0.
import { PostProcessPlugin, postProcess, postProcessDepthOfField, postProcessEffects, postProcessGlow, render3D } from 'littlejsengine'
import type { FxValues } from '../sim/glassFx.ts'
import { TUNING } from '../sim/tuning.ts'

/** The effect piece (works on c and uv, p): aoStrength 0..1 (0 = off), aoReach in metres (how far from a crease the dark spreads), aoFar in metres (fades out beyond it), aoRange (how much nearer than the pixel a sample may be, in units of 4.3 m x aoReach/1.5 m, before it stops counting: it ends the dark halo round objects seen against the ground behind them). */
const AO = `
if (aoStrength > 0.)
{
    float _d = sceneDepth(uv);
    float _fade = 1. - smoothstep(aoFar * .4, aoFar, _d);
    if (_fade > 0.)
    {
        float _scale = aoReach / .35;
        vec2 _reach = vec2(aoReach * iResolution.y / _d) / iResolution.xy;
        float _turn = fract(52.98 * fract(dot(p, vec2(.0671, .00584)))) * 6.3, _ao = 0.;
        for (int _i = 0; _i < 16; _i++)
        {
            float _a = float(_i) * 2.4 + _turn, _s = sqrt((float(_i) + .5) / 16.);
            vec2 _o = vec2(cos(_a), sin(_a)) * _s * _reach;
            float _near = min(_d - sceneDepth(uv + _o), _d - sceneDepth(uv - _o)) / _scale;
            _ao += clamp(_near * 4., 0., 1.) * (1. - smoothstep(aoRange * .3, aoRange, _near));
        }
        c.rgb *= 1. - aoStrength * _fade * _ao / 16.;
    }
}`

/** Q814: the spyglass's hand-held sway: the whole picture is read a little off (gsX, gsY = parts of the screen; both 0 = skipped), so everything after it (the blur, the occlusion, the glow) follows the shifted picture. The overlay (the glass's ring, the crosshair) is the 2D canvas and does not sway.
 *  Q815: the engine's own depth-of-field (a 24-tap disc blur that leaves a sharp thing in front unsmeared) around dofFocus metres, a sharp band dofRange wide, at most dofBlur px; skipped altogether (no taps) at 0 blur. It reads render3D's depth, so the depth stays on while it is on. */
const SWAY = `
if (gsX != 0. || gsY != 0.) { uv += vec2(gsX, gsY); c = texture(iChannel0, uv); }`
const DOF = `
if (dofBlur > .5) {${postProcessDepthOfField('dofFocus', 'dofRange', 'dofBlur')}
}`

/** Call once in gameInit after the Render3DPlugin (it replaces postProcessBloom): the depth is on from the start so the shader is made with sceneDepth. */
export function setupPostFx(): void {
  render3D.depthTexture = true
  new PostProcessPlugin(postProcessEffects(SWAY, DOF, AO, postProcessGlow(0.8, 0.25)))
  postProcess.values = { aoStrength: 0, aoReach: TUNING.render.aoReach, aoFar: TUNING.render.aoFar, aoRange: TUNING.render.aoRange, gsX: 0, gsY: 0, dofFocus: 100, dofRange: 30, dofBlur: 0 } // the names stay for good (adding one later would remake the shader)
}

let swayHeld = false
/** A photo is being taken (true from the shutter until the picture is copied, false after): the sway is zero in that frame whatever the order of the frame's updates. The photo through the glass keeps its depth of field (that is the glass's picture) but is not swayed. */
export function holdSwayForPhoto(held: boolean): void {
  swayHeld = held
  if (held && postProcess) { postProcess.values.gsX = 0; postProcess.values.gsY = 0 }
}

/** Every frame: the occlusion on or off (off also stops the depth pass unless the glass's depth of field needs it), the glass's `fx` (undefined = the glass is closed: no sway, no blur) and the tuning panel's live values. */
export function updatePostFx(on: boolean, fx?: FxValues): void {
  if (!postProcess) return
  const dof = !!fx && fx.blur > 0.5
  render3D.depthTexture = on || dof
  postProcess.values.aoStrength = on ? TUNING.render.aoStrength : 0
  postProcess.values.aoReach = TUNING.render.aoReach
  postProcess.values.aoFar = TUNING.render.aoFar
  postProcess.values.aoRange = TUNING.render.aoRange
  postProcess.values.gsX = fx && !swayHeld ? fx.swayX : 0
  postProcess.values.gsY = fx && !swayHeld ? fx.swayY : 0
  postProcess.values.dofFocus = fx?.focus ?? 100
  postProcess.values.dofRange = fx?.range ?? 30
  postProcess.values.dofBlur = dof ? fx!.blur : 0
}
