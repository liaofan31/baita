import { Group, Mesh, InstancedMesh, Matrix4, Quaternion, Vector3 } from '../engine/index.js';
import { Builder } from './village/GeoBuilder.js';
import { buildPagodaStepBuilders } from './WhitePagoda.js';
import { lin, HARD } from './Props.js';

export const MERIT_FIELD_POSITION = { x: -75, z: -110 };
export const MERIT_STORAGE_KEY = 'tidewater.meritField.v1';
// 一份存档里放多个福地：索引与塔位数据同住一个键，iOS 存档镜像因此不需要改。
// 每个福地只存 cursor + runs（连续落塔的规格游程），只有被挪过位置或点选落塔的
// 塔才会留下 positions / manual 条目，所以一千个空福地也只有几十 KB。
export const MERIT_FIELD_DOC_VERSION = 3;
export const MAX_MERIT_FIELDS = 1000;
export const MAX_MERIT_TOWERS = 10000000;
export const MERIT_SIZE_OPTIONS = [
	{ scale: 0.5, label: '玲珑', height: '约 2.8 米' },
	{ scale: 1, label: '标准', height: '约 5.7 米' },
	{ scale: 2.5, label: '庄严', height: '约 14 米' },
	{ scale: 4.764, label: '主塔同高', height: '约 27 米' },
	{ scale: 9.528, label: '主塔 2 倍', height: '约 54 米' },
	{ scale: 23.82, label: '主塔 5 倍', height: '约 135 米' },
	{ scale: 47.64, label: '主塔 10 倍', height: '约 270 米' },
];
const SPACING = 12;
export const MERIT_GEOMETRY_SCALE = 1 / 4.764;
// Actual quick-tower foundation: 12.6 * MERIT_GEOMETRY_SCALE / 2.
export const MERIT_FOUNDATION_HALF = 6.3 * MERIT_GEOMETRY_SCALE;
export const MERIT_BUILD_STEPS = [
	'另计台基', '十善座', '第一阶', '第二阶',
	'第三阶', '第四阶', '瓶座', '布顿塔瓶',
	'八山平头', '十三轮', '悲顶斗与伞盖', '日月珠',
];
const MERIT_PER_TOWER = 108;
const RENDER_CAPACITY = 1536;
const GRID_PREVIEW_SIDE = 31;
// Logarithmic scaling keeps small towers snappy without making the tenfold
// teaching-tower size tedious: roughly 0.71 s at 0.5x and 2.12 s at 47.64x.
export function meritBuildDuration( size ) {
	return 0.55 + Math.log2( size + 1 ) * 0.28;
}
const STONE = lin( 0xbfb29a );
const RED = lin( 0x762921 );
const GOLD = lin( 0xddae3d );
const SD = ( seed = 0.4, style = 1 ) => [ seed, style, 0, 0 ];
// 主塔院落在福地本地坐标里的永久净空。台基早已挖空这里，但扩建外圈的
// 红边与护坡原先仍会横穿院落；边界线段也用同一份净空范围裁掉。
const MAIN_COURTYARD = Object.freeze( { x0: 79.5, x1: 153.5, z0: -37, z1: 37 } );
export function meritEdgeCrossesMainCourtyard( minX, maxX, minZ, maxZ ) {
	return maxX > MAIN_COURTYARD.x0 && minX < MAIN_COURTYARD.x1 &&
		maxZ > MAIN_COURTYARD.z0 && minZ < MAIN_COURTYARD.z1;
}

const clampInt = ( value, min, max, fallback = 0 ) => {
	const n = Math.floor( Number( value ) );
	if ( ! Number.isFinite( n ) ) return fallback;
	return Math.max( min, Math.min( max, n ) );
};

// 一个福地的完整状态。positions / manual 用 Map，和运行时共用同一份引用，
// 切走时不需要复制；只有序列化那一刻才摊成数组。
function emptyFieldState( id, name ) {
	return {
		id,
		name,
		created: Date.now(),
		ring: 2,
		cursor: 0,
		selectedSize: 1,
		runs: [],
		manual: new Map(),
		positions: new Map(),
	};
}

export function meritFieldName( ordinal ) {
	return `第 ${ ordinal } 福地`;
}

// The logical field is a square spiral. Coordinates can be recovered from an
// integer index, so ten million towers never become ten million JS objects.
function rawIndexToGrid( index ) {
	if ( index <= 0 ) return { gx: 0, gz: 0 };
	const ring = Math.floor( ( Math.sqrt( index ) + 1 ) / 2 );
	const start = ( ring * 2 - 1 ) ** 2;
	const offset = index - start;
	const side = ring * 2 + 1;
	if ( offset < side ) return { gx: -ring, gz: offset - ring };
	const middleEnd = side + ( ring * 2 - 1 ) * 2;
	if ( offset < middleEnd ) {
		const d = offset - side;
		return { gx: -ring + 1 + Math.floor( d / 2 ), gz: d % 2 ? ring : -ring };
	}
	return { gx: ring, gz: offset - middleEnd - ring };
}

function rawGridToIndex( gx, gz ) {
	const ring = Math.max( Math.abs( gx ), Math.abs( gz ) );
	if ( ring === 0 ) return 0;
	const start = ( ring * 2 - 1 ) ** 2;
	const side = ring * 2 + 1;
	let offset;
	if ( gx === -ring ) offset = gz + ring;
	else if ( gx < ring && Math.abs( gz ) === ring ) offset = side + ( gx + ring - 1 ) * 2 + ( gz === ring ? 1 : 0 );
	else if ( gx === ring ) offset = side + ( ring * 2 - 1 ) * 2 + gz + ring;
	else return -1;
	return start + offset;
}

// The teaching White Dagoba and its courtyard are a permanent hole in the
// logical construction grid. These cells are never counted as tower sites.
export function isProtectedGrid( gx, gz ) {
	return gx >= 7 && gx <= 13 && gz >= -3 && gz <= 3;
}

export function isSafeTowerSite( gx, gz, size = 1 ) {
	const x = MERIT_FIELD_POSITION.x + gx * SPACING;
	const z = MERIT_FIELD_POSITION.z + gz * SPACING;
	const half = MERIT_FOUNDATION_HALF * size + 2;
	return Math.abs( x - 41.5 ) >= 34 + half || Math.abs( z + 111 ) >= 34 + half;
}

// Permanent Tidewater mountain and foothill reserves. The main ridge and both
// headland spurs remain original terrain; terraces and foundations route around them.
const MOUNTAIN_RESERVES = [
	{ x: 0, z: -500, rx: 510, rz: 335 },
	{ x: -275, z: -30, rx: 125, rz: 275 },
	{ x: 285, z: -20, rx: 130, rz: 280 },
];
export function isMountainProtected( x, z, margin = 0 ) {
	return MOUNTAIN_RESERVES.some( ( m ) =>
		( ( x - m.x ) / ( m.rx + margin ) ) ** 2 +
		( ( z - m.z ) / ( m.rz + margin ) ) ** 2 < 1
	);
}
function isMountainSafeTowerSite( gx, gz, size ) {
	const x = MERIT_FIELD_POSITION.x + gx * SPACING;
	const z = MERIT_FIELD_POSITION.z + gz * SPACING;
	const half = MERIT_FOUNDATION_HALF * size + 2;
	for ( const dx of [ -half, 0, half ] ) for ( const dz of [ -half, 0, half ] ) {
		if ( isMountainProtected( x + dx, z + dz ) ) return false;
	}
	return true;
}

const PROTECTED_RAW = [];
for ( let gx = 7; gx <= 13; gx ++ ) for ( let gz = -3; gz <= 3; gz ++ ) PROTECTED_RAW.push( rawGridToIndex( gx, gz ) );
PROTECTED_RAW.sort( ( a, b ) => a - b );

function protectedBefore( rawIndex ) {
	let lo = 0, hi = PROTECTED_RAW.length;
	while ( lo < hi ) {
		const mid = ( lo + hi ) >> 1;
		if ( PROTECTED_RAW[ mid ] < rawIndex ) lo = mid + 1;
		else hi = mid;
	}
	return lo;
}

export function indexToGrid( index ) {
	if ( index <= 0 ) return { gx: 0, gz: 0 };
	let lo = index, hi = index + PROTECTED_RAW.length;
	while ( lo < hi ) {
		const mid = Math.floor( ( lo + hi ) / 2 );
		if ( mid - protectedBefore( mid ) < index ) lo = mid + 1;
		else hi = mid;
	}
	let point = rawIndexToGrid( lo );
	while ( isProtectedGrid( point.gx, point.gz ) ) point = rawIndexToGrid( ++ lo );
	return point;
}

export function gridToIndex( gx, gz ) {
	if ( isProtectedGrid( gx, gz ) ) return -1;
	const raw = rawGridToIndex( gx, gz );
	return raw - protectedBefore( raw );
}

function towerGeometry() {
	// Reuse the original dagoba's exact architectural parts. The southern stair
	// remains exclusive to the teaching tower; instanced towers keep their compact
	// square foundation and use lighter tessellation without changing the design.
	const steps = buildPagodaStepBuilders( MERIT_GEOMETRY_SCALE, 1 / 3, false );
	return steps.map( ( builder ) => {
		const result = {};
		for ( const key of [ 'stone', 'hard', 'wood' ] ) {
			const batch = builder.batches[ key ];
			if ( batch?.vcount ) result[ key ] = batch.build();
		}
		return result;
	} );
}

export class MeritField {
	constructor( { scene, terrain, materials, textures, colliders = null } ) {
		this.scene = scene;
		this.terrain = terrain;
		this.materials = materials;
		this.textures = textures;
		this.colliders = colliders;
		this.group = new Group();
		this.group.name = 'MeritPagodaField';
		this.baseY = terrain.heightAt( MERIT_FIELD_POSITION.x, MERIT_FIELD_POSITION.z ) + 0.15;
		this.group.position.set( MERIT_FIELD_POSITION.x, this.baseY, MERIT_FIELD_POSITION.z );
		this.ring = 2;
		this.cursor = 0;
		this.runs = [];
		this.manual = new Map();
		this.positions = new Map();
		this.positionOwners = new Map();
		this.maxSize = 1;
		this.births = new Map();
		this.birthDelays = new Map();
		this.selectedSize = 1;
		this.renderTowers = [];
		this.platform = null;
		this.platformRing = -1;
		this.onChange = null;
		this.onNotice = null;
		this.onExpand = null;
		this.onTerrainChange = null;
		this.terrainGPU = null;
		this.fields = [];
		this.activeFieldId = 1;
		this.nextFieldId = 1;
		this._terrainOriginal = new Map();
		this._terrainDirty = null;
		this._terrainScratch = null;
		this._sceneryJob = 0;
		this._load();
		this.maxSize = this._computeMaxSize();
		this._repairLoadedOverlaps();
		this._clearTerrain();
		if ( typeof terrain.buildMinMax === 'function' ) terrain.buildMinMax();
		const geometries = towerGeometry();
		this.meshes = [];
		// 塔瓶单独一份材质：透视眼只让塔瓶变透明，其余部分照常
		this.bodyMaterial = materials.stone.clone();
		this.bodyMaterial.name = 'MeritPagodaBody';
		this.parts = geometries.map( ( part, stage ) => {
			const meshes = [];
			for ( const key of [ 'stone', 'hard', 'wood' ] ) {
				if ( ! part[ key ] ) continue;
				const material = stage === 7 && key === 'stone' ? this.bodyMaterial : materials[ key ];
				const mesh = new InstancedMesh( part[ key ], material, RENDER_CAPACITY );
				mesh.name = `merit_towers_step${ stage + 1 }_${ key }`;
				mesh.count = 0;
				mesh.castShadow = true;
				mesh.receiveShadow = true;
				mesh.frustumCulled = false;
				mesh.onBeforeRender = () => textures.bake();
				this.group.add( mesh );
				this.meshes.push( mesh );
				meshes.push( mesh );
			}
			return { name: MERIT_BUILD_STEPS[ stage ], meshes, count: 0, slots: new Map() };
		} );
		this.matrix = new Matrix4();
		// Previous-frame local Y of every live instance slot (tower + stage), for TAA motion vectors.
		this._prevY = new Map();
		this.quaternion = new Quaternion();
		this.scale = new Vector3();
		this.position = new Vector3();
		this._buildPlatform();
		this._refreshInstances();
		scene.add( this.group );
	}

	get activeField() { return this.fields.find( ( field ) => field.id === this.activeFieldId ) || null; }
	get count() { return this.cursor + this.manual.size; }
	// 有出生动画（含镜头就位前的延迟）时，当前这座尚未营造完成。
	// 核心层也暴露这个状态，按钮和所有直接调用 buildNext/buildAt 的入口
	// 都遵守同一规则，不会出现动画中连点而把后续塔提前排进去。
	get isBuilding() { return this.births.size > 0; }
	// 福报是跨福地累计的：换一处福地继续造塔，总数只增不减
	get totalCount() {
		let n = this.count;
		for ( const field of this.fields ) if ( field.id !== this.activeFieldId ) n += field.cursor + field.manual.size;
		return n;
	}
	get fieldCount() { return this.fields.length; }
	get canCreateField() { return this.fields.length < MAX_MERIT_FIELDS; }
	get activeFieldName() { return this.activeField?.name || meritFieldName( 1 ); }
	get towers() { return this.renderTowers; }
	get side() { return this.ring * 2 + 1; }
	// grid pitch and the geometry scale baked into the tower meshes; the
	// enshrinement needs both to line a tower's interior up with its shell
	get spacing() { return SPACING; }
	get scaleFactor() { return MERIT_GEOMETRY_SCALE; }
	get platformHalf() { return this.side * SPACING / 2 + 2; }
	get capacity() { return Math.min( MAX_MERIT_TOWERS, this.side ** 2 ); }
	get merit() { return this.totalCount * MERIT_PER_TOWER; }
	get canExpand() { return this.capacity < MAX_MERIT_TOWERS; }
	get nextCapacity() { return Math.min( MAX_MERIT_TOWERS, ( this.side + 2 ) ** 2 ); }
	get renderedCount() { return this.renderTowers.length; }
	get sizeOption() { return MERIT_SIZE_OPTIONS.find( ( o ) => o.scale === this.selectedSize ) || MERIT_SIZE_OPTIONS[ 1 ]; }

	containsWorld( x, z, margin = 0 ) {
		const lx = x - MERIT_FIELD_POSITION.x, lz = z - MERIT_FIELD_POSITION.z;
		if ( Math.max( Math.abs( lx ), Math.abs( lz ) ) > this.platformHalf + margin ) return false;
		if ( isMountainProtected( x, z, margin ) ) return false;
		// The original White Dagoba courtyard remains a real opening in the terrace.
		const inCourtyard = lx > MAIN_COURTYARD.x0 + margin && lx < MAIN_COURTYARD.x1 - margin &&
			lz > MAIN_COURTYARD.z0 + margin && lz < MAIN_COURTYARD.z1 - margin;
		return ! inCourtyard;
	}

	_clearTerrain( previousBounds = null ) {
		const t = this.terrain;
		// Level only the actual terrace and a narrow transition belt. The former
		// 720 m clearing removed the whole mountain landscape along with the trees.
		const half = this.platformHalf, inner = half + 1.5, outer = half + 16;
		const i0 = Math.max( 0, Math.floor( ( MERIT_FIELD_POSITION.x - outer - t.origin ) / t.texel ) );
		const i1 = Math.min( t.res - 1, Math.ceil( ( MERIT_FIELD_POSITION.x + outer - t.origin ) / t.texel ) );
		const j0 = Math.max( 0, Math.floor( ( MERIT_FIELD_POSITION.z - outer - t.origin ) / t.texel ) );
		const j1 = Math.min( t.res - 1, Math.ceil( ( MERIT_FIELD_POSITION.z + outer - t.origin ) / t.texel ) );
		for ( let j = j0; j <= j1; j ++ ) for ( let i = i0; i <= i1; i ++ ) {
			const x = t.origin + ( i + 0.5 ) * t.texel, z = t.origin + ( j + 0.5 ) * t.texel;
			const d = Math.max( Math.abs( x - MERIT_FIELD_POSITION.x ), Math.abs( z - MERIT_FIELD_POSITION.z ) );
			if ( d > outer || Math.hypot( x - 41.5, z + 111 ) < 60 || isMountainProtected( x, z, 8 ) ) continue;
			const k = j * t.res + i;
			if ( ! this._terrainOriginal.has( k ) ) this._terrainOriginal.set( k, { height: t.heights[ k ], rock: t.rock[ k ] } );
			if ( this._terrainDirty ) {
				this._terrainDirty.i0 = Math.min( this._terrainDirty.i0, i );
				this._terrainDirty.i1 = Math.max( this._terrainDirty.i1, i );
				this._terrainDirty.j0 = Math.min( this._terrainDirty.j0, j );
				this._terrainDirty.j1 = Math.max( this._terrainDirty.j1, j );
			} else this._terrainDirty = { i0: i, i1: i, j0: j, j1: j };
			const old = t.heights[ k ];
			const ground = this.baseY - 0.42;
			if ( d <= inner ) {
				t.heights[ k ] = ground;
				t.rock[ k ] = 0;
			} else {
				const u = Math.min( 1, ( d - inner ) / ( outer - inner ) );
				const blend = u * u * ( 3 - 2 * u );
				t.heights[ k ] = ground * ( 1 - blend ) + old * blend;
				t.rock[ k ] *= blend;
			}
		}
		if ( this.terrainGPU ) {
			// 切换时旧福地的恢复区与新福地的整平区合并成一次上传。尤其从大福地
			// 切到小福地时，外侧恢复区也不能漏掉，否则 GPU 会留着旧地形。
			const bounds = previousBounds ? {
				i0: Math.min( previousBounds.i0, i0 ), i1: Math.max( previousBounds.i1, i1 ),
				j0: Math.min( previousBounds.j0, j0 ), j1: Math.max( previousBounds.j1, j1 ),
			} : { i0, i1, j0, j1 };
			const width = bounds.i1 - bounds.i0 + 1, height = bounds.j1 - bounds.j0 + 1;
			// 复用同一块上传缓冲：从大福地切到小福地时这块缓冲可能有一两 MB，
			// 每次切换都新分配一次就会给系统留下回收压力
			let packed = this._terrainScratch;
			if ( ! packed || packed.length < width * height ) packed = this._terrainScratch = new Float32Array( width * height );
			for ( let j = 0; j < height; j ++ ) packed.set( t.heights.subarray( ( bounds.j0 + j ) * t.res + bounds.i0, ( bounds.j0 + j ) * t.res + bounds.i1 + 1 ), j * width );
			this.terrainGPU.heightTexture.upload( width * height === packed.length ? packed : packed.subarray( 0, width * height ), { x: bounds.i0, y: bounds.j0, width, height } );
			this.terrainGPU.refreshShadowHeights?.();
			this.onTerrainChange?.();
		}
	}

	// 只恢复 CPU 高度数据；GPU、阴影与植被由随后的 _clearTerrain 统一提交，
	// 避免一次切换把整套地形资源连续刷新两遍。
	_restoreTerrain() {

		const t = this.terrain;
		for ( const [ k, original ] of this._terrainOriginal ) {
			t.heights[ k ] = original.height;
			t.rock[ k ] = original.rock;
		}

	}

	// ------------------------------------------------------------ 多福地存档
	// 一份存档 = 一个福地列表 + 当前所在福地。切走时只把标量写回列表，
	// 塔位数据（manual / positions）本来就是同一个 Map 引用，不需要搬运。
	_load() {
		let doc = null;
		try { doc = JSON.parse( localStorage.getItem( MERIT_STORAGE_KEY ) || 'null' ); } catch ( e ) { doc = null; }
		const fields = [];
		if ( doc && doc.version === MERIT_FIELD_DOC_VERSION && Array.isArray( doc.fields ) ) {
			for ( const raw of doc.fields.slice( 0, MAX_MERIT_FIELDS ) ) {
				const field = this._readField( raw, fields.length + 1 );
				if ( field && ! fields.some( ( f ) => f.id === field.id ) ) fields.push( field );
			}
		}
		let migrated = false;
		if ( ! fields.length ) {
			// v1 / v2 都是单福地存档：原样搬进第一福地，一座塔的位置都不动
			fields.push( this._readLegacyField( doc ) );
			migrated = true;
		}
		this.fields = fields;
		const active = Number( doc?.active );
		this.activeFieldId = fields.some( ( f ) => f.id === active ) ? active : fields[ 0 ].id;
		this.nextFieldId = Math.max( fields.reduce( ( n, f ) => Math.max( n, f.id + 1 ), 1 ), clampInt( doc?.next, 1, Number.MAX_SAFE_INTEGER, 1 ) );
		this._bindActive();
		if ( migrated ) this._save();
	}

	// v3 的单个福地，以及 v2 的单福地存档，形状相同，用同一段解析
	_readField( raw, ordinal ) {
		if ( ! raw || typeof raw !== 'object' ) return null;
		const id = clampInt( raw.id, 1, Number.MAX_SAFE_INTEGER, 0 );
		if ( ! id ) return null;
		const label = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice( 0, 12 ) : meritFieldName( ordinal );
		const field = emptyFieldState( id, label );
		field.created = Number( raw.created ) || field.created;
		field.ring = clampInt( raw.ring, 2, 1581, 2 );
		field.selectedSize = MERIT_SIZE_OPTIONS.some( ( o ) => o.scale === raw.selectedSize ) ? raw.selectedSize : 1;
		let cursor = clampInt( raw.cursor, 0, MAX_MERIT_TOWERS, 0 );
		if ( Array.isArray( raw.runs ) ) {
			let total = 0;
			for ( const run of raw.runs ) {
				const n = Math.max( 0, Math.floor( Number( run?.n ) || 0 ) );
				if ( ! n || total + n > cursor || ! MERIT_SIZE_OPTIONS.some( ( o ) => o.scale === run.s ) ) break;
				field.runs.push( { s: run.s, n } );
				total += n;
			}
			if ( total !== cursor ) cursor = 0;
		}
		if ( cursor !== 0 && field.runs.length === 0 ) cursor = 0;
		if ( cursor === 0 ) field.runs.length = 0;
		field.cursor = cursor;
		if ( Array.isArray( raw.manual ) ) for ( const item of raw.manual ) {
			const index = Math.floor( Number( item?.[ 0 ] ) ), size = Number( item?.[ 1 ] );
			if ( index >= field.cursor && index < MAX_MERIT_TOWERS && MERIT_SIZE_OPTIONS.some( ( o ) => o.scale === size ) ) field.manual.set( index, size );
		}
		if ( field.cursor + field.manual.size > MAX_MERIT_TOWERS ) field.manual.clear();
		if ( Array.isArray( raw.positions ) ) for ( const item of raw.positions ) {
			const index = Math.floor( Number( item?.[ 0 ] ) ), gx = Math.round( Number( item?.[ 1 ] ) ), gz = Math.round( Number( item?.[ 2 ] ) );
			if ( index >= 0 && index < MAX_MERIT_TOWERS && Number.isFinite( gx ) && Number.isFinite( gz ) ) field.positions.set( index, { gx, gz } );
		}
		return field;
	}

	_readLegacyField( doc ) {
		const field = this._readField( doc && doc.version === 2 ? { ...doc, id: 1, name: meritFieldName( 1 ) } : { id: 1, name: meritFieldName( 1 ) }, 1 )
			|| emptyFieldState( 1, meritFieldName( 1 ) );
		if ( doc && ! doc.version ) {
			// 最早的 25–169 座存档只记 towers[]：按旧顺序还原，位置一座都不改
			field.ring = clampInt( doc.ring, 2, 1581, 2 );
			if ( Array.isArray( doc.towers ) ) for ( const p of doc.towers ) {
				const gx = Math.round( Number( p.gx ) ), gz = Math.round( Number( p.gz ) );
				const index = gridToIndex( gx, gz );
				if ( index < 0 || index >= MAX_MERIT_TOWERS ) continue;
				if ( index < field.cursor || field.manual.has( index ) ) continue;
				if ( index === field.cursor ) {
					field.cursor ++;
					const last = field.runs[ field.runs.length - 1 ];
					if ( last && last.s === 1 ) last.n ++;
					else field.runs.push( { s: 1, n: 1 } );
				} else field.manual.set( index, 1 );
			}
		}
		return field;
	}

	// 把当前福地的状态搬到实例上：之后的落塔、挪位都直接写进这个福地
	_bindActive() {
		const field = this.activeField;
		if ( ! field ) return;
		this.ring = field.ring;
		this.cursor = field.cursor;
		this.selectedSize = field.selectedSize;
		this.runs = field.runs;
		this.manual = field.manual;
		this.positions = field.positions;
		this.positionOwners.clear();
		for ( const [ index, p ] of this.positions ) this.positionOwners.set( `${ p.gx },${ p.gz }`, { index, size: this._sizeAt( index ) } );
	}

	_captureActive() {
		const field = this.activeField;
		if ( ! field ) return;
		field.ring = this.ring;
		field.cursor = this.cursor;
		field.selectedSize = this.selectedSize;
		// 三个集合平时就是同一个引用；这里再对一次，防止外部把它们替换掉
		field.runs = this.runs;
		field.manual = this.manual;
		field.positions = this.positions;
	}

	_document() {
		return {
			version: MERIT_FIELD_DOC_VERSION,
			active: this.activeFieldId,
			next: this.nextFieldId,
			// 旧版与 iOS 存档镜像都用顶层 cursor 判断进度，保留一份
			cursor: this.cursor,
			fields: this.fields.map( ( field ) => ( {
				id: field.id,
				name: field.name,
				created: field.created,
				ring: field.ring,
				cursor: field.cursor,
				selectedSize: field.selectedSize,
				runs: field.runs,
				manual: [ ...field.manual.entries() ],
				positions: [ ...field.positions.entries() ].map( ( [ index, p ] ) => [ index, p.gx, p.gz ] ),
			} ) ),
		};
	}

	_save() {
		this._captureActive();
		try {
			localStorage.setItem( MERIT_STORAGE_KEY, JSON.stringify( this._document() ) );
		} catch ( e ) { /* Non-persistent sessions are supported. */ }
	}

	// ------------------------------------------------------------ 福地增建与切换
	createField( name = '' ) {
		if ( ! this.canCreateField ) {
			this.onNotice?.( `福地已满 ${ MAX_MERIT_FIELDS } 处，可继续在现有福地扩建塔位` );
			return null;
		}
		this._save();
		const id = this.nextFieldId ++;
		const field = emptyFieldState( id, name.trim().slice( 0, 12 ) || meritFieldName( this.fields.length + 1 ) );
		// 新福地沿用当前选定的塔体大小，不重置回标准塔（切回旧福地仍用各自的选择）
		field.selectedSize = this.selectedSize;
		this.fields.push( field );
		this._switch( field );
		this.onNotice?.( `${ field.name } 已开辟 · 25 个塔位待建，旧福地随时可切回`, true );
		return field;
	}

	switchField( id ) {
		const field = this.fields.find( ( f ) => f.id === Number( id ) );
		if ( ! field || field.id === this.activeFieldId ) return false;
		this._save();
		this._switch( field );
		this.onNotice?.( `已切回 ${ field.name } · ${ this.count.toLocaleString( 'zh-CN' ) } 座白塔`, true );
		return true;
	}

	renameField( id, name ) {
		const field = this.fields.find( ( f ) => f.id === Number( id ) );
		const label = String( name || '' ).trim().slice( 0, 12 );
		if ( ! field || ! label ) return false;
		field.name = label;
		this._save();
		this.onChange?.();
		return true;
	}

	_switch( field ) {
		this.activeFieldId = field.id;
		this._bindActive();
		this.maxSize = this._computeMaxSize();
		this._repairLoadedOverlaps();
		// 重活开始之前先落盘：即使 WebKit 在重建画面时被系统中止，重载也会
		// 回到目标福地，不会退回旧福地，更不会丢失刚开辟的福地。
		this._save();
		this.births.clear();
		this.birthDelays.clear();
		// 台基大小由 ring 决定：先恢复旧地形，再把恢复区与新整平区一次性提交。
		const previousBounds = this._terrainDirty;
		this._restoreTerrain();
		this._terrainOriginal.clear();
		this._terrainDirty = null;
		this._clearTerrain( previousBounds );
		if ( typeof this.terrain.buildMinMax === 'function' ) this.terrain.buildMinMax();
		this._buildPlatform();
		this._refreshInstances();
		this._deferScenery();
		this.onChange?.();
	}

	_appendRun( size ) {
		const last = this.runs[ this.runs.length - 1 ];
		if ( last && last.s === size ) last.n ++;
		else this.runs.push( { s: size, n: 1 } );
	}

	_sizeAt( index ) {
		let start = 0;
		for ( const run of this.runs ) {
			if ( index < start + run.n ) return run.s;
			start += run.n;
		}
		return this.manual.get( index ) ?? 1;
	}

	_computeMaxSize() {
		let size = 1;
		for ( const run of this.runs ) size = Math.max( size, run.s );
		for ( const value of this.manual.values() ) size = Math.max( size, value );
		return size;
	}

	_setPosition( index, gx, gz, size = this._sizeAt( index ) ) {
		const previous = this.positions.get( index );
		if ( previous ) {
			const key = `${ previous.gx },${ previous.gz }`;
			if ( this.positionOwners.get( key )?.index === index ) this.positionOwners.delete( key );
		}
		this.positions.set( index, { gx, gz } );
		this.positionOwners.set( `${ gx },${ gz }`, { index, size } );
	}

	_towerAtCell( gx, gz ) {
		const moved = this.positionOwners.get( `${ gx },${ gz }` );
		if ( moved ) return moved;
		const index = gridToIndex( gx, gz );
		if ( index < 0 || this.positions.has( index ) ) return null;
		if ( index < this.cursor ) return { index, size: this._sizeAt( index ) };
		if ( this.manual.has( index ) ) return { index, size: this.manual.get( index ) };
		return null;
	}

	_isSiteFree( gx, gz, size, ignoreIndex = -1 ) {
		if ( ! isSafeTowerSite( gx, gz, size ) || ! isMountainSafeTowerSite( gx, gz, size ) ) return false;
		const half = MERIT_FOUNDATION_HALF * size;
		const x = MERIT_FIELD_POSITION.x + gx * SPACING, z = MERIT_FIELD_POSITION.z + gz * SPACING;
		const reach = half + MERIT_FOUNDATION_HALF * this.maxSize + 2;
		const minX = Math.floor( ( gx * SPACING - reach ) / SPACING ), maxX = Math.ceil( ( gx * SPACING + reach ) / SPACING );
		const minZ = Math.floor( ( gz * SPACING - reach ) / SPACING ), maxZ = Math.ceil( ( gz * SPACING + reach ) / SPACING );
		for ( let cz = minZ; cz <= maxZ; cz ++ ) for ( let cx = minX; cx <= maxX; cx ++ ) {
			const other = this._towerAtCell( cx, cz );
			if ( ! other || other.index === ignoreIndex ) continue;
			const otherX = MERIT_FIELD_POSITION.x + cx * SPACING, otherZ = MERIT_FIELD_POSITION.z + cz * SPACING;
			const clearance = half + MERIT_FOUNDATION_HALF * other.size + 2;
			if ( Math.abs( x - otherX ) < clearance && Math.abs( z - otherZ ) < clearance ) return false;
		}
		return true;
	}

	_repairLoadedOverlaps() {
		let repaired = 0;
		const candidates = new Set( this.positions.keys() );
		// 只核对当前福地，数量完全由这里的实际塔数决定，不设固定扫描额度。
		// 普通塔的连续游程由落塔规则整体保证安全；巨型塔逐座复核，其他福地
		// 在切过去之前既不展开也不检查。
		let start = 0;
		for ( const run of this.runs ) {
			if ( run.s > 1 ) for ( let i = 0; i < run.n; i ++ ) candidates.add( start + i );
			start += run.n;
		}
		for ( const [ index ] of this.manual ) candidates.add( index );
		// Add only logical indices whose cells meet a mountain reserve, rather than
		// walking a potentially ten-million-tower prefix during startup.
		for ( let gz = -85; gz <= 85; gz ++ ) for ( let gx = -85; gx <= 85; gx ++ ) {
			const x = MERIT_FIELD_POSITION.x + gx * SPACING, z = MERIT_FIELD_POSITION.z + gz * SPACING;
			if ( ! isMountainProtected( x, z, 12 ) ) continue;
			const index = gridToIndex( gx, gz );
			if ( index >= 0 && index < this.cursor ) candidates.add( index );
		}
		const indices = [ ...candidates ].sort( ( a, b ) => a - b );
		for ( const index of indices ) {
			const p = this.positions.get( index ) || indexToGrid( index ), size = this._sizeAt( index );
			if ( this._isSiteFree( p.gx, p.gz, size, index ) ) {
				this._ensurePlatformFor( p.gx, p.gz, size );
				continue;
			}
			const safe = this._safeGrid( p.gx, p.gz, size, index );
			this._setPosition( index, safe.gx, safe.gz );
			this._ensurePlatformFor( safe.gx, safe.gz, size );
			repaired ++;
		}
		this.repairedOverlaps = repaired;
		if ( repaired ) this._save();
	}

	_platformRingFor( gx, gz, size ) {
		// Include the complete square foundation, not merely its centre point.
		const foundationReach = Math.max( Math.abs( gx ), Math.abs( gz ) ) * SPACING + MERIT_FOUNDATION_HALF * size + 2;
		return Math.min( 1581, Math.max( 2, Math.ceil( ( foundationReach - 8 ) / SPACING ) ) );
	}

	_ensurePlatformFor( gx, gz, size ) {
		this.ring = Math.max( this.ring, this._platformRingFor( gx, gz, size ) );
	}

	_buildPlatform() {
		// 同一尺寸福地的台基与碰撞完全相同，切换时直接复用，避免反复销毁并
		// 重建 GPU 缓冲；只有扩建到别的 ring 才需要重造。
		if ( this.platform && this.platformRing === this.ring ) return;
		if ( this.platform ) {
			this.group.remove( this.platform );
			this.platform.traverse( ( o ) => { if ( o.isMesh ) o.geometry.dispose(); } );
		}
		// 台基不只是外观：每次新建、切换或扩建都同步重建它的站立面。
		// 只做地面碰撞，不做侧壁碰撞，走到边缘时仍可自由下水。
		if ( this.colliders ) {
			const boxes = this.colliders.boxes;
			for ( let i = boxes.length - 1; i >= 0; i -- ) if ( boxes[ i ].tag === 'meritTerrace' ) boxes.splice( i, 1 );
		}
		this.platform = new Group();
		this.platform.name = `MeritTerrace_${ this.side }`;
		this.platformRing = this.ring;
		const B = new Builder();
		const half = this.platformHalf;
		const addStone = ( minX, maxX, minZ, maxZ ) => {
			if ( maxX - minX < 0.01 || maxZ - minZ < 0.01 ) return;
			B.box( 'stone', ( minX + maxX ) / 2, -0.18, ( minZ + maxZ ) / 2, maxX - minX, 0.36, maxZ - minZ, { tint: lin( 0xb9aa90 ), data: SD( 0.2, 0 ) } );
			this.colliders?.addBox(
				new Vector3( MERIT_FIELD_POSITION.x + ( minX + maxX ) / 2, this.baseY - 0.18, MERIT_FIELD_POSITION.z + ( minZ + maxZ ) / 2 ),
				new Vector3( ( maxX - minX ) / 2, 0.18, ( maxZ - minZ ) / 2 ),
				0, { tag: 'meritTerrace', walkable: true, solid: false },
			);
		};
		const mountainTile = ( minX, maxX, minZ, maxZ ) => {
			for ( const x of [ minX, ( minX + maxX ) / 2, maxX ] )
				for ( const z of [ minZ, ( minZ + maxZ ) / 2, maxZ ] )
					if ( isMountainProtected( MERIT_FIELD_POSITION.x + x, MERIT_FIELD_POSITION.z + z, 1.5 ) ) return true;
			return false;
		};
		const addRect = ( minX, maxX, minZ, maxZ ) => {
			minX = Math.max( -half, minX ); maxX = Math.min( half, maxX );
			minZ = Math.max( -half, minZ ); maxZ = Math.min( half, maxZ );
			if ( maxX <= minX || maxZ <= minZ ) return;
			const cx = MERIT_FIELD_POSITION.x, cz = MERIT_FIELD_POSITION.z;
			const reserve = MOUNTAIN_RESERVES.find( ( m ) =>
				maxX > m.x - m.rx - cx && minX < m.x + m.rx - cx &&
				maxZ > m.z - m.rz - cz && minZ < m.z + m.rz - cz
			);
			if ( ! reserve ) { addStone( minX, maxX, minZ, maxZ ); return; }
			// Subtract the reserve's bounded local rectangle, then contour its
			// ellipse with 12 m paving cells. Work stays bounded even at max level.
			const bx0 = reserve.x - reserve.rx - cx, bx1 = reserve.x + reserve.rx - cx;
			const bz0 = reserve.z - reserve.rz - cz, bz1 = reserve.z + reserve.rz - cz;
			addRect( minX, maxX, minZ, Math.min( maxZ, bz0 ) );
			addRect( minX, maxX, Math.max( minZ, bz1 ), maxZ );
			const iz0 = Math.max( minZ, bz0 ), iz1 = Math.min( maxZ, bz1 );
			addRect( minX, Math.min( maxX, bx0 ), iz0, iz1 );
			addRect( Math.max( minX, bx1 ), maxX, iz0, iz1 );
			const ix0 = Math.max( minX, bx0 ), ix1 = Math.min( maxX, bx1 );
			const nx = Math.ceil( ( ix1 - ix0 ) / SPACING ), nz = Math.ceil( ( iz1 - iz0 ) / SPACING );
			for ( let j = 0; j < nz; j ++ ) for ( let i = 0; i < nx; i ++ ) {
				const x0 = ix0 + i * SPACING, z0 = iz0 + j * SPACING;
				const x1 = Math.min( ix1, x0 + SPACING ), z1 = Math.min( iz1, z0 + SPACING );
				if ( ! mountainTile( x0, x1, z0, z1 ) ) addStone( x0, x1, z0, z1 );
			}
		};
		// Cut the main courtyard out of the terrace instead of covering it as the
		// outer rings arrive. The four rectangles remain valid at every ring size.
		const { x0: hx0, x1: hx1, z0: hz0, z1: hz1 } = MAIN_COURTYARD;
		addRect( -half, hx0, -half, half );
		addRect( hx1, half, -half, half );
		addRect( hx0, hx1, -half, hz0 );
		addRect( hx0, hx1, hz1, half );
		for ( const s of [ -1, 1 ] ) {
			const segments = Math.ceil( half * 2 / SPACING );
			for ( let i = 0; i < segments; i ++ ) {
				const a = -half + i * SPACING, b = Math.min( half, a + SPACING ), mid = ( a + b ) / 2;
				const redVertical = meritEdgeCrossesMainCourtyard( s * half - 0.175, s * half + 0.175, a, b + 0.02 );
				const redHorizontal = meritEdgeCrossesMainCourtyard( a, b + 0.02, s * half - 0.175, s * half + 0.175 );
				if ( ! redVertical && ! isMountainProtected( MERIT_FIELD_POSITION.x + s * half, MERIT_FIELD_POSITION.z + mid, 1 ) )
					B.box( 'stone', s * half, 0.16, mid, 0.35, 0.5, b - a + 0.02, { tint: RED, data: SD( 0.3 ) } );
				if ( ! redHorizontal && ! isMountainProtected( MERIT_FIELD_POSITION.x + mid, MERIT_FIELD_POSITION.z + s * half, 1 ) )
					B.box( 'stone', mid, 0.16, s * half, b - a + 0.02, 0.5, 0.35, { tint: RED, data: SD( 0.3 ) } );
				// Broad stepped revetments hide the FFT water's coarse contact line
				// and replace the former vertical, jagged edge with a gentle shore.
				for ( const [ offset, width, y, height ] of [ [ 0.55, 1.1, -0.28, 0.32 ], [ 1.65, 1.4, -0.58, 0.38 ], [ 3.0, 1.8, -0.94, 0.46 ] ] ) {
					const edge = half + offset;
					const revetmentVertical = meritEdgeCrossesMainCourtyard( s * edge - width / 2, s * edge + width / 2, a, b + 0.08 );
					const revetmentHorizontal = meritEdgeCrossesMainCourtyard( a, b + 0.08, s * edge - width / 2, s * edge + width / 2 );
					if ( ! revetmentVertical && ! isMountainProtected( MERIT_FIELD_POSITION.x + s * edge, MERIT_FIELD_POSITION.z + mid, 2 ) )
						B.box( 'stone', s * edge, y, mid, width, height, b - a + 0.08, { tint: STONE, data: SD( 0.23, 0 ) } );
					if ( ! revetmentHorizontal && ! isMountainProtected( MERIT_FIELD_POSITION.x + mid, MERIT_FIELD_POSITION.z + s * edge, 2 ) )
						B.box( 'stone', mid, y, s * edge, b - a + 0.08, height, width, { tint: STONE, data: SD( 0.23, 0 ) } );
				}
			}
		}
		const center = this.positions.get( Math.max( 0, this.cursor - 1 ) ) || indexToGrid( Math.max( 0, this.cursor - 1 ) );
		const previewRing = Math.min( this.ring, Math.floor( GRID_PREVIEW_SIDE / 2 ) );
		const minX = Math.max( -this.ring, center.gx - previewRing ), maxX = Math.min( this.ring, center.gx + previewRing );
		const minZ = Math.max( -this.ring, center.gz - previewRing ), maxZ = Math.min( this.ring, center.gz + previewRing );
		for ( let gx = minX; gx <= maxX; gx ++ ) for ( let gz = minZ; gz <= maxZ; gz ++ ) {
			if ( isProtectedGrid( gx, gz ) ) continue;
			const x = gx * SPACING, z = gz * SPACING, r = 4.25;
			for ( const s of [ -1, 1 ] ) {
				B.box( 'hard', x + s * r, 0.025, z, 0.055, 0.035, r * 2, { tint: GOLD, data: HARD( 0.3, 0, 0.15, 0.75 ) } );
				B.box( 'hard', x, 0.025, z + s * r, r * 2, 0.035, 0.055, { tint: GOLD, data: HARD( 0.3, 0, 0.15, 0.75 ) } );
			}
		}
		for ( const key of [ 'stone', 'hard' ] ) {
			const batch = B.batches[ key ];
			if ( ! batch || ! batch.vcount ) continue;
			const mesh = new Mesh( batch.build(), this.materials[ key ] );
			mesh.name = `merit_terrace_${ key }`;
			mesh.receiveShadow = true;
			mesh.frustumCulled = false;
			mesh.onBeforeRender = () => this.textures.bake();
			this.platform.add( mesh );
		}
		this.group.add( this.platform );
	}

	// 落下一座塔时只写这一座的实例矩阵与碰撞。旧实现每次都把最多 1536 座塔
	// × 12 段全部重算（约 1.8 万次矩阵合成、近万个 Vector3），手机上每点一次
	// 都是一次明显的分配尖峰，塔越多越容易把 WebContent 拖到被系统回收。
	_appendTower( index, size ) {
		const { gx, gz } = this.positions.get( index ) || indexToGrid( index );
		const tower = { index, gx, gz, size, born: this.births.get( index ) ?? 1 };
		if ( this.renderTowers.length >= RENDER_CAPACITY ) { this._refreshInstances(); return; }
		this.renderTowers.push( tower );
		for ( let stage = 0; stage < this.parts.length; stage ++ ) {
			if ( tower.born * this.parts.length <= stage ) continue;
			const part = this.parts[ stage ];
			if ( part.count >= RENDER_CAPACITY ) break;
			const slot = part.count ++;
			this._writePartMatrix( tower, stage, slot );
			for ( const mesh of part.meshes ) mesh.count = part.count;
		}
		this._addTowerColliders( tower );
	}

	_refreshInstances() {
		this.renderTowers.length = 0;
		// Slots are rebuilt from scratch, so previous-frame positions no longer map to
		// the same instance. Start with no object motion on every rebuilt slot (a stale
		// value could give a just-built tower a bogus motion vector for one frame).
		this._prevY.clear();
		const manualCount = Math.min( this.manual.size, Math.floor( RENDER_CAPACITY / 4 ) );
		const sequentialCount = Math.min( this.cursor, RENDER_CAPACITY - manualCount );
		const start = this.cursor - sequentialCount;
		let runIndex = 0, runStart = 0;
		while ( runIndex < this.runs.length - 1 && start >= runStart + this.runs[ runIndex ].n ) {
			runStart += this.runs[ runIndex ].n;
			runIndex ++;
		}
		for ( let index = start; index < this.cursor; index ++ ) {
			while ( runIndex < this.runs.length - 1 && index >= runStart + this.runs[ runIndex ].n ) {
				runStart += this.runs[ runIndex ].n;
				runIndex ++;
			}
			const { gx, gz } = this.positions.get( index ) || indexToGrid( index );
			this.renderTowers.push( { index, gx, gz, size: this.runs[ runIndex ]?.s || 1, born: this.births.get( index ) ?? 1 } );
		}
		let added = 0;
		for ( const [ index, size ] of this.manual ) {
			if ( added ++ >= manualCount ) break;
			const { gx, gz } = this.positions.get( index ) || indexToGrid( index );
			this.renderTowers.push( { index, gx, gz, size, born: this.births.get( index ) ?? 1 } );
		}
		for ( let stage = 0; stage < this.parts.length; stage ++ ) {
			const part = this.parts[ stage ];
			part.count = 0;
			part.slots.clear();
			for ( const tower of this.renderTowers ) {
				if ( tower.born * this.parts.length <= stage ) continue;
				const slot = part.count ++;
				part.slots.set( tower.index, slot );
				this._writePartMatrix( tower, stage, slot );
			}
			for ( const mesh of part.meshes ) {
				mesh.count = part.count;
				mesh.instanceMatrix.needsUpdate = true;
				mesh.computeBoundingSphere();
			}
		}
		this._refreshColliders();
	}

	// 塔身不能穿，但真实水平的台基、阶顶与瓶座顶可以降落和行走。
	// 侧碰撞与站立面分开：站在平台边缘时，不会再被一根贯通全塔的隐形圆柱推下去。
	_clearTowerColliders() {

		if ( ! this.colliders ) return;
		for ( const key of [ 'boxes', 'cylinders' ] ) {
			const list = this.colliders[ key ];
			for ( let i = list.length - 1; i >= 0; i -- ) if ( list[ i ].tag === 'meritTower' ) list.splice( i, 1 );
		}

	}

	_addTowerColliders( t ) {

		if ( ! this.colliders ) return;
		const k = MERIT_GEOMETRY_SCALE;
		const squareTiers = [
			[ 0, 1.8, 12.6 ], [ 1.8, 2.25, 11.25 ], [ 2.25, 3.15, 10.8 ],
			[ 3.15, 4.05, 9.9 ], [ 4.05, 4.95, 9.0 ], [ 4.95, 5.85, 8.1 ],
		];
		const x = this.group.position.x + t.gx * SPACING;
		const z = this.group.position.z + t.gz * SPACING;
		const y = this.group.position.y, s = k * t.size;
		for ( const [ bottom, top, width ] of squareTiers ) {
			this.colliders.addBox(
				new Vector3( x, y + ( bottom + top ) * s / 2, z ),
				new Vector3( width * s / 2, ( top - bottom ) * s / 2, width * s / 2 ),
				0, { tag: 'meritTower', walkable: true },
			);
		}
		// 瓶座、塔瓶与上部塔刹的侧壁
		this.colliders.addCylinder( x, z, 3.825 * s, y + 5.85 * s, y + 6.3 * s, { tag: 'meritTower' } );
		this.colliders.addCylinder( x, z, 4.5 * s, y + 6.3 * s, y + 12.3 * s, { tag: 'meritTower' } );
		this.colliders.addCylinder( x, z, 1.8 * s, y + 13.5 * s, y + 27 * s, { tag: 'meritTower' } );
		// 圆台的顶面按实际收口半径给站立面；ground-only，不额外扩大侧碰撞
		this.colliders.addCylinder( x, z, 3.6 * s, y + 6.24 * s, y + 6.3 * s, { tag: 'meritTower', walkable: true, solid: false } );
		this.colliders.addCylinder( x, z, 3.6 * s, y + 12.24 * s, y + 12.3 * s, { tag: 'meritTower', walkable: true, solid: false } );
		// 八山平头也是可落脚的方形平面
		this.colliders.addBox( new Vector3( x, y + 12.9 * s, z ), new Vector3( 1.61 * s, 0.6 * s, 1.61 * s ),
			0, { tag: 'meritTower', walkable: true } );

	}

	_refreshColliders() {

		if ( ! this.colliders ) return;
		this._clearTowerColliders();
		for ( const t of this.renderTowers ) this._addTowerColliders( t );

	}

	_writePartMatrix( tower, stage, slot ) {
		const progress = Math.max( 0, Math.min( 1, tower.born * this.parts.length - stage ) );
		const ease = 1 - Math.pow( 1 - progress, 3 );
		// A component rises into place, then the next component begins. Its final
		// architectural scale is fixed from the first visible frame onward.
		this.position.set( tower.gx * SPACING, ( 1 - ease ) * -1.4 * tower.size, tower.gz * SPACING );
		this.scale.setScalar( tower.size );
		this.matrix.compose( this.position, this.quaternion, this.scale );
		const part = this.parts[ stage ];
		const key = tower.index + ':' + stage;
		part.slots.set( tower.index, slot );
		// The instance's own displacement since last frame, applied in world space on the
		// left of the instance matrix (see MeshShader's INSTANCE_PREV branch). Without it the
		// temporal filter cannot see the rising motion and smears the old position into the
		// new one — a visible ghost on the big towers, whose travel is 47x a normal one's.
		let prevY = this._prevY.get( key );
		if ( prevY === undefined ) prevY = this.position.y; // first frame: no object motion
		this._prevY.set( key, this.position.y );
		for ( const mesh of part.meshes ) {
			mesh.setMatrixAt( slot, this.matrix );
			mesh.instanceMatrix.needsUpdate = true;
			if ( mesh.instancePrev ) {
				const p = mesh.instancePrev.array;
				p[ slot * 4 ] = 0;
				p[ slot * 4 + 1 ] = prevY - this.position.y;
				p[ slot * 4 + 2 ] = 0;
				p[ slot * 4 + 3 ] = 1;
				mesh.instancePrev.needsUpdate = true;
			}
		}
	}

	_updateTowerParts( tower ) {
		for ( let stage = 0; stage < this.parts.length; stage ++ ) {
			const part = this.parts[ stage ];
			const visible = tower.born * this.parts.length > stage;
			let slot = part.slots.get( tower.index );
			if ( visible && slot === undefined ) {
				slot = part.count ++;
				for ( const mesh of part.meshes ) mesh.count = part.count;
			}
			if ( visible ) this._writePartMatrix( tower, stage, slot );
		}
	}

	_safeGrid( gx, gz, size, ignoreIndex = -1 ) {
		if ( this._isSiteFree( gx, gz, size, ignoreIndex ) ) return { gx, gz };
		// Search adjacent cells first, one square ring at a time. This keeps a
		// relocated tower and the following towers together instead of jumping
		// to a distant row merely because that row happens to be empty.
		for ( let ring = 1; ring <= 3162; ring ++ ) {
			let best = null, bestScore = Infinity;
			for ( let dz = - ring; dz <= ring; dz ++ ) for ( let dx = - ring; dx <= ring; dx ++ ) {
				if ( Math.max( Math.abs( dx ), Math.abs( dz ) ) !== ring ) continue;
				const safeX = gx + dx, safeZ = gz + dz;
				if ( Math.abs( safeX ) > 1581 || Math.abs( safeZ ) > 1581 ) continue;
				if ( ! this._isSiteFree( safeX, safeZ, size, ignoreIndex ) ) continue;
				// Within the nearest usable local ring, fill inward gaps first.
				// The cluster therefore grows in compact concentric rings rather
				// than random-walking farther away after every relocation.
				const score = Math.hypot( safeX, safeZ ) * 100 + Math.abs( dx ) + Math.abs( dz );
				if ( score < bestScore ) { bestScore = score; best = { gx: safeX, gz: safeZ }; }
			}
			if ( best ) return best;
		}
		// The bounded logical domain is full only in the extreme all-giant case.
		return { gx, gz };
	}

	setSize( size ) {
		if ( ! MERIT_SIZE_OPTIONS.some( ( o ) => o.scale === size ) ) return false;
		this.selectedSize = size;
		this._save();
		this.onChange?.();
		this.onNotice?.( `后续白塔：${ this.sizeOption.label } · ${ this.sizeOption.height }` );
		return true;
	}

	_finishBuild( oldRing, animate, index = - 1 ) {
		if ( this.ring !== oldRing ) {
			this._clearTerrain();
			this._buildPlatform();
			this._deferScenery();
			this.onNotice?.( `福地自动扩建至 ${ this.capacity.toLocaleString( 'zh-CN' ) } 位`, true );
			this._refreshInstances();
		} else if ( index >= 0 ) this._appendTower( index, this._sizeAt( index ) );
		else this._refreshInstances();
		this._save();
		this.onChange?.();
		if ( this.ring === oldRing ) this.onNotice?.( `第 ${ this.count.toLocaleString( 'zh-CN' ) } 座白塔落成 · 福报 +${ MERIT_PER_TOWER }`, true );
		return true;
	}

	// 福地景致（草甸、香柏、经幡）是一次性的大批几何重建。以前它和落塔、扩建
	// 挤在同一帧里完成，手机上等于一次几十 MB 的分配尖峰；现在挪到下一帧再做，
	// 同一帧内多次触发也只做一次。
	_deferScenery() {

		if ( ! this.onExpand ) return;
		if ( this._sceneryJob && typeof cancelAnimationFrame === 'function' ) {
			cancelAnimationFrame( this._sceneryJob );
			this._sceneryJob = 0;
		}
		const run = () => { this._sceneryJob = 0; this.onExpand?.(); };
		if ( typeof requestAnimationFrame === 'function' ) this._sceneryJob = requestAnimationFrame( run );
		else run();

	}

	buildAt( gx, gz, animate = true ) {
		if ( animate && this.isBuilding ) {
			this.onNotice?.( '当前白塔正在营造，完成后才能落下一塔' );
			return false;
		}
		gx = Math.round( gx ); gz = Math.round( gz );
		const index = gridToIndex( gx, gz );
		if ( index < 0 || Math.max( Math.abs( gx ), Math.abs( gz ) ) > this.ring || index >= MAX_MERIT_TOWERS ) {
			this.onNotice?.( '请点击已开辟的金色塔位；连续落塔会自动向外扩建' );
			return false;
		}
		if ( index < this.cursor || this.manual.has( index ) ) {
			this.onNotice?.( '这座塔已经落成，请选择空塔位' );
			return false;
		}
		if ( ! this._isSiteFree( gx, gz, this.selectedSize, index ) ) {
			this.onNotice?.( '主塔或已有白塔的安全占地范围内不能落塔' );
			return false;
		}
		if ( this.count >= MAX_MERIT_TOWERS ) {
			this.onNotice?.( '一千万座白塔已经圆满落成' );
			return false;
		}
		const oldRing = this.ring;
		this.manual.set( index, this.selectedSize );
		this.maxSize = Math.max( this.maxSize, this.selectedSize );
		this._ensurePlatformFor( gx, gz, this.selectedSize );
		if ( animate ) this.births.set( index, 0 );
		return this._finishBuild( oldRing, animate, index );
	}

	buildNext( animate = true, birthDelay = 0 ) {
		if ( animate && this.isBuilding ) {
			this.onNotice?.( '当前白塔正在营造，完成后才能落下一塔' );
			return false;
		}
		if ( this.count >= MAX_MERIT_TOWERS ) {
			this.onNotice?.( '一千万座白塔已经圆满落成' );
			return false;
		}
		const oldRing = this.ring;
		while ( this.cursor < MAX_MERIT_TOWERS ) {
			const index = this.cursor ++;
			if ( this.manual.has( index ) ) {
				this._appendRun( this.manual.get( index ) );
				this.manual.delete( index );
				continue;
			}
			const grid = indexToGrid( index );
			let start = grid;
			if ( index > 0 ) {
				const previous = this.positions.get( index - 1 ) || indexToGrid( index - 1 );
				const hop = Math.max( Math.abs( grid.gx - previous.gx ), Math.abs( grid.gz - previous.gz ) );
				// Once the original sequence leaves the previous tower's neighbourhood,
				// continue around the tower just built. This applies after giants too:
				// never jump back to an inner ring and make the follow camera oscillate.
				if ( hop > 2 ) start = previous;
			}
			const { gx, gz } = this._safeGrid( start.gx, start.gz, this.selectedSize, index );
			if ( gx !== grid.gx || gz !== grid.gz ) this._setPosition( index, gx, gz, this.selectedSize );
			this.maxSize = Math.max( this.maxSize, this.selectedSize );
			// Reserve the enlarged terrace before the birth animation becomes visible.
			this._ensurePlatformFor( gx, gz, this.selectedSize );
			this._appendRun( this.selectedSize );
			if ( animate ) {
				this.births.set( index, 0 );
				if ( birthDelay > 0 ) this.birthDelays.set( index, birthDelay );
			}
			return this._finishBuild( oldRing, animate, this.cursor - 1 );
		}
		return false;
	}

	expand() {
		if ( ! this.canExpand ) {
			this.onNotice?.( '福地已达到一千万座上限' );
			return false;
		}
		const oldRing = this.ring;
		this.ring = Math.min( 1581, this.ring + 1 );
		this._clearTerrain();
		this._buildPlatform();
		this._deferScenery();
		this._save();
		this.onChange?.();
		this.onNotice?.( `福地扩建完成 · 现有 ${ this.capacity.toLocaleString( 'zh-CN' ) } 个塔位`, true );
		return this.ring !== oldRing;
	}

	pick( clientX, clientY, camera, canvas ) {
		const rect = canvas.getBoundingClientRect();
		const nx = ( clientX - rect.left ) / rect.width * 2 - 1;
		const ny = - ( clientY - rect.top ) / rect.height * 2 + 1;
		const a = new Vector3( nx, ny, -1 ).unproject( camera );
		const b = new Vector3( nx, ny, 1 ).unproject( camera );
		const direction = b.sub( a ).normalize();
		if ( Math.abs( direction.y ) < 1e-5 ) return null;
		const distance = ( this.baseY + 0.04 - a.y ) / direction.y;
		if ( distance <= 0 ) return null;
		const x = a.x + direction.x * distance - MERIT_FIELD_POSITION.x;
		const z = a.z + direction.z * distance - MERIT_FIELD_POSITION.z;
		return { gx: Math.round( x / SPACING ), gz: Math.round( z / SPACING ), x, z };
	}

	// 从福地的鸟瞰镜头退出飞行时，镜头通常在台基之外。若脚下是海，
	// 把落点收回到最近的台基边缘；主塔院落与山地保留区则继续寻找安全点。
	landingPoint( x, z, y = this.baseY ) {
		if ( y < this.baseY - 2 ) return null;
		const reach = this.platformHalf + Math.max( 100, this.selectedSize * 12 );
		if ( Math.max( Math.abs( x - MERIT_FIELD_POSITION.x ), Math.abs( z - MERIT_FIELD_POSITION.z ) ) > reach ) return null;
		if ( this.containsWorld( x, z ) ) return { x, z };
		const limit = Math.max( 0, this.platformHalf - 1.25 );
		const lx = Math.max( - limit, Math.min( limit, x - MERIT_FIELD_POSITION.x ) );
		const lz = Math.max( - limit, Math.min( limit, z - MERIT_FIELD_POSITION.z ) );
		const cx = MERIT_FIELD_POSITION.x + lx, cz = MERIT_FIELD_POSITION.z + lz;
		if ( this.containsWorld( cx, cz ) ) return { x: cx, z: cz };
		for ( let ring = 1; ring <= 24; ring ++ ) {
			const radius = ring * 3;
			for ( let step = 0; step < 16; step ++ ) {
				const angle = step * Math.PI / 8;
				const px = Math.max( MERIT_FIELD_POSITION.x - limit, Math.min( MERIT_FIELD_POSITION.x + limit, cx + Math.cos( angle ) * radius ) );
				const pz = Math.max( MERIT_FIELD_POSITION.z - limit, Math.min( MERIT_FIELD_POSITION.z + limit, cz + Math.sin( angle ) * radius ) );
				if ( this.containsWorld( px, pz ) ) return { x: px, z: pz };
			}
		}
		return { x: MERIT_FIELD_POSITION.x, z: MERIT_FIELD_POSITION.z };
	}

	cameraPoseForTower( index, origin ) {
		const grid = this.positions.get( index ) || indexToGrid( index );
		const size = this._sizeAt( index );
		const cx = MERIT_FIELD_POSITION.x + grid.gx * SPACING;
		const cz = MERIT_FIELD_POSITION.z + grid.gz * SPACING;
		const targetY = this.baseY + 4.8 * size;
		const radius = 30 + size * 10;
		let dx = origin.x - cx, dz = origin.z - cz;
		const length = Math.hypot( dx, dz );
		if ( length < 0.001 ) { dx = 0.55; dz = 1; }
		else { dx /= length; dz /= length; }
		// Follow in the horizontal plane only; the player's chosen flight height is preserved.
		const pos = new Vector3( cx + dx * radius, origin.y, cz + dz * radius );
		const lookX = cx - pos.x, lookZ = cz - pos.z;
		return {
			position: pos,
			yaw: Math.atan2( - lookX, - lookZ ),
			pitch: Math.atan2( targetY - pos.y, Math.hypot( lookX, lookZ ) ),
		};
	}

	overviewCamera( fly ) {
		const visibleSide = Math.min( this.side, GRID_PREVIEW_SIDE );
		const radius = visibleSide * SPACING * 0.65 + 20 + this.selectedSize * 10;
		const center = this.count ? ( this.positions.get( Math.max( 0, this.cursor - 1 ) ) || indexToGrid( Math.max( 0, this.cursor - 1 ) ) ) : { gx: 0, gz: 0 };
		const cx = MERIT_FIELD_POSITION.x + center.gx * SPACING;
		const cz = MERIT_FIELD_POSITION.z + center.gz * SPACING;
		const targetY = this.baseY + 5 * this.selectedSize;
		const pos = new Vector3( cx + radius * 0.65, this.baseY + radius * 0.8, cz + radius );
		const dx = cx - pos.x, dz = cz - pos.z;
		fly.setPose( pos, Math.atan2( -dx, -dz ), Math.atan2( targetY - pos.y, Math.hypot( dx, dz ) ) );
	}

	update( dt ) {
		if ( ! this.births.size ) return;
		for ( let i = 0; i < this.renderTowers.length; i ++ ) {
			const tower = this.renderTowers[ i ];
			if ( tower.born >= 1 ) continue;
			const delay = this.birthDelays.get( tower.index ) || 0;
			if ( delay > 0 ) {
				if ( delay > dt ) {
					this.birthDelays.set( tower.index, delay - dt );
					continue;
				}
				this.birthDelays.delete( tower.index );
			}
			tower.born = Math.min( 1, tower.born + dt / meritBuildDuration( tower.size ) );
			this.births.set( tower.index, tower.born );
			this._updateTowerParts( tower );
			if ( tower.born >= 1 ) this.births.delete( tower.index );
		}
	}
}
