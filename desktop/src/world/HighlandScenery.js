import { Group, Mesh } from '../engine/index.js';
import { Builder } from './village/GeoBuilder.js';
import { lin } from './Props.js';
import { mulberry32 } from '../util/Noise.js';
import { MERIT_FIELD_POSITION } from './MeritField.js';

const STONE = ( seed = 0.4 ) => [ seed, 0.7, 0, 0 ];
const WOOD = ( seed = 0.4 ) => [ seed, 0.3, 0.8, 0.65 ];
const COLORS = {
	snow: lin( 0xf1f3ef ),
	rock: lin( 0x77766f ),
	rockDark: lin( 0x535650 ),
	grass: lin( 0x7f8c52 ),
	grassDark: lin( 0x4f633f ),
	trunk: lin( 0x67513b ),
	pine: lin( 0x355346 ),
	pineLight: lin( 0x4f6951 ),
	gold: lin( 0xe0b84f ),
	white: lin( 0xf3ead8 ),
	blue: lin( 0x3d6f9d ),
	red: lin( 0xa33b32 ),
	green: lin( 0x497653 ),
	mani: lin( 0x938979 ),
};

// A small, bounded ecological layer. The original Tidewater terrain supplies
// the mountains; only the belt outside the construction terrace is generated.
export class HighlandScenery {
	constructor( { scene, terrain, field, materials, textures } ) {
		this.scene = scene;
		this.terrain = terrain;
		this.field = field;
		this.materials = materials;
		this.textures = textures;
		this.group = new Group();
		this.group.name = 'HighlandScenery';
		this.ecology = null;
		this.ecologyRing = - 1;
		this.ecologyPoints = [];
		scene.add( this.group );
		field.scenery = this;
		field.onExpand = () => this.refresh();
		this.refresh();
	}

	get biomeName() {
		const r = this.field.ring;
		if ( r >= 14 ) return '雪山花甸 · 经幡香柏林';
		if ( r >= 8 ) return '玛尼石径 · 高原香柏林';
		if ( r >= 4 ) return '高原香柏 · 野花草甸';
		return '高原草甸 · 金色野花';
	}

	_meshBuilder( B, parent, prefix, shadows = true ) {
		for ( const key of Object.keys( B.batches ) ) {
			const batch = B.batches[ key ];
			if ( ! batch.vcount ) continue;
			const mesh = new Mesh( batch.build(), this.materials[ key ] );
			mesh.name = `${ prefix }_${ key }`;
			mesh.castShadow = shadows;
			mesh.receiveShadow = true;
			mesh.frustumCulled = false;
			mesh.onBeforeRender = () => this.textures.bake();
			parent.add( mesh );
		}
	}

	_isFree( x, z, margin = 5 ) {
		const lx = x - MERIT_FIELD_POSITION.x, lz = z - MERIT_FIELD_POSITION.z;
		if ( Math.max( Math.abs( lx ), Math.abs( lz ) ) < this.field.platformHalf + margin ) return false;
		if ( Math.hypot( x - 41.5, z + 111 ) < 66 ) return false;
		return this.terrain.heightAt( x, z ) > 0.35;
	}

	_site( rand, min = 9, width = 38 ) {
		for ( let attempt = 0; attempt < 24; attempt ++ ) {
			const half = this.field.platformHalf;
			const edge = half + min + rand() * width;
			const along = ( rand() * 2 - 1 ) * ( half + min + width * 0.65 );
			const side = Math.floor( rand() * 4 );
			const x = MERIT_FIELD_POSITION.x + ( side < 2 ? ( side ? edge : - edge ) : along );
			const z = MERIT_FIELD_POSITION.z + ( side >= 2 ? ( side === 3 ? edge : - edge ) : along );
			if ( this._isFree( x, z ) ) return { x, z, y: this.terrain.heightAt( x, z ) };
		}
		return null;
	}

	_grass( B, p, rand, flowers = false ) {
		const h = 0.35 + rand() * 0.55;
		for ( let i = 0; i < 3; i ++ ) B.box( 'stone', p.x + ( rand() - 0.5 ) * 0.32, p.y + h / 2, p.z + ( rand() - 0.5 ) * 0.32, 0.07, h, 0.07, {
			ry: rand() * Math.PI, rz: ( rand() - 0.5 ) * 0.35,
			tint: i === 0 ? COLORS.grass : COLORS.grassDark, data: STONE( rand() ),
		} );
		if ( flowers ) {
			const tint = this.field.ring >= 14 && rand() > 0.48 ? COLORS.white : COLORS.gold;
			B.cyl( 'stone', p.x, p.y + h * 0.8, p.z, 0.18, 0.08, 0.12, { segs: 7, tint, data: STONE( rand() ) } );
		}
	}

	_tree( B, p, rand ) {
		const h = 4.8 + rand() * 4.5;
		B.cyl( 'wood', p.x, p.y - 0.12, p.z, 0.12, 0.23, h * 0.66, { segs: 7, tint: COLORS.trunk, data: WOOD( rand() ) } );
		for ( let j = 0; j < 3; j ++ ) {
			const level = h * ( 0.25 + j * 0.2 ), r = h * ( 0.25 - j * 0.05 );
			B.cyl( 'stone', p.x, p.y + level, p.z, 0.03, r, h * 0.42, {
				segs: 9, tint: j === 1 ? COLORS.pineLight : COLORS.pine, data: STONE( rand() ),
			} );
		}
	}

	_mani( B, p, rand ) {
		let y = p.y;
		for ( let j = 0; j < 3; j ++ ) {
			const w = 1.35 - j * 0.26, h = 0.34 + rand() * 0.16;
			B.box( 'stone', p.x + ( rand() - 0.5 ) * 0.16, y + h / 2, p.z, w, h, 0.85 - j * 0.1, {
				ry: ( rand() - 0.5 ) * 0.32, tint: j === 1 ? COLORS.mani : COLORS.rock, data: STONE( rand() ),
			} );
			y += h;
		}
		B.box( 'stone', p.x, y + 0.025, p.z - 0.431, 0.56, 0.055, 0.025, { tint: COLORS.blue, data: STONE( 0.5 ) } );
	}

	_prayerFlags( B, p, rand ) {
		const h = 4.2 + rand() * 1.6, length = 8 + rand() * 4;
		const z = p.z, x = p.x;
		for ( const sx of [ x - length / 2, x + length / 2 ] ) {
			if ( ! this._isFree( sx, z, 2 ) ) return;
			const y = this.terrain.heightAt( sx, z );
			B.cyl( 'wood', sx, y - 0.15, z, 0.055, 0.09, h + 0.15, { segs: 7, tint: COLORS.trunk, data: WOOD( rand() ) } );
		}
		B.rod( 'wood', [ x - length / 2, p.y + h, z ], [ x + length / 2, p.y + h - 0.4, z ], 0.018, 0.018, { segs: 5, tint: COLORS.trunk, data: WOOD( 0.4 ) } );
		const flags = [ COLORS.blue, COLORS.white, COLORS.red, COLORS.green, COLORS.gold ];
		for ( let i = 0; i < 10; i ++ ) {
			const t = ( i + 0.5 ) / 10;
			B.box( 'stone', x + ( t - 0.5 ) * length, p.y + h - t * 0.4 - 0.34, z, length / 15, 0.58, 0.035, {
				ry: ( rand() - 0.5 ) * 0.2, tint: flags[ i % 5 ], data: STONE( rand() ),
			} );
		}
	}

	refresh() {
		// 景致只由 ring 决定。同尺寸福地来回切换沿用同一批网格，避免每次
		// 点击都销毁、重建几何和 GPU 缓冲；扩建后 ring 改变才刷新。
		if ( this.ecology && this.ecologyRing === this.field.ring ) return;
		this.ecologyRing = this.field.ring;
		if ( this.ecology ) {
			this.group.remove( this.ecology );
			this.ecology.traverse( ( o ) => { if ( o.isMesh ) o.geometry.dispose(); } );
		}
		this.ecology = new Group();
		this.ecology.name = `MeritEcology_ring_${ this.field.ring }`;
		this.ecologyPoints = [];
		const B = new Builder(), rand = mulberry32( 0x51f15e );
		const addSites = ( count, fn, min = 9, width = 38 ) => {
			for ( let i = 0; i < count; i ++ ) {
				const p = this._site( rand, min, width );
				if ( ! p ) continue;
				fn( B, p, rand );
				this.ecologyPoints.push( p );
			}
		};
		addSites( 190, ( b, p, r ) => this._grass( b, p, r, false ) );
		addSites( 72, ( b, p, r ) => this._grass( b, p, r, true ) );
		if ( this.field.ring >= 4 ) addSites( 28, ( b, p, r ) => this._tree( b, p, r ), 14, 34 );
		if ( this.field.ring >= 8 ) {
			addSites( 18, ( b, p, r ) => this._mani( b, p, r ), 10, 26 );
			addSites( 6, ( b, p, r ) => this._prayerFlags( b, p, r ), 18, 24 );
		}
		if ( this.field.ring >= 14 ) addSites( 42, ( b, p, r ) => this._grass( b, p, r, true ), 8, 48 );
		this._meshBuilder( B, this.ecology, 'highland_ecology' );
		this.group.add( this.ecology );
		this.field.onChange?.();
	}
}
