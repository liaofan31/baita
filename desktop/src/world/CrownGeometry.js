import { Matrix4, Vector3 } from '../engine/index.js';
import { lin } from './Props.js';
import { slabPart } from './village/GeoBuilder.js';

// Geometry and proportions transferred from the user-approved standalone
// crown-3d-sample.html. Uniform scale preserves the round jewel and sun disc.
export const CROWN_SAMPLE_MIN_Y = 1.75;
export const CROWN_SAMPLE_MAX_Y = 5.6;
export const CROWN_TOP_SCALE = 0.9;
export const CROWN_UPPER_SKIRT_SCALE = 0.7;
export const CROWN_UPPER_SKIRT_HEIGHT_SCALE = 0.8;
export const CROWN_LOWER_SKIRT_LIFT = 0.2;
export const CROWN_MOON_LIFT = 0.16;
// Scale moon, sun and pear together about the jewel's fixed top pole. This
// preserves their tangencies and the canonical 27 m overall pagoda height.
const crownTopY = y => CROWN_SAMPLE_MAX_Y + CROWN_TOP_SCALE * ( y - CROWN_SAMPLE_MAX_Y ) + CROWN_MOON_LIFT;
export const CROWN_MOON_BOTTOM = crownTopY( 3.36 );
export const CROWN_MOON_TIP_Y = crownTopY( 4.3 );
export const CROWN_MOON_HALF_WIDTH = 1.16 * CROWN_TOP_SCALE;
export const CROWN_SUN_BOTTOM = crownTopY( 3.89 );
export const CROWN_SUN_RADIUS = 0.52 * CROWN_TOP_SCALE;
export const CROWN_BASE_Y = 21.76;
export const CROWN_SCALE = ( 27 - CROWN_BASE_Y ) / ( CROWN_SAMPLE_MAX_Y - CROWN_SAMPLE_MIN_Y );
export const crownMoonOuterY = x => CROWN_MOON_TIP_Y + ( CROWN_MOON_BOTTOM - CROWN_MOON_TIP_Y ) * Math.sqrt( Math.max( 0, 1 - ( x / CROWN_MOON_HALF_WIDTH ) ** 2 ) );
export const CROWN_UPPER_SKIRT_BOTTOM_SAMPLE = 2.94 + CROWN_LOWER_SKIRT_LIFT;
export const CROWN_UPPER_SKIRT_TOP_SAMPLE = CROWN_UPPER_SKIRT_BOTTOM_SAMPLE +
	( crownMoonOuterY( 1.16 * CROWN_UPPER_SKIRT_SCALE ) - CROWN_MOON_LIFT - CROWN_UPPER_SKIRT_BOTTOM_SAMPLE ) * CROWN_UPPER_SKIRT_HEIGHT_SCALE;
export const CROWN_SKIRT_TOP = CROWN_BASE_Y + ( CROWN_UPPER_SKIRT_TOP_SAMPLE - CROWN_SAMPLE_MIN_Y ) * CROWN_SCALE;
export const CROWN_SKIRT_SEAT_Y = CROWN_BASE_Y + ( 2.95 + CROWN_LOWER_SKIRT_LIFT - CROWN_SAMPLE_MIN_Y ) * CROWN_SCALE;
export const CROWN_MOON_SUPPORT_TOP = CROWN_BASE_Y + ( CROWN_MOON_BOTTOM - CROWN_SAMPLE_MIN_Y ) * CROWN_SCALE;
export const CROWN_MOON_SUPPORT_BOTTOM = CROWN_BASE_Y + ( CROWN_UPPER_SKIRT_BOTTOM_SAMPLE - CROWN_SAMPLE_MIN_Y ) * CROWN_SCALE;
export const CROWN_SUPPORT_BOTTOM = 21.96;

const GOLD = lin( 0xc59a42 );
const GOLD_LIGHT = lin( 0xe2bd62 );
const GOLD_DARK = lin( 0x98702d );
const RED = lin( 0x7d211c );
const HD = ( seed = 0.4, metal = 0.78, rough = 0.34 ) => [ seed, 0, metal, rough ];
const metal = ( tint = GOLD, seed = 0.4 ) => ( { tint, data: HD( seed ) } );

// One source profile for both skirts. The upper skirt is a vertical mirror
// of the lower one, with a smaller diameter and height fitted to its neighbours.
const LOWER_SKIRT_PROFILE = [
	[ 1.16, 2.34 ], [ 1.16, 2.4 ], [ 1.12, 2.43 ], [ 0.77, 2.64 ],
	[ 0.53, 2.85 ], [ 0.46, 2.95 ], [ 0.43, 2.94 ], [ 0.5, 2.85 ],
	[ 0.74, 2.63 ], [ 1.1, 2.4 ],
];

function beginSample( B ) {
	B.pushAt( 0, CROWN_BASE_Y - CROWN_SAMPLE_MIN_Y * CROWN_SCALE, 0 );
	B.push( new Matrix4().makeScale( CROWN_SCALE, CROWN_SCALE, CROWN_SCALE ) );
}

function skirtRing( B, y, r, thickness = 0.035 ) {
	B.torus( 'hard', 0, y, 0, r, thickness, { radial: 7, tubular: 72, ...metal( GOLD_LIGHT ) } );
}

function embossSkirt( B, y0, y1, r0, r1 ) {
	for ( let i = 0; i < 24; i ++ ) {
		const a = i / 24 * Math.PI * 2;
		for ( const d of [ -0.026, 0.026 ] ) {
			const points = [];
			for ( let j = 0; j <= 6; j ++ ) {
				const t = j / 6, angle = a + d + Math.sin( t * Math.PI ) * 0.045;
				const r = r0 + ( r1 - r0 ) * t;
				points.push( new Vector3( Math.cos( angle ) * r, y0 + ( y1 - y0 ) * t, Math.sin( angle ) * r ) );
			}
			B.tube( 'hard', points, 0.014, { radial: 5, ...metal( GOLD_LIGHT, 0.45 ) } );
		}
	}
}

// Construction stage 11: sorrow-top, a smaller inverted skirt above the
// larger upright skirt, and individually modelled hanging bells.
export function addApprovedCrownBase( B ) {
	B.lathe( 'hard', 0, 21.6, 0, [ [ 0.9, 0 ], [ 1.02, 0.16 ], [ 0.78, 0.42 ], [ 0.62, 0.6 ] ], {
		segs: 64, capTop: true, capBot: true, tint: RED, data: HD( 0.4, 0.25, 0.42 ),
	} );
	// A continuous load-bearing neck closes the former gap between the sorrow-
	// top and the lower skirt. Both ends overlap their neighbours so the joint
	// remains closed from every viewing angle, without moving the skirt or bells.
	B.lathe( 'hard', 0, CROWN_SUPPORT_BOTTOM, 0, [
		[ 0.6, 0 ], [ 0.6, 0.24 ], [ 0.58, CROWN_SKIRT_SEAT_Y - CROWN_SUPPORT_BOTTOM + 0.025 ],
	], { segs: 64, capTop: true, capBot: true, ...metal( GOLD_DARK, 0.43 ) } );
	beginSample( B );
	// Replace the former custom upper skirt with an exact inverted copy of the
	// lower skirt. Its diameter is 70% of the lower skirt, and its rim only
	// touches the reduced crescent underside without entering the moon solid.
	const upperScale = CROWN_UPPER_SKIRT_SCALE;
	const upperR = 1.16 * upperScale;
	const moonRimY = CROWN_UPPER_SKIRT_TOP_SAMPLE;
	// The skirt keeps its present low, hollow profile. A separate central
	// pedestal bridges the space created by raising the crescent above it.
	const upperBottom = CROWN_UPPER_SKIRT_BOTTOM_SAMPLE;
	const upperY = y => upperBottom + ( 2.95 - y ) * ( moonRimY - upperBottom ) / ( 2.95 - 2.34 );
	const upperProfile = LOWER_SKIRT_PROFILE.map( ( [ r, y ] ) => [ r * upperScale, upperY( y ) ] );
	// Leave both axial ends uncapped: the inverted upper skirt is a hollow
	// shell, not a filled bowl. Its modelled inner wall and rim remain visible.
	B.lathe( 'hard', 0, 0, 0, upperProfile, { segs: 80, capTop: false, capBot: false, ...metal( GOLD, 0.46 ) } );
	skirtRing( B, moonRimY - 0.035, upperR );
	skirtRing( B, upperY( 2.91 ), 0.48 * upperScale, 0.022 );
	embossSkirt( B, upperY( 2.85 ), upperY( 2.44 ), 0.5 * upperScale, 1.09 * upperScale );
	// A capped load-bearing pedestal stands on the narrow bottom ring of the
	// hollow upper skirt and meets the centre of the raised crescent underside.
	B.lathe( 'hard', 0, 0, 0, [
		[ 0.34, upperBottom - 0.01 ], [ 0.34, upperBottom + 0.025 ],
		[ 0.25, upperBottom + 0.08 ], [ 0.23, CROWN_MOON_BOTTOM - 0.08 ],
		[ 0.3, CROWN_MOON_BOTTOM - 0.025 ], [ 0.3, CROWN_MOON_BOTTOM ],
	], { segs: 64, capTop: true, capBot: true, ...metal( GOLD_DARK, 0.43 ) } );
	// Lower skirt: retain the original shape, dimensions and decoration. Lift it
	// with its bells so the shorter upper skirt still sits directly on its top.
	B.pushAt( 0, CROWN_LOWER_SKIRT_LIFT, 0 );
	B.lathe( 'hard', 0, 0, 0, LOWER_SKIRT_PROFILE, { segs: 80, capTop: true, capBot: true, ...metal( GOLD, 0.46 ) } );
	skirtRing( B, 2.4, 1.16 );
	skirtRing( B, 2.91, 0.48, 0.022 );
	embossSkirt( B, 2.85, 2.44, 0.5, 1.09 );
	for ( let i = 0; i < 24; i ++ ) {
		const a = i / 24 * Math.PI * 2, c = Math.cos( a ), s = Math.sin( a ), r = 1.11;
		const x = c * r, z = s * r;
		// Short suspension link, then a separate flared bell and visible clapper.
		B.rod( 'hard', [ x, 2.37, z ], [ x, 2.14, z ], 0.013, 0.013, {
			segs: 8, ...metal( GOLD_DARK, 0.4 ),
		} );
		B.torus( 'hard', x, 2.13, z, 0.034, 0.01, {
			radial: 6, tubular: 12, rx: Math.PI / 2, ...metal( GOLD_LIGHT, 0.44 ),
		} );
		B.lathe( 'hard', x, 1.79, z, [
			[ 0.09, 0 ], [ 0.105, 0.025 ], [ 0.095, 0.055 ], [ 0.064, 0.09 ],
			[ 0.048, 0.22 ], [ 0.031, 0.3 ], [ 0.014, 0.33 ], [ 0, 0.335 ],
		], { segs: 18, capTop: true, capBot: true, ...metal( GOLD, 0.46 ) } );
		B.torus( 'hard', x, 1.81, z, 0.098, 0.012, {
			radial: 6, tubular: 18, ...metal( GOLD_LIGHT, 0.46 ),
		} );
		B.lathe( 'hard', x, 1.75, z, [ [ 0.018, 0 ], [ 0.025, 0.018 ], [ 0.027, 0.045 ], [ 0, 0.065 ] ], {
			segs: 12, capTop: true, capBot: true, ...metal( GOLD_DARK, 0.48 ),
		} );
	}
	B.pop();
	B.pop();
	B.pop();
}

// Construction stage 12: one broad horizontal crescent supporting the vertical
// sun, plus one plain ball tangent to the sun's top pole.
export function addApprovedCrownTop( B ) {
	beginSample( B );
	const moonHalfWidth = CROWN_MOON_HALF_WIDTH;
	const sunRadius = CROWN_SUN_RADIUS;
	const sunBottom = CROWN_SUN_BOTTOM;
	// Keep both ends genuinely sharp while making a deeper, broader crescent.
	// The upper edge remains below the sun's equator, so no shoulder wraps its sides.
	const moonTipY = CROWN_MOON_TIP_Y;
	const sunCenter = sunBottom + sunRadius;
	const sunTop = sunBottom + sunRadius * 2;
	const ballRadius = ( CROWN_SAMPLE_MAX_Y - sunTop ) / 2;
	const outerY = crownMoonOuterY;
	// Restore the filled upper crescent surface while keeping the deeper inner
	// curve. The sun remains seated at the central valley and both ends stay sharp.
	const innerY = x => sunBottom + ( moonTipY - sunBottom ) * Math.pow( Math.abs( x / moonHalfWidth ), 2.6 );
	// Convex strips preserve the concave inner edge and real front/back faces;
	// a triangle-fan slab would incorrectly fill the crescent's central hollow.
	const moonThickness = 0.3 * CROWN_TOP_SCALE;
	const moonFaceZ = moonThickness / 2;
	for ( let i = 0; i < 64; i ++ ) {
		const x0 = - moonHalfWidth + i / 64 * moonHalfWidth * 2;
		const x1 = - moonHalfWidth + ( i + 1 ) / 64 * moonHalfWidth * 2;
		const strip = [
			new Vector3( x0, outerY( x0 ), moonFaceZ ), new Vector3( x1, outerY( x1 ), moonFaceZ ),
			new Vector3( x1, innerY( x1 ), moonFaceZ ), new Vector3( x0, innerY( x0 ), moonFaceZ ),
		];
		// slabPart extrudes towards -Z, so start at +half thickness to centre
		// the finished crescent on Z=0, exactly like the vertical sun disc.
		B.part( 'hard', slabPart( strip, moonThickness, null, new Vector3( 0, 0, 1 ) ), 0, 0, 0, metal( GOLD_LIGHT, 0.44 ) );
	}
	// Rotate a capped horizontal cylinder into a real vertical circular disc.
	B.pushAt( 0, sunCenter, 0, 0, Math.PI / 2 );
	B.cyl( 'hard', 0, -0.13 * CROWN_TOP_SCALE, 0, sunRadius, sunRadius, 0.26 * CROWN_TOP_SCALE, { segs: 96, ...metal( GOLD, 0.5 ) } );
	B.torus( 'hard', 0, 0.135 * CROWN_TOP_SCALE, 0, sunRadius - 0.015 * CROWN_TOP_SCALE, 0.015 * CROWN_TOP_SCALE, { radial: 7, tubular: 80, ...metal( GOLD_LIGHT ) } );
	B.torus( 'hard', 0, -0.135 * CROWN_TOP_SCALE, 0, sunRadius - 0.015 * CROWN_TOP_SCALE, 0.015 * CROWN_TOP_SCALE, { radial: 7, tubular: 80, ...metal( GOLD_LIGHT ) } );
	B.pop();
	// One pear-shaped jewel: full rounded lower belly and a gently tapered top.
	// Its bottom pole remains tangent to the sun and its top pole stays at 27 m.
	const sphere = [ [ 0, sunTop ] ];
	for ( let i = 1; i < 24; i ++ ) {
		const a = i / 24 * Math.PI, t = ( 1 - Math.cos( a ) ) / 2;
		const pearWidth = ballRadius * Math.sin( a ) * ( 1.16 - 0.48 * t ) * 0.78;
		sphere.push( [ pearWidth, sunTop + ballRadius - ballRadius * Math.cos( a ) ] );
	}
	sphere.push( [ 0, CROWN_SAMPLE_MAX_Y ] );
	B.lathe( 'hard', 0, 0, 0, sphere, { segs: 64, capTop: true, capBot: true, ...metal( GOLD_LIGHT, 0.55 ) } );
	B.pop();
	B.pop();
}
