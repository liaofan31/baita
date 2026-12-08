// Texture budget: one place that decides how large a decoded image texture may be.
//
// Image textures are decoded to RGBA8 and uploaded with a full mip chain, so a 4096² map costs
// 64 MB + 33 % for the mips = ~85 MB of VRAM each, on every device. The scene has several of them
// (two Buddha maps, two whale maps, terrain / debris / stall atlases), which is what pushes a phone
// over its WebContent memory limit — long before the geometry does. Capping the decoded size keeps
// texture memory tied to what the device can afford instead of to what the source file happens to be.
//
//   maxSize()            → the cap in texels for the long edge (0 = unlimited)
//   fitSize( w, h )      → [ w, h ] clamped to the cap, aspect preserved, never upscaled
//   downsampleRGBA(...)  → box-filtered RGBA8 for decoders that cannot resize while decoding
//
// Overrides, in order of precedence:
//   window.__twmTexMax   host-page hook, must be set before this module loads (iOS does not set it)
//   ?tex=2048            URL override, e.g. tex=0 for unlimited
// Default: 4096 on the desktop, 2048 on phones / tablets (coarse pointer).
//
// The budget is deliberately NOT tied to the iOS picture-quality tier: textures are decoded once per
// page load, so a tier change could only take effect on the next reload, and the tier ladder already
// spends its headroom on render resolution. Every tier therefore gets the same phone budget.

const isTouchDevice = typeof navigator !== 'undefined' && ( navigator.maxTouchPoints || 0 ) > 1;
const isSmallScreen = typeof screen !== 'undefined' && Math.min( screen.width, screen.height ) < 900;
const mobile = isTouchDevice && isSmallScreen;

let cap = mobile ? 2048 : 4096;
// Baked / packed atlases (texture arrays, scan atlases, impostor sheets) are sized in code, so the
// cap above never touches them: a 1024² x 4-layer stall array is still ~21 MB. This factor halves
// those on phones, where a 512 px tile is already past the screen's texel density.
let scale = mobile ? 0.5 : 1;

if ( typeof location !== 'undefined' ) {

	const asked = Number( new URLSearchParams( location.search ).get( 'tex' ) );
	if ( asked > 0 ) cap = Math.min( 8192, Math.round( asked ) );
	else if ( asked === 0 && new URLSearchParams( location.search ).has( 'tex' ) ) cap = 0;
	const askedScale = Number( new URLSearchParams( location.search ).get( 'texscale' ) );
	if ( askedScale > 0 && askedScale <= 1 ) scale = askedScale;

}

export const textureBudget = {

	get max() { return cap; },
	set max( v ) { cap = v > 0 ? Math.min( 8192, Math.round( v ) ) : 0; },
	get scale() { return scale; },
	set scale( v ) { scale = v > 0 && v <= 1 ? v : 1; },
	get isMobile() { return mobile; },

};

// Integer box-filter factor for a baked atlas of size w x h (1 = keep as is).
export function atlasFactor( w, h ) {

	const s = typeof globalThis.__twmTexScale === 'number' && globalThis.__twmTexScale > 0 ? globalThis.__twmTexScale : scale;
	if ( s >= 1 ) return 1;
	const max = maxTextureSize();
	const byScale = Math.max( w, h ) * s;
	const byCap = max ? Math.max( w, h ) / max : 0;
	const target = Math.min( byScale, byCap > 1 ? Math.max( w, h ) / byCap : byScale );
	if ( target >= Math.max( w, h ) ) return 1;
	return Math.max( 1, Math.floor( Math.max( w, h ) / Math.max( 1, target ) ) );

};

export function maxTextureSize() {

	const runtime = globalThis.__twmTexMax;
	if ( typeof runtime === 'number' && runtime > 0 ) return Math.min( 8192, Math.round( runtime ) );
	return cap;

}

export function fitSize( w, h ) {

	const max = maxTextureSize();
	if ( ! max || Math.max( w, h ) <= max ) return [ w, h ];
	const s = max / Math.max( w, h );
	return [ Math.max( 1, Math.round( w * s ) ), Math.max( 1, Math.round( h * s ) ) ];

}

// Box-filtered RGBA8 downsample by an integer factor (for decoders without a resize option).
export function downsampleRGBA( data, width, height, factor ) {

	if ( factor <= 1 ) return { data, width, height };
	const w = Math.max( 1, Math.floor( width / factor ) ), h = Math.max( 1, Math.floor( height / factor ) );
	const out = new Uint8Array( w * h * 4 );
	const n = factor * factor;
	for ( let y = 0; y < h; y ++ ) {

		for ( let x = 0; x < w; x ++ ) {

			let r = 0, g = 0, b = 0, a = 0;
			for ( let j = 0; j < factor; j ++ ) {

				const row = ( y * factor + j ) * width + x * factor;
				for ( let i = 0; i < factor; i ++ ) {

					const p = ( row + i ) * 4;
					r += data[ p ]; g += data[ p + 1 ]; b += data[ p + 2 ]; a += data[ p + 3 ];

				}

			}

			const o = ( y * w + x ) * 4;
			out[ o ] = r / n; out[ o + 1 ] = g / n; out[ o + 2 ] = b / n; out[ o + 3 ] = a / n;

		}

	}

	return { data: out, width: w, height: h };

}
