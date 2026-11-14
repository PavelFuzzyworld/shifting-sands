// The one full-screen post pass (LittleJS allows only one PostProcessPlugin): ambient occlusion (Q232), then the bloom the game already had.
// The occlusion is the engine's own '3D Ambient Occlusion' example (KilledByAPixel/LittleJS examples/shorts/render3dAmbientOcclusion.js) with its numbers scaled to our metres: for each pixel
// 16 pairs of depth samples on a spiral; where both of a pair are nearer than the pixel it sits in a crease and is darkened. It reads render3D.depthTexture, which makes the renderer draw the
// depth every frame: both are switched off together (updatePostFx) when the setting says off, and the shader skips its loop at strength 0.
import { PostProcessPlugin, postProcess, postProcessEffects, postProcessGlow, render3D } from 'littlejsengine'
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

/** Call once in gameInit after the Render3DPlugin (it replaces postProcessBloom): the depth is on from the start so the shader is made with sceneDepth. */
export function setupPostFx(): void {
  render3D.depthTexture = true
  new PostProcessPlugin(postProcessEffects(AO, postProcessGlow(0.8, 0.25)))
  postProcess.values = { aoStrength: 0, aoReach: TUNING.render.aoReach, aoFar: TUNING.render.aoFar, aoRange: TUNING.render.aoRange } // the names stay for good (adding one later would remake the shader)
}

/** Every frame: the occlusion on or off (off also stops the depth pass), and the tuning panel's live values. */
export function updatePostFx(on: boolean): void {
  if (!postProcess) return
  render3D.depthTexture = on
  postProcess.values.aoStrength = on ? TUNING.render.aoStrength : 0
  postProcess.values.aoReach = TUNING.render.aoReach
  postProcess.values.aoFar = TUNING.render.aoFar
  postProcess.values.aoRange = TUNING.render.aoRange
}
