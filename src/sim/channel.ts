// Q371 (Pavel, 2026-11-17: "add a menu item that will allow a user to switch between 'stable' version and 'upcoming' (-next) version"): which copy of the game this is and
// where the other one lives. Pure: the build's base path decides (fw deploy publishes main as /shifting-sands-next/ and release tags as /shifting-sands/; vite's BASE_URL is that path).
// Both copies are on the same origin, so they share the browser's saves (localStorage): switching keeps the player's world, settings and progress.

export type Channel = 'stable' | 'next' | 'dev'
export const STABLE_APP = 'shifting-sands'
export const NEXT_APP = 'shifting-sands-next'
/** Where both copies are served. */
export const APPS_ORIGIN = 'https://apps.fuzzyworld.net'

/** This copy's channel from its base path: /shifting-sands-next/ = next (upcoming), /shifting-sands/ = stable, anything else (the dev server, the itch.io build's './') = dev. */
export const channelOf = (base: string): Channel => (base === `/${NEXT_APP}/` ? 'next' : base === `/${STABLE_APP}/` ? 'stable' : 'dev')
/** The copy the Version row switches to: stable <-> next; from a dev build, the upcoming one (the closest to it). */
export const otherChannel = (c: Channel): 'stable' | 'next' => (c === 'next' ? 'stable' : 'next')
/** The address of a channel's copy (absolute, so a dev build can switch too). */
export const channelUrl = (c: 'stable' | 'next'): string => `${APPS_ORIGIN}/${c === 'next' ? NEXT_APP : STABLE_APP}/`
