// Where each button sits on each controller family's line drawing (public/assets/controller-art/, CC BY 4.0 by
// xUMR, copied from Explodorama; see README Attribution). Units: x across a 1000-wide picture, y down from its top.
// L2/R2 are not drawn on the pictures: they sit just above the shoulder buttons (negative y is above the picture).
// Pure data: no engine, no DOM.
export type PadFamily = 'playstation' | 'xbox' | 'nintendo'
export interface PadDot { x: number; y: number; r: number }
export interface PadBox { x: number; y: number; w: number; h: number }
export interface PadLayout {
  image: string
  width: number
  height: number
  dpad: PadDot
  lstick: PadDot
  rstick: PadDot
  /** Share / Create / View / Minus. */
  share: PadDot
  /** Options / Menu / Plus. */
  options: PadDot
  north: PadDot
  west: PadDot
  east: PadDot
  south: PadDot
  l1: PadBox
  r1: PadBox
  l2: PadBox
  r2: PadBox
}

/** Which family a pad is, from `Gamepad.id` (it has the vendor and product ids in it). Anything unknown is treated as an Xbox pad (W3C standard mapping). */
export function padFamilyOf(id: string): PadFamily {
  const s = id.toLowerCase()
  if (s.includes('nintendo') || s.includes('switch') || s.includes('pro controller') || s.includes('057e')) return 'nintendo'
  if (s.includes('dualsense') || s.includes('dualshock') || s.includes('playstation') || s.includes('054c') || s.includes('wireless controller')) return 'playstation'
  return 'xbox'
}

export const PAD_LAYOUTS: Record<PadFamily, PadLayout> = {
  "xbox": {
    "image": "padart-xbox.png",
    "width": 1000,
    "height": 676.4,
    "dpad": {
      "x": 375.7,
      "y": 363.7,
      "r": 81.2
    },
    "rstick": {
      "x": 627.0,
      "y": 357.4,
      "r": 81.2
    },
    "lstick": {
      "x": 253.9,
      "y": 208.1,
      "r": 81.2
    },
    "share": {
      "x": 431.8,
      "y": 209.2,
      "r": 22.9
    },
    "options": {
      "x": 570.8,
      "y": 209.2,
      "r": 23.4
    },
    "north": {
      "x": 750.3,
      "y": 142.0,
      "r": 32.8
    },
    "west": {
      "x": 683.1,
      "y": 209.2,
      "r": 32.8
    },
    "east": {
      "x": 817.4,
      "y": 209.2,
      "r": 32.8
    },
    "south": {
      "x": 750.3,
      "y": 276.3,
      "r": 32.8
    },
    "l1": {
      "x": 243.0,
      "y": 43.7,
      "w": 78.0,
      "h": 25.0
    },
    "r1": {
      "x": 758.1,
      "y": 43.7,
      "w": 78.0,
      "h": 25.0
    },
    "l2": {
      "x": 243.0,
      "y": -28.3,
      "w": 78.0,
      "h": 25.0
    },
    "r2": {
      "x": 758.1,
      "y": -28.3,
      "w": 78.0,
      "h": 25.0
    }
  },
  "playstation": {
    "image": "padart-playstation.png",
    "width": 1000,
    "height": 674.7,
    "dpad": {
      "x": 195.8,
      "y": 197.8,
      "r": 81.3
    },
    "rstick": {
      "x": 656.6,
      "y": 331.8,
      "r": 60.2
    },
    "lstick": {
      "x": 343.4,
      "y": 332.3,
      "r": 58.2
    },
    "share": {
      "x": 271.1,
      "y": 90.4,
      "r": 15.1
    },
    "options": {
      "x": 727.4,
      "y": 89.4,
      "r": 16.6
    },
    "north": {
      "x": 804.2,
      "y": 127.0,
      "r": 33.1
    },
    "west": {
      "x": 733.4,
      "y": 197.8,
      "r": 33.1
    },
    "east": {
      "x": 876.5,
      "y": 197.8,
      "r": 33.1
    },
    "south": {
      "x": 804.2,
      "y": 268.6,
      "r": 33.1
    },
    "l1": {
      "x": 165.7,
      "y": 20.1,
      "w": 60.2,
      "h": 18.1
    },
    "r1": {
      "x": 834.3,
      "y": 20.1,
      "w": 60.2,
      "h": 18.1
    },
    "l2": {
      "x": 165.7,
      "y": -51.9,
      "w": 60.2,
      "h": 18.1
    },
    "r2": {
      "x": 834.3,
      "y": -51.9,
      "w": 60.2,
      "h": 18.1
    }
  },
  "nintendo": {
    "image": "padart-nintendo.png",
    "width": 1000,
    "height": 704.4,
    "dpad": {
      "x": 348.0,
      "y": 351.2,
      "r": 71.5
    },
    "rstick": {
      "x": 627.6,
      "y": 351.2,
      "r": 57.2
    },
    "lstick": {
      "x": 229.9,
      "y": 217.2,
      "r": 53.0
    },
    "share": {
      "x": 379.2,
      "y": 144.1,
      "r": 19.1
    },
    "options": {
      "x": 621.3,
      "y": 143.0,
      "r": 20.7
    },
    "north": {
      "x": 757.9,
      "y": 151.0,
      "r": 33.4
    },
    "west": {
      "x": 680.1,
      "y": 217.7,
      "r": 33.4
    },
    "east": {
      "x": 834.2,
      "y": 217.7,
      "r": 33.4
    },
    "south": {
      "x": 757.9,
      "y": 282.8,
      "r": 33.4
    },
    "l1": {
      "x": 205.0,
      "y": 57.2,
      "w": 95.3,
      "h": 22.2
    },
    "r1": {
      "x": 792.9,
      "y": 57.2,
      "w": 95.3,
      "h": 22.2
    },
    "l2": {
      "x": 205.0,
      "y": -14.8,
      "w": 95.3,
      "h": 22.2
    },
    "r2": {
      "x": 792.9,
      "y": -14.8,
      "w": 95.3,
      "h": 22.2
    }
  }
}
