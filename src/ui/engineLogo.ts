// The LittleJS logo (Q825): a port of `drawEngineLogo` from the engine's src/engineLogo.js (it is not exported from the engine's build; the engine's own splash uses it).
// LittleJS, Copyright (c) 2021 Frank Force, MIT License (public/assets/licenses/littlejs.txt, docs/art-provenance.md). Changes: it draws on a given 2D context at a given centre and size with a given draw-in progress `p` (0..1: the engine's own `p`, the lines drawing themselves in) and opacity,
// and without the engine's full-screen radial background.

type Pt = { x: number; y: number }

/** Draws the logo (an 80 x 70 unit picture of a steam train with the name under it), centred on (cx, cy), `scale` canvas pixels per unit, `p` 0..1 drawn in, at opacity `alpha`. */
export function drawEngineLogo(x: CanvasRenderingContext2D, cx: number, cy: number, scale: number, p: number, alpha = 1): void {
  const color = (c: number, l: number): string => (l ? `hsl(${[0.95, 0.56, 0.13][c % 3]! * 360} 99%${[0, 50, 75][l]}%)` : '#000')
  const gradient = (X1: number, Y1: number, X2: number, Y2: number, C: number, S = 1): void => {
    if (C >= 0) {
      const g = (x.fillStyle = x.createLinearGradient(X1, Y1, X2, Y2))
      g.addColorStop(0, color(C, 2)); g.addColorStop(1, color(C, 1))
    } else x.fillStyle = '#000'
    if (C >= -1) { x.fill(); if (S) x.stroke() } else x.stroke()
  }
  const circle = (X: number, Y: number, R: number, A = 0, B = 2 * Math.PI, C = -2, S = 1): void => { x.beginPath(); x.arc(X, Y, R, p * A, p * B); gradient(X, Y - R, X, Y + R, C, S) }
  const rect = (X: number, Y: number, W: number, H: number, C = -2): void => { x.beginPath(); x.rect(X, Y, W, H * p); gradient(X, Y + H, X + W, Y, C) }
  const poly = (points: Pt[], C: number, Y: number, H: number): void => { x.beginPath(); for (const q of points) x.lineTo(q.x, q.y); x.closePath(); gradient(0, Y, 0, Y + H, C) }
  const PI = Math.PI
  x.save()
  x.globalAlpha *= alpha
  x.strokeStyle = '#000'
  x.translate(cx, cy); x.scale(scale, scale); x.translate(-40, -35)
  if (p < 1) x.setLineDash([99 * p, 99])
  x.lineJoin = x.lineCap = 'round'
  x.lineWidth = 0.1 + p * 1.9
  // engine name text
  const Y = 54, s = 'LittleJS'
  x.font = '900 15.5px arial'
  x.lineWidth = 0.1 + p * 3.9
  x.textAlign = 'center'; x.textBaseline = 'top'
  rect(11, Y + 1, 59, 8 * p, -1)
  x.beginPath()
  let w2 = 0
  for (let i = 0; i < s.length; ++i) w2 += x.measureText(s[i]!).width
  for (let j = 2; j--;) for (let i = 0, X = 40 - w2 / 2; i < s.length; ++i) {
    const w = x.measureText(s[i]!).width, X2 = X + w / 2
    gradient(X2, Y, X2 + 2, Y + 13, i > 5 ? 1 : 0)
    x[j ? 'strokeText' : 'fillText'](s[i]!, X2, Y + 0.5, 17 * p)
    X += w
  }
  x.lineWidth = 0.1 + p * 1.9
  rect(3, Y, 73, 0) // bottom (an outline only: the engine's `C` is undefined, here -2)
  rect(7, 15, 26, -7, 0) // cab top
  rect(25, 15, 8, 25, -1) // cab front
  rect(10, 40, 15, -25, 1) // cab back
  rect(14, 21, 7, 9, 2) // cab window
  rect(38, 20, 6, -6, 2) // little stack
  // big stack
  rect(49, 20, 10, -6, 0)
  poly([{ x: 44, y: 8 }, { x: 64, y: 8 }, { x: 59, y: 8 + 6 * p }, { x: 49, y: 8 + 6 * p }], 2, 8, 6 * p)
  rect(44, 8, 20, -7, 0)
  // engine
  for (let i = 5; i--;) circle(59 - i * 6 * p, 30, 10, 0, 2 * PI, 1, 0)
  circle(59, 30, 4, 0, 7, 2) // light
  // engine outline
  rect(35, 20, 24, 0) // top
  circle(59, 30, 10) // front
  circle(47, 30, 10, PI / 2, PI * 3 / 2) // middle
  circle(35, 30, 10, PI / 2, PI * 3 / 2) // back
  rect(7, 40, 13, 7, -1) // bottom back
  rect(17, 40, 43, 14, -1) // bottom center
  // wheels
  for (let i = 3; i--;) for (let j = 2; j--;) circle(17 + 15 * i, 47, j ? 7 : 1, 0, 2 * PI, 2)
  // cowcatcher
  for (let i = 2; i--;) {
    const w = 6, s2 = 7, o = 53 + w * p * i
    poly([{ x: o + s2, y: 54 }, { x: o, y: 40 }, { x: o + w * p, y: 40 }, { x: o + s2 + w * p, y: 54 }], 0, 40, 14)
  }
  x.restore()
}
