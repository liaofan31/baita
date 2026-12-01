import { Group, Mesh, BufferGeometry, BufferAttribute, Matrix3, Matrix4, Quaternion, Vector3 } from '../engine/index.js';
import { loadGLB, decodeImage } from '../engine/loaders/GLTF.js';
import { Texture } from '../engine/gpu/Texture.js';
import { generateMipmaps } from '../engine/gpu/Mipmaps.js';
import { commonModule } from '../engine/render/wgsl/common.js';
import { standard } from '../materials/Materials.js';
import { Builder } from './village/GeoBuilder.js';
import { lin, HARD } from './Props.js';

export const BUDDHA_POSITION = { x: -35, z: -505 };
export const BUDDHA_HEIGHT = 58;
const STONE = lin( 0xb9ad98 );
const GOLD = lin( 0xd4aa52 );
const SD = ( seed = 0.4 ) => [ seed, 0.35, 0, 0 ];

// Eleanie, "Shakyamuni Buddha statue Weathered Stone", BlenderKit Royalty Free.
// Authored Blender asset, not a photogrammetry/scan asset.
// Source: https://www.blenderkit.com/asset-gallery-detail/899a6242-bb33-484b-a5a8-eadf6be99aa3/
export class BuddhaStatue {
	constructor( { scene, terrain, colliders, materials, textures } ) {
		this.terrain = terrain;
		this.group = new Group();
		this.group.name = 'ShakyamuniBuddha';
		this.model = new Group();
		this.model.name = 'ShakyamuniBuddhaModel';
		this.loaded = false;
		this.error = null;
		this.meshes = [];
		const x = BUDDHA_POSITION.x, z = BUDDHA_POSITION.z;
		const y = terrain.heightAt( x, z ) + 0.12;
		this.baseY = y;
		// Only a small summit foundation is levelled; the original ridge remains intact.
		terrain.flatten( x, z, 20, y, 5 );
		this.group.position.set( x, y, z );
		// The authored model's face is about 10 degrees off local +Z.
		// Aim that facial axis toward the White Dagoba courtyard.
		this.group.rotation.y = Math.atan2( 41.5 - x, -111 - z ) + Math.PI / 18;
		this._buildPedestal( materials, textures );
		this.group.add( this.model );
		scene.add( this.group );
		colliders.addCylinder( x, z, 15, y, y + 5, { tag: 'buddhaPedestal' } );
		this.ready = this._load();
	}

	_buildPedestal( materials, textures ) {
		const B = new Builder();
		B.cyl( 'stone', 0, 0.45, 0, 15.5, 16.5, 0.9, { segs: 64, tint: STONE, data: SD( 0.2 ) } );
		B.cyl( 'stone', 0, 1.25, 0, 14.4, 15.2, 0.7, { segs: 64, tint: STONE, data: SD( 0.3 ) } );
		B.cyl( 'stone', 0, 2.25, 0, 13.4, 14.2, 1.3, { segs: 64, tint: lin( 0xe7dfcd ), data: SD( 0.4 ) } );
		B.cyl( 'hard', 0, 3.05, 0, 13.3, 13.5, 0.3, { segs: 64, tint: GOLD, data: HARD( 0.4, 0, 0.55, 0.45 ) } );
		for ( let i = 0; i < 32; i ++ ) {
			const a = i / 32 * Math.PI * 2;
			B.lathe( 'stone', Math.cos( a ) * 12.4, 3.1, Math.sin( a ) * 12.4,
				[ [ 0.3, 0 ], [ 0.75, 0.35 ], [ 0.65, 0.9 ], [ 0.1, 1.5 ] ],
				{ segs: 8, sx: 1, sz: 0.65, ry: -a, tint: lin( 0xeee6d5 ), data: SD( i / 32 ) } );
		}
		for ( const key of [ 'stone', 'hard' ] ) {
			const mesh = new Mesh( B.batches[ key ].build(), materials[ key ] );
			mesh.name = `buddha_pedestal_${ key }`;
			mesh.castShadow = true;
			mesh.receiveShadow = true;
			mesh.onBeforeRender = () => textures.bake();
			this.group.add( mesh );
		}
	}

	async _texture( gltf, info, srgb, cache ) {
		if ( ! info ) return null;
		const source = gltf.textures[ info.index ].source;
		const key = `${ source }:${ srgb }`;
		if ( cache.has( key ) ) return cache.get( key );
		const promise = ( async () => {
			const image = gltf.images[ source ];
			const px = await decodeImage( image.bytes, image.mimeType );
			const texture = new Texture( {
				label: `buddha_${ source }_${ srgb ? 'albedo' : 'data' }`,
				width: px.width, height: px.height,
				format: srgb ? 'rgba8unorm-srgb' : 'rgba8unorm',
				data: px.data, mips: true, usage: [ 'sample', 'copyDst' ], sampler: 'anisoRepeat',
			} );
			texture.getGPU();
			generateMipmaps( texture );
			return texture;
		} )();
		cache.set( key, promise );
		return promise;
	}

	async _materials( gltf ) {
		const cache = new Map(), result = [];
		for ( let i = 0; i < gltf.materials.length; i ++ ) {
			const gm = gltf.materials[ i ], pbr = gm.pbrMetallicRoughness || {};
			const [ albedo, orm, normal ] = await Promise.all( [
				this._texture( gltf, pbr.baseColorTexture, true, cache ),
				this._texture( gltf, pbr.metallicRoughnessTexture, false, cache ),
				this._texture( gltf, gm.normalTexture, false, cache ),
			] );
			const textures = {};
			if ( albedo ) textures.buddhaAlbedo = albedo;
			if ( orm ) textures.buddhaOrm = orm;
			if ( normal ) textures.buddhaNormal = normal;
			result[ i ] = standard( {
				name: `Shakyamuni_${ gm.name || i }`,
				modules: [ commonModule ], textures,
				color: pbr.baseColorFactor ? pbr.baseColorFactor.slice( 0, 3 ) : [ 0.65, 0.53, 0.32 ],
				roughness: pbr.roughnessFactor ?? 0.72,
				metalness: pbr.metallicFactor ?? 0.3,
				side: gm.doubleSided ? 'double' : 'front',
				defines: { HAS_ALBEDO: albedo ? 1 : 0, HAS_ORM: orm ? 1 : 0, HAS_NORMAL: normal ? 1 : 0 },
				surface: /* wgsl */`
#if HAS_ALBEDO
	s.albedo *= textureSample( buddhaAlbedo, smpAnisoRepeat, in.uv ).rgb;
#endif
#if HAS_ORM
	let orm = textureSample( buddhaOrm, smpAnisoRepeat, in.uv );
	s.roughness *= orm.g;
	s.metalness *= orm.b;
#endif
#if HAS_NORMAL
	let nm = textureSample( buddhaNormal, smpAnisoRepeat, in.uv ).xyz * 2.0 - 1.0;
	s.normal = perturbNormalByMap( in.P, in.N, in.uv, nm );
#endif
`,
			} );
		}
		return result;
	}

	async _load() {
		try {
			const gltf = await loadGLB( `${ import.meta.env.BASE_URL || '/' }models/buddha/shakyamuni.glb` );
			const materials = await this._materials( gltf );
			const fallback = materials[ 0 ] || standard( { name: 'ShakyamuniFallback', color: [ 0.65, 0.53, 0.32 ], roughness: 0.72, metalness: 0.3 } );
			const parts = [];
			const visit = ( index, parent ) => {
				const node = gltf.nodes[ index ];
				const local = new Matrix4().compose( new Vector3( ...node.t ), new Quaternion( ...node.r ), new Vector3( ...node.s ) );
				const world = new Matrix4().multiplyMatrices( parent, local );
				if ( node.mesh !== undefined ) for ( const primitive of gltf.meshes[ node.mesh ] ) {
					if ( primitive.mode !== 4 ) continue;
					const geometry = new BufferGeometry(), A = primitive.attributes;
					geometry.setAttribute( 'position', new BufferAttribute( A.POSITION.array.slice(), 3 ).applyMatrix4( world ) );
					if ( A.NORMAL ) geometry.setAttribute( 'normal', new BufferAttribute( A.NORMAL.array.slice(), 3 ).applyNormalMatrix( new Matrix3().getNormalMatrix( world ) ) );
					else geometry.computeVertexNormals();
					if ( A.TEXCOORD_0 ) geometry.setAttribute( 'uv', new BufferAttribute( Float32Array.from( A.TEXCOORD_0.array ), 2 ) );
					if ( primitive.indices ) geometry.setIndex( new BufferAttribute( primitive.indices.slice(), 1 ) );
					parts.push( { geometry, material: materials[ primitive.material ] || fallback } );
				}
				for ( const child of node.children ) visit( child, world );
			};
			for ( const root of gltf.roots ) visit( root, new Matrix4() );
			if ( ! parts.length ) throw new Error( 'Buddha model has no triangle meshes' );
			let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
			for ( const { geometry } of parts ) {
				const p = geometry.attributes.position;
				for ( let i = 0; i < p.count; i ++ ) {
					const x = p.getX( i ), y = p.getY( i ), z = p.getZ( i );
					minX = Math.min( minX, x ); minY = Math.min( minY, y ); minZ = Math.min( minZ, z );
					maxX = Math.max( maxX, x ); maxY = Math.max( maxY, y ); maxZ = Math.max( maxZ, z );
				}
			}
			const scale = BUDDHA_HEIGHT / ( maxY - minY ), cx = ( minX + maxX ) / 2, cz = ( minZ + maxZ ) / 2;
			for ( const { geometry, material } of parts ) {
				const p = geometry.attributes.position;
				for ( let i = 0; i < p.count; i ++ ) p.setXYZ( i, ( p.getX( i ) - cx ) * scale, ( p.getY( i ) - minY ) * scale + 4.0, ( p.getZ( i ) - cz ) * scale );
			p.needsUpdate = true;
			geometry.computeBoundingBox();
			geometry.computeBoundingSphere();
				const mesh = new Mesh( geometry, material );
				mesh.name = 'buddha_shakyamuni_surface';
				mesh.castShadow = true;
				mesh.receiveShadow = true;
				this.model.add( mesh );
				this.meshes.push( mesh );
			}
			this.loaded = true;
		} catch ( error ) {
			this.error = error.message;
			console.error( 'Shakyamuni Buddha: load failed', error );
		}
	}
}
