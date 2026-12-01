import { Group, Mesh, Vector3 } from '../engine/index.js';
import { Builder, planePart, sagPoints, slabPart } from './village/GeoBuilder.js';
import { lin } from './Props.js';
import { addApprovedCrownBase, addApprovedCrownTop, CROWN_SKIRT_TOP } from './CrownGeometry.js';

// Ribu Monastery's Thousand-Buddha White Stupa, cross-checked against the
// Buton Mahabodhi-stupa proportional canon supplied by the user. D = 9 m;
// one small unit = D/20 = 0.45 m. The 56-unit canon is 25.2 m high and the
// separately counted stone platform adds 1.8 m, giving 27 m overall.
// Photographs document the 1992 reconstruction, not a modern measured survey
// of the destroyed 1359 original. Ambiguous crown subdivisions are identified
// below as interpretive allocations rather than original measured dimensions.
export const PAGODA_POSITION = { x: 41.5, z: -111.0 };
export const PAGODA_CANON = Object.freeze( { D: 9, unit: 0.45, canonHeight: 25.2, platformHeight: 1.8, height: 27 } );

export const PAGODA_STEPS = [
	{ name: '另计台基与南侧踏步', short: '台基', craft: '石块垒砌 · 找平', height: 1.8, description: '台基在布顿五十六小分量度之外另计。本模型取高一点八米，使十善座至珠尖二十五点二米与文献所记约二十七米通高闭合；一点八米是对勘采用值，不是原塔实测值。' },
	{ name: '十善座', short: '十善座', craft: '一小分 · 二十五小分阔', height: 2.25, description: '十善座高一小分、阔二十五小分，即高零点四五米、阔十一点二五米。自十善座底至顶珠尖的五十六小分由此起算。' },
	{ name: '大菩提塔第一阶', short: '第一阶', craft: '高二 · 阔二十四', height: 3.15, description: '第一方形阶基高二小分、阔二十四小分。四层方阶逐层收进，是布顿大菩提塔体系，不再使用妙应寺三层折角须弥座。' },
	{ name: '大菩提塔第二阶', short: '第二阶', craft: '高二 · 阔二十二', height: 4.05, description: '第二阶高二小分、阔二十二小分，与上下阶保持明确的两小分级差。' },
	{ name: '大菩提塔第三阶', short: '第三阶', craft: '高二 · 阔二十', height: 4.95, description: '第三阶高二小分、阔二十小分。方形阶基以薄压顶和束腰分缝表现石砌层次，不改变经典控制尺寸。' },
	{ name: '大菩提塔第四阶', short: '第四阶', craft: '高二 · 阔十八', height: 5.85, description: '第四阶高二小分、阔十八小分。四层方阶至此完成，上承十七小分阔的圆形瓶座。' },
	{ name: '瓶座', short: '瓶座', craft: '高一 · 阔十七', height: 6.3, description: '瓶座高一小分、阔十七小分，完成方阶基到圆塔瓶的过渡。' },
	{ name: '布顿瓶形塔身', short: '塔瓶', craft: '十六 → 二十 → 十六', height: 12.3, description: '塔瓶高十三又三分之一小分，底、腹、顶直径依次为十六、二十、十六小分。最大腹径九米，最阔处位于中上腹；不是妙应寺式宽直腹覆钵。' },
	{ name: '八山之座与八山平头', short: '八山平头', craft: '高一与一又三分之二 · 佛眼', height: 13.5, description: '八山之座高一小分、阔八小分；平头高一又三分之二小分、阔七小分。四面绘佛眼。文本中的八山异文按所供合订稿采用，不冒称无争议原文。' },
	{ name: '十三重相轮与管心木', short: '十三轮', craft: '十八小分 · 十三重收分', height: 21.6, description: '十三轮总高十八小分，底径约七小分、顶径四小分，轮与管心木依布顿色标作红色。相轮逐重收分，保留日布寺复建照片所见高耸刹柱轮廓。' },
	{ name: '悲顶斗、双层裙边与铃饰', short: '裙边与铃饰', craft: '小上裙 · 大下裙 · 环周铃铛', height: CROWN_SKIRT_TOP, description: '悲顶斗上方安装两层裙边，上倒裙明显小于下正裙；下裙外缘由短链悬挂独立铃铛，各铃具有外展钟口、铃身、缘环和铃锤。顶冠内部绝对尺寸为对勘采用值，不是原塔实测尺寸。' },
	{ name: '月牙、竖日轮与梨形宝珠', short: '日月珠', craft: '横向弯月 · 竖立日轮 · 梨形宝珠', height: 27, description: '横向实体弯月具有完整前后宽面与厚度，不用两根圆管拼成牛角；切除日轮两侧上包的肩部，以中央承托点接触竖立圆饼日轮底端。顶部为下部饱满、向上收窄的小型梨形宝珠，底极点与日轮顶极点精确相切，不保留多余小圆饼与珠座。' },
];

const WHITE = lin( 0xf4f0e5 );
const WHITE_WARM = lin( 0xe9e2d2 );
const STONE = lin( 0xb7ad9b );
const RED = lin( 0x7d211c );
const RED_DARK = lin( 0x3d1616 );
const GOLD = lin( 0xd9a72e );
const GOLD_LIGHT = lin( 0xf1c95a );
const COPPER = lin( 0xa66a27 );
const IRON = lin( 0x302e2b );
const WOOD = lin( 0x4a291d );
const CLOTH = [ lin( 0x2457a6 ), lin( 0xf0ede0 ), lin( 0xa72a24 ), lin( 0x2c7b4c ), lin( 0xe0b92e ) ];
// All stone batches belonging to the stupa use intact white lime plaster.
// The parameter remains in the signature for readable per-component seeds.
const SD = ( seed = 0.4, style = 3 ) => [ seed, 3, 0, 0 ];
const HD = ( seed = 0.4, rust = 0, metal = 0.75, rough = 0.34 ) => [ seed, rust, metal, rough ];

function crossTier( B, y, size, height, extension, tint = WHITE, seed = 0.4 ) {

	// Two re-entrant folds on every side approximate the Miaoying dagoba's
	// multi-recessed "四出轩" plan instead of a simple Greek-cross footprint.
	const core = size - extension * 4;
	const middle = size - extension * 2;
	const arm = size - extension * 6;
	const data = SD( seed, 1 );
	B.box( 'stone', 0, y + height / 2, 0, core, height, core, { tint, data } );
	for ( const [ outer, width ] of [ [ middle, core ], [ size, arm ] ] ) {
		B.box( 'stone', 0, y + height / 2, 0, outer, height, width, { tint, data } );
		B.box( 'stone', 0, y + height / 2, 0, width, height, outer, { tint, data } );
	}

}

function molding( B, y, size, extension = 2.4, tint = WHITE ) {

	crossTier( B, y, size + 0.5, 0.22, extension, tint, 0.52 );
	crossTier( B, y + 0.22, size + 0.15, 0.18, extension - 0.08, tint, 0.56 );
	crossTier( B, y + 0.4, size - 0.2, 0.16, extension - 0.16, tint, 0.6 );

}

function addSolidCrescent( B, y ) {

	// Two closed, tapered curved horns make the crescent silhouette legible in
	// front view. Every segment has real end caps, including the pointed tips.
	for ( const side of [ -1, 1 ] ) {
		const points = [
			[ side * 0.12, y - 0.22, 0 ], [ side * 0.42, y - 0.2, 0 ],
			[ side * 0.7, y - 0.02, 0 ], [ side * 0.9, y + 0.28, 0 ],
			[ side * 1.02, y + 0.68, 0 ], [ side * 1.0, y + 0.95, 0 ],
		];
		const radii = [ 0.19, 0.18, 0.16, 0.13, 0.075, 0.012 ];
		for ( let i = 0; i < points.length - 1; i ++ ) {
			B.rod( 'hard', points[ i ], points[ i + 1 ], radii[ i ], radii[ i + 1 ], {
				segs: 12, tint: GOLD_LIGHT, data: HD( 0.38, 0, 0.82, 0.3 ),
			} );
		}
	}

}

function addMesh( group, B, materials, textures, name ) {

	for ( const key of [ 'stone', 'hard', 'wood', 'roofMetal', 'fabric' ] ) {

		const batch = B.batches[ key ];
		if ( ! batch || batch.vcount === 0 ) continue;
		const mesh = new Mesh( batch.build(), materials[ key ] );
		mesh.name = key === 'fabric' ? 'village_fabric' : `pagoda_${ name }_${ key }`;
		mesh.castShadow = key !== 'fabric';
		mesh.receiveShadow = true;
		mesh.frustumCulled = false;
		mesh.onBeforeRender = () => textures.bake();
		group.add( mesh );

	}

}

export class WhitePagoda {

	constructor( { scene, terrain, colliders, materials, textures } ) {

		this.terrain = terrain;
		this.colliders = colliders;
		this.materials = materials;
		this.textures = textures;
		this.group = new Group();
		this.group.name = 'RibuButonWhiteStupa';
		this.setting = new Group();
		this.setting.name = 'TibetanMonasteryCourtyard';
		this.group.add( this.setting );
		this.steps = [];
		this.builtCount = PAGODA_STEPS.length;
		this.animating = null;

		const x = PAGODA_POSITION.x, z = PAGODA_POSITION.z;
		const y = terrain.heightAt( x, z ) + 0.08;
		this.baseY = y;
		terrain.flatten( x, z, 33, y, 7 );
		if ( typeof terrain.buildMinMax === 'function' ) terrain.buildMinMax();
		this.group.position.set( x, y, z );

		this._buildSetting();
		for ( let i = 0; i < PAGODA_STEPS.length; i ++ ) {

			const stepGroup = new Group();
			stepGroup.name = `PagodaStep_${ String( i + 1 ).padStart( 2, '0' ) }_${ PAGODA_STEPS[ i ].short }`;
			const B = new Builder();
			this[ `_step${ i + 1 }` ]( B );
			addMesh( stepGroup, B, materials, textures, `step${ i + 1 }` );
			// 主塔塔瓶单独一份石材：透视眼只透视塔瓶，不让全寺共用石材变透明
			if ( i === 7 ) {
				const body = stepGroup.children.find( ( mesh ) => mesh.name === 'pagoda_step8_stone' );
				if ( body ) {
					this.bodyMaterial = materials.stone.clone();
					this.bodyMaterial.name = 'MainPagodaBody';
					body.material = this.bodyMaterial;
				}
			}
			this.group.add( stepGroup );
			this.steps.push( stepGroup );

		}

		scene.add( this.group );
		this.setBuiltCount( this.builtCount, false );
		this._colliders();

	}

	_colliders() {

		const x = PAGODA_POSITION.x, z = PAGODA_POSITION.z, y = this.baseY;
		this.colliders.addBox( new Vector3( x, y + 0.9, z ), new Vector3( 6.3, 0.9, 6.3 ), 0, { tag: 'pagodaFoundation', walkable: true } );
		this.colliders.addCylinder( x, z, 4.5, y + 6.3, y + 12.3, { tag: 'pagodaBody' } );

	}

	_buildSetting() {

		const B = new Builder();
		// Stone courtyard and an understated maroon perimeter, open toward the south.
		B.box( 'stone', 0, -0.06, 0, 58, 0.16, 58, { tint: lin( 0xc9c0ad ), data: SD( 0.17, 0 ) } );
		for ( const s of [ -1, 1 ] ) {

			B.box( 'stone', s * 28.3, 0.7, 0, 0.65, 1.4, 57, { tint: WHITE_WARM, data: SD( 0.2, 1 ) } );
			B.box( 'stone', s * 28.3, 1.46, 0, 0.8, 0.18, 57.2, { tint: RED, data: SD( 0.3, 1 ) } );
			B.box( 'stone', 0, 0.7, -28.3, 57, 1.4, 0.65, { tint: WHITE_WARM, data: SD( 0.25, 1 ) } );
			B.box( 'stone', 0, 1.46, -28.3, 57.2, 0.18, 0.8, { tint: RED, data: SD( 0.32, 1 ) } );
			B.box( 'stone', s * 19.5, 0.55, 28.3, 18, 1.1, 0.65, { tint: WHITE_WARM, data: SD( 0.27, 1 ) } );
			B.box( 'stone', s * 19.5, 1.16, 28.3, 18.2, 0.16, 0.8, { tint: RED, data: SD( 0.33, 1 ) } );

		}

		// Entrance gate: white piers, maroon lintel, gilded coping.
		for ( const s of [ -1, 1 ] ) {

			B.box( 'stone', s * 4.1, 2.15, 27.7, 1.25, 4.3, 1.25, { tint: WHITE, data: SD( 0.3 + s * 0.03, 1 ) } );
			B.box( 'stone', s * 4.1, 3.75, 27.7, 1.4, 0.55, 1.4, { tint: RED, data: SD( 0.5, 1 ) } );
			B.cyl( 'hard', s * 4.1, 4.65, 27.7, 0.12, 0.38, 0.65, { segs: 16, tint: GOLD, data: HD() } );

		}
		B.box( 'wood', 0, 4.15, 27.7, 9.5, 0.65, 1.5, { tint: RED_DARK, data: [ 0.2, 0.92, 0, 0.25 ] } );
		B.box( 'hard', 0, 4.56, 27.7, 10.1, 0.18, 1.9, { tint: GOLD, data: HD( 0.2, 0, 0.7, 0.4 ) } );

		// Prayer-wheel rack along the eastern edge of the entrance.
		B.box( 'wood', 17.5, 1.05, 22.8, 12, 0.16, 0.18, { tint: RED_DARK, data: [ 0.2, 0.9, 0, 0.2 ] } );
		B.box( 'wood', 17.5, 2.35, 22.8, 12, 0.2, 0.22, { tint: RED, data: [ 0.2, 0.9, 0, 0.2 ] } );
		for ( let i = 0; i < 10; i ++ ) {

			const x = 12.1 + i * 1.2;
			B.cyl( 'hard', x, 1.12, 22.8, 0.38, 0.38, 1.0, { segs: 20, tint: COPPER, data: HD( i / 10, 0.08, 0.75, 0.35 ) } );
			B.torus( 'hard', x, 1.32, 22.8, 0.38, 0.035, { tubular: 20, tint: GOLD_LIGHT, data: HD() } );
			B.torus( 'hard', x, 1.92, 22.8, 0.38, 0.035, { tubular: 20, tint: GOLD_LIGHT, data: HD() } );
			B.cyl( 'hard', x, 0.82, 22.8, 0.045, 0.045, 1.55, { segs: 8, tint: IRON, data: HD( 0.3, 0.1, 0.7, 0.5 ) } );

		}

		// Four tall poles and five-colour prayer flags around the courtyard.
		const poles = [ [ -23, -23 ], [ 23, -23 ], [ 23, 23 ], [ -23, 23 ] ];
		for ( const [ x, z ] of poles ) {

			B.cyl( 'wood', x, 0, z, 0.09, 0.16, 10.5, { segs: 10, tint: WOOD, data: [ 0.3, 0, 0, 0.5 ] } );
			B.cyl( 'hard', x, 10.45, z, 0, 0.25, 0.6, { segs: 12, tint: GOLD, data: HD() } );

		}
		for ( let e = 0; e < 4; e ++ ) {

			const a = poles[ e ], b = poles[ ( e + 1 ) % 4 ];
			const pts = sagPoints( [ a[ 0 ], 9.8, a[ 1 ] ], [ b[ 0 ], 9.8, b[ 1 ] ], 2.2, 24 );
			B.tube( 'hard', pts, 0.025, { radial: 5, tint: IRON, data: HD( 0.2, 0.1, 0.2, 0.8 ) } );
			const yaw = Math.atan2( b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ] );
			for ( let i = 2; i < 23; i += 2 ) {

				const p = pts[ i ];
				B.part( 'fabric', planePart( 1.25, 0.78, 2, 3, true ), p.x, p.y - 0.03, p.z, {
					ry: yaw, tint: CLOTH[ ( i / 2 + e ) % CLOTH.length | 0 ], data: [ 0.13 * i, 0.12, 0, 0 ],
				} );

			}

		}

		// Low mani-stone piles: deliberately irregular rather than a perfect ornamental ring.
		for ( let i = 0; i < 34; i ++ ) {

			const a = i * 2.39996, r = 21 + Math.sin( i * 1.7 ) * 0.7;
			const x = Math.cos( a ) * r, z = Math.sin( a ) * r;
			B.box( 'stone', x, 0.18 + ( i % 3 ) * 0.07, z, 0.65 + ( i % 4 ) * 0.13, 0.28, 0.45 + ( i % 2 ) * 0.15, {
				ry: a * 1.7, rz: Math.sin( i ) * 0.08, tint: i % 5 === 0 ? WHITE_WARM : STONE, data: SD( i / 34, 0 ),
			} );

		}

		addMesh( this.setting, B, this.materials, this.textures, 'courtyard' );

	}

	_squareTier( B, y, width, height, seed ) {

		// Mouldings stay inside the canonical width and height envelopes.
		B.box( 'stone', 0, y + height / 2, 0, width - 0.12, height, width - 0.12, { tint: WHITE, data: SD( seed, 1 ) } );
		B.box( 'stone', 0, y + 0.07, 0, width, 0.14, width, { tint: WHITE_WARM, data: SD( seed + 0.03, 1 ) } );
		B.box( 'stone', 0, y + height - 0.07, 0, width, 0.14, width, { tint: WHITE_WARM, data: SD( seed + 0.06, 1 ) } );

	}

	_step1( B, includeStairs = true ) {

		this._squareTier( B, 0, 12.6, 1.8, 0.12 );
		if ( includeStairs ) {
			for ( let i = 0; i < 9; i ++ ) {
				const h = ( i + 1 ) * 0.2;
				B.box( 'stone', 0, h / 2, 10.1 - i * 0.45, 3.4, h, 0.48, { tint: WHITE_WARM, data: SD( 0.2 + i * 0.01, 1 ) } );
			}
			for ( const s of [ -1, 1 ] ) B.box( 'stone', s * 1.95, 0.85, 8.25, 0.25, 1.7, 4.2, { tint: WHITE, data: SD( 0.5, 1 ) } );
		}

	}

	_step2( B ) { this._squareTier( B, 1.8, 11.25, 0.45, 0.23 ); }
	_step3( B ) { this._squareTier( B, 2.25, 10.8, 0.9, 0.27 ); }
	_step4( B ) { this._squareTier( B, 3.15, 9.9, 0.9, 0.31 ); }
	_step5( B ) { this._squareTier( B, 4.05, 9.0, 0.9, 0.35 ); }
	_step6( B ) { this._squareTier( B, 4.95, 8.1, 0.9, 0.39 ); }

	_step7( B ) {

		B.lathe( 'stone', 0, 5.85, 0, [ [ 3.825, 0 ], [ 3.825, 0.12 ], [ 3.68, 0.22 ], [ 3.6, 0.45 ] ], {
			segs: 72, capTop: true, capBot: true, tint: WHITE, data: SD( 0.43, 1 ),
		} );

	}

	_step8( B ) {

		// Exactly 16 -> 20 -> 16 small units in diameter over 13 1/3 units.
		// Extra profile points only smooth the curve and do not change those limits.
		this.bodyProfile = [
			[ 3.6, 0 ], [ 3.72, 0.35 ], [ 3.95, 1.0 ], [ 4.23, 2.0 ],
			[ 4.43, 3.1 ], [ 4.5, 4.0 ], [ 4.47, 4.75 ], [ 4.31, 5.35 ],
			[ 4.02, 5.8 ], [ 3.6, 6.0 ],
		];
		B.lathe( 'stone', 0, 6.3, 0, this.bodyProfile, { segs: 96, capTop: true, capBot: true, tint: WHITE, data: SD( 0.46, 1 ) } );

	}

	_step9( B ) {

		B.cyl( 'stone', 0, 12.3, 0, 1.8, 1.8, 0.45, { segs: 64, tint: WHITE, data: SD( 0.49, 1 ) } );
		B.box( 'stone', 0, 13.125, 0, 3.15, 0.75, 3.15, { tint: WHITE, data: SD( 0.51, 1 ) } );
		B.box( 'stone', 0, 13.43, 0, 3.22, 0.14, 3.22, { tint: WHITE_WARM, data: SD( 0.55, 1 ) } );
		// Four pairs of painted Buddha eyes, modelled as shallow raised curves.
		for ( let face = 0; face < 4; face ++ ) {
			const a = face * Math.PI / 2, c = Math.cos( a ), s = Math.sin( a );
			const point = ( u, v, depth = 1.586 ) => new Vector3( c * u + s * depth, 12.75 + v, - s * u + c * depth );
			for ( const side of [ -1, 1 ] ) {
				const eye = [];
				for ( let k = 0; k <= 12; k ++ ) {
					const t = k / 12 * Math.PI;
					eye.push( point( side * 0.68 + Math.cos( t ) * 0.42, 0.18 + Math.sin( t ) * 0.16 ) );
				}
				B.tube( 'hard', eye, 0.027, { radial: 5, tint: IRON, data: HD( 0.3, 0, 0, 0.8 ) } );
				B.cyl( 'hard', ...[ point( side * 0.68, 0.23 ).x, 12.98, point( side * 0.68, 0.23 ).z ], 0.075, 0.075, 0.035, { segs: 12, rx: Math.PI / 2, ry: a, tint: lin( 0x315b78 ), data: HD( 0.4, 0, 0, 0.7 ) } );
			}
			const nose = [ point( 0, 0.16 ), point( -0.1, -0.12 ), point( 0.08, -0.18 ), point( 0.16, -0.02 ) ];
			B.tube( 'hard', nose, 0.03, { radial: 5, tint: GOLD, data: HD( 0.4, 0, 0.3, 0.5 ) } );
		}

	}

	_step10( B ) {

		B.cyl( 'hard', 0, 13.5, 0, 0.32, 0.32, 8.1, { segs: 32, tint: RED, data: HD( 0.3, 0, 0.15, 0.55 ) } );
		for ( let i = 0; i < 13; i ++ ) {
			const h = 8.1 / 13, y = 13.5 + i * h;
			const rb = 1.575 - i * ( 0.675 / 13 ), rt = 1.575 - ( i + 1 ) * ( 0.675 / 13 );
			B.cyl( 'hard', 0, y, 0, rt, rb, h * 0.76, { segs: 64, tint: RED, data: HD( 0.25 + i * 0.02, 0, 0.25, 0.42 ) } );
			B.torus( 'hard', 0, y + h * 0.76, 0, rt, 0.055, { radial: 7, tubular: 64, tint: GOLD, data: HD( 0.4, 0, 0.7, 0.32 ) } );
		}

	}

	_step11( B ) { addApprovedCrownBase( B ); }

	_step12( B ) { addApprovedCrownTop( B ); }

	_bodyRadius( h ) {

		const p = this.bodyProfile || [ [ 3.6, 0 ], [ 4.5, 4 ], [ 3.6, 6 ] ];
		for ( let i = 1; i < p.length; i ++ ) if ( h <= p[ i ][ 1 ] ) {
			const a = p[ i - 1 ], b = p[ i ], t = ( h - a[ 1 ] ) / ( b[ 1 ] - a[ 1 ] );
			return a[ 0 ] + ( b[ 0 ] - a[ 0 ] ) * t;
		}
		return p[ p.length - 1 ][ 0 ];

	}

	setBuiltCount( count, animate = true ) {

		const next = Math.max( 0, Math.min( PAGODA_STEPS.length, Math.round( count ) ) );
		const previous = this.builtCount;
		this.builtCount = next;
		for ( let i = 0; i < this.steps.length; i ++ ) {

			this.steps[ i ].visible = i < next;
			this.steps[ i ].position.y = 0;

		}
		if ( animate && next > previous ) {

			this.animating = { index: next - 1, t: 0 };
			this.steps[ next - 1 ].position.y = -1.4;

		} else this.animating = null;

	}

	update( dt ) {

		if ( ! this.animating ) return;
		const a = this.animating, group = this.steps[ a.index ];
		a.t = Math.min( 1, a.t + dt / 0.75 );
		const t = 1 - Math.pow( 1 - a.t, 3 );
		group.position.y = -1.4 * ( 1 - t );
		if ( a.t >= 1 ) this.animating = null;

	}

	overviewCamera( fly ) {

		const targetY = this.baseY + 13.5;
		const pos = new Vector3( PAGODA_POSITION.x + 39, this.baseY + 23, PAGODA_POSITION.z + 47 );
		const dx = PAGODA_POSITION.x - pos.x, dz = PAGODA_POSITION.z - pos.z;
		fly.setPose( pos, Math.atan2( -dx, -dz ), Math.atan2( targetY - pos.y, Math.hypot( dx, dz ) ) );

	}

	focusCamera( fly, index = this.builtCount - 1 ) {

		const step = PAGODA_STEPS[ Math.max( 0, Math.min( PAGODA_STEPS.length - 1, index ) ) ];
		const targetY = this.baseY + Math.min( step.height, 26 );
		const distance = index < 7 ? 28 : index < 9 ? 32 : 26;
		const pos = new Vector3( PAGODA_POSITION.x + distance * 0.72, targetY + distance * 0.2, PAGODA_POSITION.z + distance * 0.78 );
		const dx = PAGODA_POSITION.x - pos.x, dz = PAGODA_POSITION.z - pos.z;
		const yaw = Math.atan2( -dx, -dz );
		const pitch = Math.atan2( targetY - pos.y, Math.hypot( dx, dz ) );
		fly.setPose( pos, yaw, pitch );

	}

}

// Share the teaching dagoba's exact twelve architectural stages with the
// instanced merit field. Detail only changes tessellation, never the profiles,
// ornament counts, proportions, materials or construction order.
export function buildPagodaStepBuilders( scale = 1, detail = 1, includeStairs = true ) {

	const geometry = Object.create( WhitePagoda.prototype );
	const adjust = ( options = {} ) => {
		if ( detail === 1 ) return options;
		const next = { ...options };
		if ( next.segs ) next.segs = Math.max( 4, Math.round( next.segs * detail ) );
		if ( next.tubular ) next.tubular = Math.max( 8, Math.round( next.tubular * detail ) );
		if ( next.radial ) next.radial = Math.max( 4, Math.round( next.radial * detail ) );
		return next;
	};
	return PAGODA_STEPS.map( ( step, index ) => {
		const B = new Builder();
		B.frame.makeScale( scale, scale, scale );
		if ( detail !== 1 ) for ( const method of [ 'cyl', 'lathe', 'torus', 'rod', 'tube' ] ) {
			const original = B[ method ].bind( B );
			B[ method ] = ( ...args ) => {
				args[ args.length - 1 ] = adjust( args[ args.length - 1 ] );
				return original( ...args );
			};
		}
		if ( index === 0 ) geometry._step1( B, includeStairs );
		else geometry[ `_step${ index + 1 }` ]( B );
		return B;
	} );

}
