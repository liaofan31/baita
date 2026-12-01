#!/usr/bin/env node
// Bake the enshrinement into one immutable model asset.
// Runtime only loads the GLB: no text layout, geometry merging or ingot placement.
//
//   node tools/bake-enshrinement.mjs

import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
	BoxGeometry, CylinderGeometry, Matrix3, Matrix4, Quaternion, Vector3, Euler,
} from '../src/engine/index.js';
import { mergeGeometries } from '../src/engine/geometry/BufferGeometryUtils.js';
import { parseGLB } from '../src/engine/loaders/GLTF.js';

const ROOT = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const OUT_DIR = path.join( ROOT, 'public/models/enshrine' );
const WHEEL_SRC = path.join( OUT_DIR, 'source/mantra-wheel-source.jpg' );
const WHEEL_PNG = path.join( OUT_DIR, 'mantra-wheel.png' );
const MODEL_GLB = path.join( OUT_DIR, 'enshrinement.glb' );
const MANIFEST = path.join( OUT_DIR, 'manifest.json' );

const PROFILE = [
	[ 3.6, 0 ], [ 3.72, 0.35 ], [ 3.95, 1.0 ], [ 4.23, 2.0 ],
	[ 4.43, 3.1 ], [ 4.5, 4.0 ], [ 4.47, 4.75 ], [ 4.31, 5.35 ],
	[ 4.02, 5.8 ], [ 3.6, 6.0 ],
];
const WALL = 0.42;
const FLOOR_Y = 6.3 + WALL;
const TABLE = { top: FLOOR_Y + 1.08, x: 0, z: - 0.35 };
const WHEEL = {
	radius: 1.04,
	rim: 0.072,
	thickness: 0.13,
	x: 0,
	y: TABLE.top + 0.17 + 1.04,
	z: - 0.12,
	segments: 128,
};

function outerRadius( h ) {

	for ( let i = 1; i < PROFILE.length; i ++ ) {

		const a = PROFILE[ i - 1 ], b = PROFILE[ i ];
		if ( h <= b[ 1 ] ) {

			const t = Math.max( 0, ( h - a[ 1 ] ) / ( b[ 1 ] - a[ 1 ] ) );
			return a[ 0 ] + ( b[ 0 ] - a[ 0 ] ) * t;

		}

	}
	return PROFILE[ PROFILE.length - 1 ][ 0 ];

}

function bucket() {

	return { pos: [], nrm: [], uv: [], color: [], idx: [] };

}

function appendGeometry( target, geo ) {

	const base = target.pos.length / 3;
	const P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv;
	for ( let i = 0; i < P.count; i ++ ) {

		target.pos.push( P.getX( i ), P.getY( i ), P.getZ( i ) );
		target.nrm.push( N ? N.getX( i ) : 0, N ? N.getY( i ) : 1, N ? N.getZ( i ) : 0 );
		target.uv.push( U ? U.getX( i ) : 0, U ? U.getY( i ) : 0 );
		target.color.push( 1, 1, 1 );

	}
	if ( geo.index ) for ( let i = 0; i < geo.index.count; i ++ ) target.idx.push( base + geo.index.getX( i ) );
	else for ( let i = 0; i < P.count; i ++ ) target.idx.push( base + i );

}

function faceNormal( a, b, c ) {

	const ux = b[ 0 ] - a[ 0 ], uy = b[ 1 ] - a[ 1 ], uz = b[ 2 ] - a[ 2 ];
	const vx = c[ 0 ] - a[ 0 ], vy = c[ 1 ] - a[ 1 ], vz = c[ 2 ] - a[ 2 ];
	const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
	const l = Math.hypot( nx, ny, nz ) || 1;
	return [ nx / l, ny / l, nz / l ];

}

function applyMatrix4( m, x, y, z ) {

	const e = m.elements;
	return [
		e[ 0 ] * x + e[ 4 ] * y + e[ 8 ] * z + e[ 12 ],
		e[ 1 ] * x + e[ 5 ] * y + e[ 9 ] * z + e[ 13 ],
		e[ 2 ] * x + e[ 6 ] * y + e[ 10 ] * z + e[ 14 ],
	];

}

function transformNormal( nm, x, y, z ) {

	const e = nm.elements;
	const nx = e[ 0 ] * x + e[ 3 ] * y + e[ 6 ] * z;
	const ny = e[ 1 ] * x + e[ 4 ] * y + e[ 7 ] * z;
	const nz = e[ 2 ] * x + e[ 5 ] * y + e[ 8 ] * z;
	const l = Math.hypot( nx, ny, nz ) || 1;
	return [ nx / l, ny / l, nz / l ];

}

function signedVolume( pos, idx ) {

	let v = 0;
	for ( let i = 0; i < idx.length; i += 3 ) {

		const a = idx[ i ] * 3, b = idx[ i + 1 ] * 3, c = idx[ i + 2 ] * 3;
		const ax = pos[ a ], ay = pos[ a + 1 ], az = pos[ a + 2 ];
		const bx = pos[ b ], by = pos[ b + 1 ], bz = pos[ b + 2 ];
		const cx = pos[ c ], cy = pos[ c + 1 ], cz = pos[ c + 2 ];
		v += ax * ( by * cz - bz * cy ) + ay * ( bz * cx - bx * cz ) + az * ( bx * cy - by * cx );

	}
	return v / 6;

}

function flipWinding( idx ) {

	for ( let i = 0; i < idx.length; i += 3 ) {

		const t = idx[ i + 1 ];
		idx[ i + 1 ] = idx[ i + 2 ];
		idx[ i + 2 ] = t;

	}

}

// One altar table. No scrolls, rods, shelves or silk ties remain in the asset.
function buildTable() {

	const woodParts = [], goldParts = [];
	const top = new BoxGeometry( 3.25, 0.14, 1.18 );
	top.translate( TABLE.x, TABLE.top - 0.07, TABLE.z );
	woodParts.push( top );
	const apron = new BoxGeometry( 2.94, 0.25, 0.10 );
	apron.translate( 0, TABLE.top - 0.25, TABLE.z + 0.47 );
	woodParts.push( apron );
	for ( const x of [ - 1.40, 1.40 ] ) for ( const z of [ TABLE.z - 0.43, TABLE.z + 0.43 ] ) {

		const leg = new CylinderGeometry( 0.065, 0.09, TABLE.top - FLOOR_Y - 0.12, 12, 1, false );
		leg.translate( x, FLOOR_Y + ( TABLE.top - FLOOR_Y - 0.12 ) / 2, z );
		woodParts.push( leg );

	}

	// A low, restrained plinth and two rear supports hold the upright disc.
	const plinth = new BoxGeometry( 1.18, 0.16, 0.48 );
	plinth.translate( WHEEL.x, TABLE.top + 0.08, WHEEL.z - 0.04 );
	woodParts.push( plinth );
	for ( const x of [ - 0.62, 0.62 ] ) {

		const support = new BoxGeometry( 0.09, 1.54, 0.10 );
		support.translate( x, TABLE.top + 0.83, WHEEL.z - 0.13 );
		woodParts.push( support );

	}

	const trim = new BoxGeometry( 3.29, 0.035, 1.21 );
	trim.translate( TABLE.x, TABLE.top + 0.012, TABLE.z );
	goldParts.push( trim );
	const plinthTrim = new BoxGeometry( 1.23, 0.035, 0.52 );
	plinthTrim.translate( WHEEL.x, TABLE.top + 0.165, WHEEL.z - 0.04 );
	goldParts.push( plinthTrim );

	const wood = bucket(), gold = bucket();
	appendGeometry( wood, mergeGeometries( woodParts ) );
	appendGeometry( gold, mergeGeometries( goldParts ) );
	return { wood, gold };

}

// Restore the licensed, real sycee silhouette. The whole pavement is still baked
// into one indexed mesh and rendered in one draw call, not separate ingot objects.
async function loadYuanbao() {

	const buffer = await readFile( path.join( ROOT, 'public/models/props/yuanbao.glb' ) );
	const gltf = parseGLB( buffer.buffer.slice( buffer.byteOffset, buffer.byteOffset + buffer.byteLength ) );
	const base = bucket();
	const m = new Matrix4();
	const visit = ( index, parent ) => {

		const node = gltf.nodes[ index ];
		const local = new Matrix4().compose(
			new Vector3( ...node.t ), new Quaternion( ...node.r ), new Vector3( ...node.s )
		);
		const world = new Matrix4().multiplyMatrices( parent, local );
		const nm = new Matrix3().getNormalMatrix( world );
		const det = world.determinant();
		if ( node.mesh !== undefined ) for ( const primitive of gltf.meshes[ node.mesh ] ) {

			if ( primitive.mode !== 4 ) continue;
			const A = primitive.attributes;
			const P = A.POSITION.array, N = A.NORMAL?.array;
			const start = base.pos.length / 3;
			const vertexCount = P.length / 3;
			for ( let i = 0; i < vertexCount; i ++ ) {

				const [ x, y, z ] = applyMatrix4( world, P[ i * 3 ], P[ i * 3 + 1 ], P[ i * 3 + 2 ] );
				const n = N ? transformNormal( nm, N[ i * 3 ], N[ i * 3 + 1 ], N[ i * 3 + 2 ] ) : [ 0, 1, 0 ];
				base.pos.push( x, y, z );
				base.nrm.push( ...n );
				base.uv.push( 0, 0 );
				base.color.push( 1, 1, 1 );

			}
			const indices = primitive.indices || Array.from( { length: A.POSITION.count }, ( _, i ) => i );
			if ( det < 0 ) for ( let i = 0; i < indices.length; i += 3 ) base.idx.push( start + indices[ i ], start + indices[ i + 2 ], start + indices[ i + 1 ] );
			else for ( const v of indices ) base.idx.push( start + v );

		}
		for ( const child of node.children ) visit( child, world );

	};
	for ( const root of gltf.roots ) visit( root, new Matrix4() );
	return base;

}

function normalizeYuanbao( b ) {

	let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = - Infinity, maxY = - Infinity, maxZ = - Infinity;
	for ( let i = 0; i < b.pos.length; i += 3 ) {

		minX = Math.min( minX, b.pos[ i ] ); maxX = Math.max( maxX, b.pos[ i ] );
		minY = Math.min( minY, b.pos[ i + 1 ] ); maxY = Math.max( maxY, b.pos[ i + 1 ] );
		minZ = Math.min( minZ, b.pos[ i + 2 ] ); maxZ = Math.max( maxZ, b.pos[ i + 2 ] );

	}
	const cx = ( minX + maxX ) / 2, cz = ( minZ + maxZ ) / 2;
	const scale = 0.40 / Math.max( maxX - minX, maxZ - minZ );
	for ( let i = 0; i < b.pos.length; i += 3 ) {

		b.pos[ i ] = ( b.pos[ i ] - cx ) * scale;
		b.pos[ i + 1 ] = ( b.pos[ i + 1 ] - minY ) * scale;
		b.pos[ i + 2 ] = ( b.pos[ i + 2 ] - cz ) * scale;

	}
	if ( signedVolume( b.pos, b.idx ) < 0 ) flipWinding( b.idx );
	return b;

}

function buildIngotFloor( ingot ) {

	const b = bucket();
	const radius = outerRadius( WALL ) - WALL - 0.17;
	const stepX = 0.32, stepZ = 0.24;
	let seed = 7;
	const rnd = () => ( seed = ( seed * 16807 ) % 2147483647 ) / 2147483647;
	const m = new Matrix4(), q = new Quaternion(), e = new Euler(), p = new Vector3(), s = new Vector3();
	const baseCount = ingot.pos.length / 3;
	let ingots = 0;
	for ( let x = - radius; x <= radius; x += stepX ) for ( let z = - radius; z <= radius; z += stepZ ) {

		const row = Math.round( ( z + radius ) / stepZ );
		const px = x + ( row % 2 ) * stepX * 0.5 + ( rnd() - 0.5 ) * 0.025;
		const pz = z + ( rnd() - 0.5 ) * 0.018;
		if ( px * px + pz * pz > radius * radius ) continue;
		e.set( 0, ( rnd() - 0.5 ) * 0.38, 0 );
		q.setFromEuler( e );
		p.set( px, FLOOR_Y + 0.018, pz );
		s.setScalar( 0.94 + rnd() * 0.12 );
		m.compose( p, q, s );
		const nm = new Matrix3().getNormalMatrix( m );
		const tone = 0.93 + rnd() * 0.07, warm = 0.95 + rnd() * 0.05;
		const start = b.pos.length / 3;
		for ( let i = 0; i < baseCount; i ++ ) {

			const [ tx, ty, tz ] = applyMatrix4( m, ingot.pos[ i * 3 ], ingot.pos[ i * 3 + 1 ], ingot.pos[ i * 3 + 2 ] );
			const [ nx, ny, nz ] = transformNormal( nm, ingot.nrm[ i * 3 ], ingot.nrm[ i * 3 + 1 ], ingot.nrm[ i * 3 + 2 ] );
			b.pos.push( tx, ty, tz );
			b.nrm.push( nx, ny, nz );
			b.uv.push( 0, 0 );
			b.color.push( tone, warm, warm * 0.97 );

		}
		for ( const v of ingot.idx ) b.idx.push( start + v );
		ingots ++;

	}
	b.ingots = ingots;
	return b;

}

// Upright gold disc in the XY plane, facing +Z. The text face is recessed,
// with a raised double rim, real side thickness and a closed plain back.
function buildMantraWheel() {

	const b = bucket();
	const R = WHEEL.radius, rIn = R - WHEEL.rim;
	const cx = WHEEL.x, cy = WHEEL.y;
	const zFront = WHEEL.z + WHEEL.thickness / 2;
	const zBack = WHEEL.z - WHEEL.thickness / 2;
	const zText = zFront - 0.022;
	const P = ( r, a, z ) => [ cx + r * Math.cos( a ), cy + r * Math.sin( a ), z ];
	const UV = ( p ) => [ ( p[ 0 ] - cx + R ) / ( 2 * R ), ( cy - p[ 1 ] + R ) / ( 2 * R ) ];
	const FLAT = [ 0.025, 0.025 ];
	const tri = ( a, c, d, ua, uc, ud, want ) => {

		let n = faceNormal( a, c, d );
		if ( n[ 0 ] * want[ 0 ] + n[ 1 ] * want[ 1 ] + n[ 2 ] * want[ 2 ] < 0 ) {

			[ c, d ] = [ d, c ];
			[ uc, ud ] = [ ud, uc ];
			n = [ - n[ 0 ], - n[ 1 ], - n[ 2 ] ];

		}
		for ( const [ p, uv ] of [ [ a, ua ], [ c, uc ], [ d, ud ] ] ) {

			b.pos.push( ...p );
			b.nrm.push( ...n );
			b.uv.push( ...uv );
			b.color.push( 1, 1, 1 );

		}

	};
	const front = [ 0, 0, 1 ], back = [ 0, 0, - 1 ];
	const N = WHEEL.segments;
	for ( let s = 0; s < N; s ++ ) {

		const a0 = s / N * Math.PI * 2, a1 = ( s + 1 ) / N * Math.PI * 2;
		const center = [ cx, cy, zText ];
		const p0 = P( rIn, a0, zText ), p1 = P( rIn, a1, zText );
		tri( center, p0, p1, UV( center ), UV( p0 ), UV( p1 ), front );

		// Two raised concentric gold lips around the recessed text.
		for ( const [ ra, rb, za, zb ] of [ [ rIn, rIn + 0.020, zText, zFront ], [ rIn + 0.020, R, zFront, zFront ] ] ) {

			const i0 = P( ra, a0, za ), i1 = P( ra, a1, za );
			const o0 = P( rb, a0, zb ), o1 = P( rb, a1, zb );
			tri( i0, o0, o1, FLAT, FLAT, FLAT, front );
			tri( i0, o1, i1, FLAT, FLAT, FLAT, front );

		}

		const f0 = P( R, a0, zFront ), f1 = P( R, a1, zFront );
		const b0 = P( R, a0, zBack ), b1 = P( R, a1, zBack );
		const mid = ( a0 + a1 ) / 2;
		const outward = [ Math.cos( mid ), Math.sin( mid ), 0 ];
		tri( b0, b1, f1, FLAT, FLAT, FLAT, outward );
		tri( b0, f1, f0, FLAT, FLAT, FLAT, outward );
		tri( [ cx, cy, zBack ], b1, b0, FLAT, FLAT, FLAT, back );

	}
	for ( let i = 0; i < b.pos.length / 3; i ++ ) b.idx.push( i );
	return b;

}

function writeGLB( { primitives, images, extras } ) {

	const binChunks = [], bufferViews = [], accessors = [];
	let binLength = 0;
	const align4 = () => {

		const pad = ( 4 - ( binLength % 4 ) ) % 4;
		if ( pad ) { binChunks.push( Buffer.alloc( pad ) ); binLength += pad; }

	};
	const view = ( buffer, target ) => {

		align4();
		const bv = { buffer: 0, byteOffset: binLength, byteLength: buffer.byteLength };
		if ( target ) bv.target = target;
		const index = bufferViews.length;
		bufferViews.push( bv );
		binChunks.push( buffer );
		binLength += buffer.byteLength;
		return index;

	};
	const accessor = ( array, type, componentType, count, extra = {}, target = 34962 ) => {

		const bytes = Buffer.from( array.buffer, array.byteOffset, array.byteLength );
		const index = accessors.length;
		accessors.push( { bufferView: view( bytes, target ), componentType, count, type, ...extra } );
		return index;

	};

	const meshes = [], nodes = [], gltfMaterials = [];
	for ( const primitive of primitives ) {

		const positions = new Float32Array( primitive.data.pos );
		const normals = new Float32Array( primitive.data.nrm );
		const uvs = new Float32Array( primitive.data.uv );
		const colors = new Float32Array( primitive.data.color );
		const indices = new Uint32Array( primitive.data.idx );
		let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = - Infinity, maxY = - Infinity, maxZ = - Infinity;
		for ( let i = 0; i < positions.length; i += 3 ) {

			minX = Math.min( minX, positions[ i ] ); maxX = Math.max( maxX, positions[ i ] );
			minY = Math.min( minY, positions[ i + 1 ] ); maxY = Math.max( maxY, positions[ i + 1 ] );
			minZ = Math.min( minZ, positions[ i + 2 ] ); maxZ = Math.max( maxZ, positions[ i + 2 ] );

		}
		const attributes = {
			POSITION: accessor( positions, 'VEC3', 5126, positions.length / 3, { min: [ minX, minY, minZ ], max: [ maxX, maxY, maxZ ] } ),
			NORMAL: accessor( normals, 'VEC3', 5126, normals.length / 3 ),
			TEXCOORD_0: accessor( uvs, 'VEC2', 5126, uvs.length / 2 ),
		};
		if ( primitive.vertexColors ) attributes.COLOR_0 = accessor( colors, 'VEC3', 5126, colors.length / 3 );
		const indexAccessor = accessor( indices, 'SCALAR', 5125, indices.length, {}, 34963 );
		gltfMaterials.push( primitive.material );
		meshes.push( { name: primitive.name, primitives: [ { attributes, indices: indexAccessor, material: gltfMaterials.length - 1, mode: 4 } ] } );
		nodes.push( { name: primitive.name, mesh: meshes.length - 1 } );

	}

	const imageViews = images.map( ( image ) => view( image.bytes, undefined ) );
	const json = {
		asset: { version: '2.0', generator: 'Baita enshrinement baker' },
		scene: 0,
		scenes: [ { name: 'Enshrinement', nodes: nodes.map( ( _, i ) => i ) } ],
		nodes, meshes, materials: gltfMaterials,
		buffers: [ { byteLength: binLength } ], bufferViews, accessors,
		images: images.map( ( image, i ) => ( { name: image.name, mimeType: 'image/png', bufferView: imageViews[ i ] } ) ),
		samplers: images.map( () => ( { magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 } ) ),
		textures: images.map( ( _, i ) => ( { sampler: i, source: i } ) ),
		extras,
	};
	align4();
	json.buffers[ 0 ].byteLength = binLength;
	const jsonBuffer = Buffer.from( JSON.stringify( json ), 'utf8' );
	const jsonPad = ( 4 - ( jsonBuffer.byteLength % 4 ) ) % 4;
	const jsonChunk = Buffer.concat( [ jsonBuffer, Buffer.alloc( jsonPad, 0x20 ) ] );
	const bin = Buffer.concat( binChunks );
	const total = 12 + 8 + jsonChunk.byteLength + 8 + bin.byteLength;
	const glb = Buffer.alloc( total );
	glb.writeUInt32LE( 0x46546C67, 0 );
	glb.writeUInt32LE( 2, 4 );
	glb.writeUInt32LE( total, 8 );
	glb.writeUInt32LE( jsonChunk.byteLength, 12 );
	glb.writeUInt32LE( 0x4E4F534A, 16 );
	jsonChunk.copy( glb, 20 );
	const binHead = 20 + jsonChunk.byteLength;
	glb.writeUInt32LE( bin.byteLength, binHead );
	glb.writeUInt32LE( 0x004E4942, binHead + 4 );
	bin.copy( glb, binHead + 8 );
	return { glb, json };

}

await mkdir( OUT_DIR, { recursive: true } );
const wheelBake = spawnSync( 'swift', [ path.join( ROOT, 'tools/bake-mantra-wheel.swift' ), WHEEL_SRC, WHEEL_PNG ], { stdio: 'inherit' } );
if ( wheelBake.status !== 0 ) throw new Error( 'mantra wheel bake failed' );

const table = buildTable();
const ingotFloor = buildIngotFloor( normalizeYuanbao( await loadYuanbao() ) );
const wheel = buildMantraWheel();
const materials = [
	{ name: 'CarvedSandalwood', doubleSided: false, pbrMetallicRoughness: { baseColorFactor: [ 0.263, 0.140, 0.058, 1 ], metallicFactor: 0, roughnessFactor: 0.62 } },
	{ name: 'GildedFittings', doubleSided: false, pbrMetallicRoughness: { baseColorFactor: [ 0.792, 0.435, 0.100, 1 ], metallicFactor: 0.85, roughnessFactor: 0.4 } },
	{ name: 'GoldIngots', doubleSided: false, pbrMetallicRoughness: { baseColorFactor: [ 0.792, 0.435, 0.100, 1 ], metallicFactor: 0.55, roughnessFactor: 0.3 } },
	{ name: 'MantraWheel', doubleSided: false, pbrMetallicRoughness: { baseColorFactor: [ 1, 1, 1, 1 ], metallicFactor: 0, roughnessFactor: 0.42, baseColorTexture: { index: 0, texCoord: 0 } } },
];
const extras = {
	format: 'baita-enshrinement-v2',
	ingots: ingotFloor.ingots,
	ingotSource: 'licensed yuanbao.glb, merged static pavement',
	wheel: { source: '寶篋印陀羅尼咒輪（悉曇，牟尼佛法流通網），金地朱砂重制', radius: WHEEL.radius, upright: true },
};
const wheelPng = await readFile( WHEEL_PNG );
const parts = [
	{ name: 'CarvedStand', data: table.wood, material: materials[ 0 ] },
	{ name: 'GoldFittings', data: table.gold, material: materials[ 1 ] },
	{ name: 'IngotFloor', data: ingotFloor, material: materials[ 2 ], vertexColors: true },
	{ name: 'MantraWheel', data: wheel, material: materials[ 3 ] },
];
const { glb, json } = writeGLB( { primitives: parts, images: [ { name: 'mantra-wheel', bytes: wheelPng } ], extras } );
await writeFile( MODEL_GLB, glb );
const manifest = {
	...extras,
	model: {
		file: 'enshrinement.glb', bytes: glb.byteLength,
		vertices: parts.reduce( ( n, p ) => n + p.data.pos.length / 3, 0 ),
		triangles: parts.reduce( ( n, p ) => n + p.data.idx.length / 3, 0 ),
		primitives: json.meshes.map( ( m ) => m.name ),
	},
	wheelFile: { file: 'mantra-wheel.png', bytes: wheelPng.byteLength },
};
await writeFile( MANIFEST, JSON.stringify( manifest, null, 2 ) + '\n' );
const statGLB = await stat( MODEL_GLB );
console.log( `model ${ ( statGLB.size / 1024 / 1024 ).toFixed( 2 ) } MB, ${ extras.ingots } real sycees in one mesh` );
console.log( `vertices ${ manifest.model.vertices }, triangles ${ manifest.model.triangles }` );
