// 塔腹装藏 —— 固化模型，内外一体
//
// 立式宝箧印陀罗尼咒轮、供桌和整片真实元宝地已离线烘进一份不可变模型：
// public/models/enshrine/enshrinement.glb（咒轮贴图内嵌其中）。
// 运行时不生成几何、不摆放元宝，只加载一次这份模型。
//
// 每座塔各自持有一个模型实例，拥有独立的矩阵、缩放和显隐；几何与材质在
// 实例之间共享。元宝地是一整块静态网格，不是一批独立元宝对象。
//
// 玩家不能穿塔（塔有碰撞）。要看里面，用「透视眼」把塔瓶外壳调成半透明，
// 原本就在塔腹里的立式咒轮与元宝便露出来。

import {
	Group, Mesh, InstancedMesh, BufferGeometry, BufferAttribute,
	Matrix4, Quaternion, Vector3,
} from '../../engine/index.js';
import { Material } from '../../engine/render/Material.js';
import { standard } from '../../materials/Materials.js';
import { ShaderModule } from '../../engine/gpu/Shader.js';
import { Texture } from '../../engine/gpu/Texture.js';
import { loadGLB, decodeImage } from '../../engine/loaders/GLTF.js';
import { generateMipmaps } from '../../engine/gpu/Mipmaps.js';

// 塔瓶（第 8 个建造步骤）在 27 m 塔上的控制尺寸，与 WhitePagoda._step8 一致
const BODY = { stage: 7 };
const CAPACITY = 48;      // 同时挂内部装藏的塔数上限（只有近处的塔会挂）
const VIEW_DIST = 90;     // 装藏按距离挂载：远处的塔从外面也看不到肚子里

const MODEL_URL = ( import.meta.env?.BASE_URL || '/' ) + 'models/enshrine/enshrinement.glb';

export class Enshrinement {

	constructor( { scene, meritField, whitePagoda } ) {

		this.meritField = meritField;
		this.whitePagoda = whitePagoda;
		this.group = new Group();
		this.group.name = 'Enshrinement';
		// 挂在塔群下面：实例矩阵直接沿用塔的局部坐标，内外天然对齐
		meritField.group.add( this.group );

		this.xray = false;
		this.meshes = [];
		this.mainMeshes = [];
		this.textures = [];
		this.scrollStats = [];
		this.pages = [];
		this._shellOutputs = new Map();
		this._m = new Matrix4();
		this._p = new Vector3();
		this._q = new Quaternion();
		this._s = new Vector3();
		this._lastCam = new Vector3( Infinity, Infinity, Infinity );
		this._lastCount = - 1;
		this._lastField = 0;

		// 模型与图集都只加载一次，之后每座塔复用同一份不可变资源
		this.ready = this._load();

	}

	// 主塔用普通 Mesh，挂在塔瓶建造步骤下；福地塔共用另一份实例化几何。
	_add( geometry, material, name ) {

		if ( this.whitePagoda ) {

			const main = new Mesh( geometry.clone(), material );
			main.name = 'MainPagoda_' + name;
			main.frustumCulled = false;
			main.receiveShadow = true;
			this.whitePagoda.steps[ BODY.stage ].add( main );
			this.mainMeshes.push( main );

		}

		// 装藏按 27 m 塔设计；塔的几何里烘了 MERIT_GEOMETRY_SCALE，这里同样烘上，
		// 于是实例矩阵（位置 + tower.size）就能和塔瓶完全共用
		const k = this.meritField.scaleFactor;
		geometry.scale( k, k, k );
		const mesh = new InstancedMesh( geometry, material, CAPACITY );
		mesh.name = name;
		mesh.count = 0;
		mesh.frustumCulled = false;
		this.group.add( mesh );
		this.meshes.push( mesh );
		return mesh;

	}

	_geometry( primitive ) {

		const geometry = new BufferGeometry();
		const A = primitive.attributes;
		geometry.setAttribute( 'position', new BufferAttribute( A.POSITION.array.slice(), 3 ) );
		if ( A.NORMAL ) geometry.setAttribute( 'normal', new BufferAttribute( A.NORMAL.array.slice(), 3 ) );
		else geometry.computeVertexNormals();
		if ( A.TEXCOORD_0 ) geometry.setAttribute( 'uv', new BufferAttribute( Float32Array.from( A.TEXCOORD_0.array ), 2 ) );
		if ( A.COLOR_0 ) geometry.setAttribute( 'color', new BufferAttribute( Float32Array.from( A.COLOR_0.array ), 3 ) );
		if ( primitive.indices ) geometry.setIndex( new BufferAttribute( primitive.indices.slice(), 1 ) );
		return geometry;

	}

	async _paperTexture( gltf, index, label ) {

		const image = gltf.images[ index ];
		if ( ! image?.bytes ) throw new Error( `装藏模型缺少贴图：${ label }` );
		const px = await decodeImage( image.bytes, image.mimeType );
		const texture = new Texture( {
			label,
			width: px.width, height: px.height,
			format: 'rgba8unorm-srgb',
			data: px.data, mips: true,
			usage: [ 'sample', 'copyDst' ], sampler: 'anisoClamp',
		} );
		texture.getGPU();
		generateMipmaps( texture );
		return texture;

	}

	// 金盘咒轮：盘面是"金地朱砂"贴图，并用笔画与金地的亮度差反推刻痕，
	// 让朱砂字在金面上呈现斜光下的凹刻明暗，而不是一张平贴的印刷图。
	_wheelMaterial( texture ) {

		const module = new ShaderModule( {
			name: 'mantraWheelTex',
			bindings: { wheelTex: { texture } },
			code: '',
		} );
		const mat = new Material( {
			name: 'MantraWheel',
			modules: [ module ],
			lit: false,
			side: 'front',
			surface: /* wgsl */`
	let step = 0.0016;
	let c = textureSample( wheelTex, smpAnisoClamp, in.uv );
	let lf = textureSample( wheelTex, smpAnisoClamp, in.uv - vec2f( step, 0.0 ) ).g;
	let rt = textureSample( wheelTex, smpAnisoClamp, in.uv + vec2f( step, 0.0 ) ).g;
	let dn = textureSample( wheelTex, smpAnisoClamp, in.uv + vec2f( 0.0, step ) ).g;
	let up = textureSample( wheelTex, smpAnisoClamp, in.uv - vec2f( 0.0, step ) ).g;
	let shade = clamp( 1.0 + ( lf - rt ) * 4.2 + ( dn - up ) * 4.2, 0.5, 1.6 );
	s.albedo = c.rgb * shade;
	// 塔腹幽暗，给一点自发光，朱砂字才读得出来
	s.emissive = c.rgb * 0.14;
	s.roughness = 0.42;
	s.metalness = 0.0;
`,
		} );
		mat.lightingHooks = false;
		return mat;

	}

	_structureMaterials() {

		return {
			CarvedStand: standard( {
				name: 'CarvedSandalwood',
				// 深紫檀：经架若也用亮金色，收卷的金笺经卷会整个融进架子里
				color: 0x3a2314, roughness: 0.62, metalness: 0.0,
				emissive: 0x0b0603, emissiveIntensity: 0.14, envMapIntensity: 0.25,
			} ),
			GoldFittings: standard( {
				name: 'GildedFittings',
				color: 0xe6b155, roughness: 0.5, metalness: 0.85,
				emissive: 0x1e1204, envMapIntensity: 0.35,
			} ),
			IngotFloor: standard( {
				name: 'GoldIngots',
				// 塔腹里没有环境反射，金属度太高会把金元宝压成一片暗褐；
				// 降到一半、补一点自发光，才是黄澄澄的金子
				color: 0xf0c876, roughness: 0.30, metalness: 0.55,
				emissive: 0x3a2408, emissiveIntensity: 0.5, envMapIntensity: 0.55,
				vertexColors: true,
			} ),
		};

	}

	async _load() {

		try {

			const gltf = await loadGLB( MODEL_URL );
			const wheelTexture = await this._paperTexture( gltf, 0, 'mantra_wheel_baked' );
			this.textures = [ wheelTexture ];
			const materials = {
				...this._structureMaterials(),
				MantraWheel: this._wheelMaterial( wheelTexture ),
			};

			for ( let i = 0; i < gltf.meshes.length; i ++ ) {

				const name = gltf.json.meshes[ i ]?.name || 'Part' + i;
				for ( const primitive of gltf.meshes[ i ] ) {

					const material = materials[ name ];
					if ( ! material ) continue;
					this._add( this._geometry( primitive ), material, name );

				}

			}

			const meta = gltf.json.extras || {};
			this.modelInfo = meta;
			this.scrollStats = meta.scrolls || [];
			this.totalChars = meta.totalChars || 0;
			this.ingotLoaded = true;
			this.loaded = true;

		} catch ( error ) {

			this.error = error.message;
			console.error( 'Enshrinement: 固化模型加载失败', error );
			throw error;

		}

	}

	// 透视眼：只把塔瓶外壳调成半透明，装藏本来就在塔里，不用另外显隐
	setXray( on ) {

		this.xray = !! on;
		const materials = [ this.meritField.bodyMaterial, this.whitePagoda?.bodyMaterial ];
		for ( const mat of materials ) {

			if ( ! mat ) continue;
			if ( ! this._shellOutputs.has( mat ) ) this._shellOutputs.set( mat, mat.output || '' );
			const output = this._shellOutputs.get( mat );
			// 石材自己的 surface 会改写 alpha，所以透明度要在光照之后统一压下去；
			// 另外 transparent 是后改的，blending 必须一起切，否则 alpha 不参与混合
			mat.output = this.xray ? output + '\n\tr.color.a = 0.10;' : output;
			mat.transparent = this.xray;
			mat.blending = this.xray ? 'normal' : 'none';
			mat.depthWrite = ! this.xray;
			mat.needsUpdate = true;

		}

	}

	// 给近处、且塔瓶已经建成的塔挂上装藏；矩阵与塔瓶完全一致。
	// 相机没动、塔也没变的时候不重写实例缓冲：这里本来每帧都要给四个网格
	// 各写最多 48 个矩阵再上传，手机上属于纯浪费的显存带宽。
	update( camera ) {

		const field = this.meritField;
		const cam = camera.position;
		if ( ! this._needsUpdate( field, cam ) ) return;
		this._lastCam.copy( cam );
		this._lastCount = field.renderTowers.length;
		this._lastField = field.activeFieldId;
		const stages = field.parts.length;
		const spacing = field.spacing;
		const fx = field.group.position.x, fz = field.group.position.z;
		let n = 0;

		for ( const tower of field.renderTowers ) {

			if ( n >= CAPACITY ) break;
			if ( tower.born * stages <= BODY.stage ) continue;      // 塔瓶还没建到
			const x = tower.gx * spacing, z = tower.gz * spacing;
			const dx = fx + x - cam.x, dz = fz + z - cam.z;
			if ( dx * dx + dz * dz > VIEW_DIST * VIEW_DIST ) continue;

			// 与 MeritField._writePartMatrix 在塔瓶这一步的写法保持一致
			const progress = Math.max( 0, Math.min( 1, tower.born * stages - BODY.stage ) );
			const ease = 1 - Math.pow( 1 - progress, 3 );
			this._p.set( x, ( 1 - ease ) * - 1.4 * tower.size, z );
			this._s.setScalar( tower.size );
			this._m.compose( this._p, this._q, this._s );
			for ( const mesh of this.meshes ) mesh.setMatrixAt( n, this._m );
			n ++;

		}

		for ( const mesh of this.meshes ) {

			mesh.count = n;
			mesh.instanceMatrix.needsUpdate = true;

		}

	}

	_needsUpdate( field, cam ) {

		// 落塔动画期间矩阵每帧都在变，必须跟上
		if ( field.births.size ) return true;
		if ( this._lastField !== field.activeFieldId || this._lastCount !== field.renderTowers.length ) return true;
		if ( ! this._lastCam ) return true;
		const dx = cam.x - this._lastCam.x, dy = cam.y - this._lastCam.y, dz = cam.z - this._lastCam.z;
		return dx * dx + dy * dy + dz * dz > 0.36;

	}

}
