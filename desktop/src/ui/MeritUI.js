import { MERIT_SIZE_OPTIONS } from '../world/MeritField.js';

// 自动造塔：一座落成后隔这么久再落下一塔，让“落成”看得见。营造期间只等待，不排队。
const AUTO_GAP = 0.35;

export class MeritUI {

	constructor( app ) {

		this.app = app;
		this.field = app.meritField;
		this.active = false;
		this.follow = null;
		this.buildingIndex = null;
		this.auto = false;
		this._autoGap = 0;
		this.root = document.createElement( 'section' );
		this.root.className = 'merit-panel tw-interactive';
		this.root.setAttribute( 'aria-label', '造塔福地' );
		this.root.innerHTML = `
			<header><div><span>塔林愿心</span><h2>造塔福地</h2></div><strong><b data-role="merit">0</b><small>福报</small></strong></header>
			<button class="merit-fieldbar" data-action="fields" aria-expanded="false">
				<b data-role="fieldname">第 1 福地</b>
				<em data-role="fieldmeta">1 / 1000</em>
				<span data-role="fieldarrow">切换</span>
			</button>
			<div class="merit-stats"><span>已建 <b data-role="count">0</b> 座</span><span>塔位 <b data-role="capacity">25</b></span><span>累计 <b data-role="total">0</b> 座</span></div>
			<div class="merit-capacity"><i data-role="bar"></i></div>
			<div class="merit-fields" data-role="fieldpanel" hidden>
				<div class="merit-fields-head">共 <b data-role="fieldtotal">1</b> 处福地 · 切换不会影响已建白塔</div>
				<div class="merit-fields-list" data-role="fieldrows"></div>
				<div class="merit-fields-foot">
					<button data-action="newfield" class="merit-primary">另辟新福地</button>
					<button data-action="fields">收起</button>
				</div>
			</div>
			<label class="merit-size"><span>新建塔体</span><select data-role="size">${ MERIT_SIZE_OPTIONS.map( ( o ) => `<option value="${ o.scale }">${ o.label } · ${ o.height }</option>` ).join( '' ) }</select></label>
			<p data-role="status">点击“落下一塔”，从方台到宝顶逐构件营造；空间不足时福地自动扩建。</p>
			<div class="merit-scenery">当前风景 · <b data-role="scenery">高原草甸</b></div>
			<div class="merit-actions">
				<button data-action="visit" class="merit-primary">进入福地</button>
				<button data-action="build">落下一塔</button>
				<button data-action="auto" class="merit-auto" aria-pressed="false">自动造塔 · 关</button>
				<button data-action="expand">扩建至 49 位</button>
				<button data-action="overview">塔林全景</button>
				<button data-action="xray" class="merit-xray" aria-pressed="false" title="透视塔腹装藏（快捷键 X）">透视眼 · 关</button>
			</div>
			<div class="merit-foot"><span data-role="mode">点击造塔未开启</span><button data-action="main">返回主塔</button></div>`;
		document.body.appendChild( this.root );
		this.notice = document.createElement( 'div' );
		this.notice.className = 'merit-notice tw-interactive';
		this.notice.setAttribute( 'role', 'status' );
		document.body.appendChild( this.notice );
		this.root.addEventListener( 'click', ( event ) => {
			const row = event.target.closest( '[data-field]' );
			if ( row ) {
				this.pickField( Number( row.dataset.field ) );
				return;
			}
			const button = event.target.closest( '[data-action]' );
			if ( button ) this.action( button.dataset.action );
		} );
		this.xrayButton = this.root.querySelector( '[data-action="xray"]' );
		this.autoButton = this.root.querySelector( '[data-action="auto"]' );
		this.fieldPanel = this.root.querySelector( '[data-role="fieldpanel"]' );
		this.fieldRows = this.root.querySelector( '[data-role="fieldrows"]' );
		this.fieldSignature = '';
		this.xrayOn = null;
		this.sizeSelect = this.root.querySelector( '[data-role="size"]' );
		this.sizeSelect.addEventListener( 'change', () => {
			this.field.setSize( Number( this.sizeSelect.value ) );
		} );
		this.field.onChange = () => this.refresh();
		this.field.onNotice = ( text, blessing = false ) => this.showNotice( text, blessing );
		this.refresh();

	}

	action( name ) {

		switch ( name ) {
			case 'visit': this.visit(); break;
			case 'build':
				if ( ! this.active ) this.setActive( true );
				this.buildOnce();
				break;
			case 'auto': this.toggleAuto(); break;
			case 'expand': this.field.expand(); break;
			case 'fields': this.toggleFields(); break;
			case 'newfield': this.newField(); break;
			case 'overview': this.visit( false ); break;
			case 'xray': {
				const enshrinement = this.app.enshrinement;
				if ( ! enshrinement ) break;
				enshrinement.setXray( ! enshrinement.xray );
				this.refreshXray();
				this.showNotice( enshrinement.xray ? '透视眼 · 开 —— 塔腹里的经卷与金元宝' : '透视眼 · 关' );
				break;
			}
			case 'main':
				if ( this.auto ) this.setAuto( false, '已返回主塔 · 自动造塔停止' );
				this.follow = null; this.setActive( false ); this.app.setFreeCam( true ); this.app.whitePagoda.overviewCamera( this.app.fly );
				break;
		}

	}

	// ------------------------------------------------------------ 自动造塔
	// 提交一座。营造期间 buildNext 自己会拒绝，所以这里永远不会排队。
	buildOnce() {

		// Let the gentle camera move finish before the visible rising animation.
		if ( ! this.field.buildNext( true, 1.2 ) ) return false;
		this.followTower( this.field.cursor - 1 );
		return true;

	}

	// 点一下开始，再点一下停下。按钮永不禁用：停下只是不再提交下一座，
	// 正在营造的这一座会完整建完，不会留下半座塔。
	toggleAuto() { this.setAuto( ! this.auto ); }

	setAuto( on, notice ) {

		on = !! on;
		if ( on === this.auto ) return this.auto;
		this.auto = on;
		if ( on ) {
			if ( ! this.active ) this.setActive( true );
			this._autoGap = 0;
			this.showNotice( '自动造塔已开启 · 每座落成后自动落下一塔，再点一次停下' );
		} else if ( notice ) this.showNotice( notice );
		this.refreshAuto();
		return this.auto;

	}

	// 每帧驱动：只有当前这一座完全落成（field.isBuilding 为假）才提交下一座。
	driveAuto( dt ) {

		if ( ! this.auto ) return;
		if ( this.field.isBuilding ) { this._autoGap = AUTO_GAP; return; }
		this._autoGap -= dt;
		if ( this._autoGap > 0 ) return;
		// 提交不了（塔林圆满等）就停下，理由由福地自己的提示给出。
		if ( ! this.buildOnce() ) { this.auto = false; this.refreshAuto(); }

	}

	refreshAuto() {

		const b = this.autoButton;
		if ( ! b ) return;
		b.textContent = this.auto ? '自动造塔 · 开' : '自动造塔 · 关';
		b.classList.toggle( 'is-on', this.auto );
		b.setAttribute( 'aria-pressed', String( this.auto ) );

	}

	// ------------------------------------------------------------ 多福地
	toggleFields( force ) {

		const open = force === undefined ? this.fieldPanel.hidden : !! force;
		this.fieldPanel.hidden = ! open;
		this.root.querySelector( '[data-action="fields"]' ).setAttribute( 'aria-expanded', String( open ) );
		this.root.querySelector( '[data-role="fieldarrow"]' ).textContent = open ? '收起' : '切换';
		if ( open ) this.renderFields();
		this.root.classList.toggle( 'is-fields', open );

	}

	renderFields() {

		const field = this.field;
		const rows = [];
		// 一处福地一行；没建过塔的福地也保留，随时可以切回来继续
		for ( const item of field.fields ) {
			const towers = item.id === field.activeFieldId ? field.count : item.cursor + item.manual.size;
			const capacity = Math.min( 1e7, ( item.ring * 2 + 1 ) ** 2 );
			const active = item.id === field.activeFieldId;
			rows.push( `<button class="merit-field-row${ active ? ' is-on' : '' }" data-field="${ item.id }">
				<b>${ this.escape( item.name ) }</b>
				<span>${ towers.toLocaleString( 'zh-CN' ) } 座 · ${ capacity.toLocaleString( 'zh-CN' ) } 塔位</span>
				${ active ? '<i>当前</i>' : '' }
			</button>` );
		}
		this.fieldRows.innerHTML = rows.join( '' );
		this.root.querySelector( '[data-role="fieldtotal"]' ).textContent = field.fieldCount.toLocaleString( 'zh-CN' );
		this.fieldSignature = `${ field.fieldCount }/${ field.activeFieldId }`;
		const list = this.fieldRows;
		// 打开面板时把当前福地滚到眼前，一千处福地也不会找不到自己
		const current = list.querySelector( '.is-on' );
		if ( current ) current.scrollIntoView?.({ block: 'nearest' });

	}

	escape( text ) {

		return String( text ).replace( /[&<>"]/g, ( c ) => ( { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } )[ c ] );

	}

	pickField( id ) {

		if ( id === this.field.activeFieldId ) { this.toggleFields( false ); return; }
		if ( this.auto ) this.setAuto( false, '已切换福地 · 自动造塔停止' );
		this.follow = null;
		this.buildingIndex = null;
		if ( this.field.switchField( id ) ) {
			this.renderFields();
			this.root.querySelector( '[data-role="fieldarrow"]' ).textContent = '收起';
		}

	}

	newField() {

		if ( this.auto ) this.setAuto( false, '已另辟新福地 · 自动造塔停止' );
		this.follow = null;
		this.buildingIndex = null;
		if ( ! this.field.createField() ) return;
		this.renderFields();

	}

	followTower( index ) {

		this.buildingIndex = index;
		this.app.setFreeCam( true );
		const fly = this.app.fly;
		const pose = this.field.cameraPoseForTower( index, this.app.camera.position );
		const yawDelta = Math.atan2( Math.sin( pose.yaw - fly.yaw ), Math.cos( pose.yaw - fly.yaw ) );
		this.follow = {
			time: 0, duration: 1.25,
			fromPosition: this.app.camera.position.clone(),
			fromYaw: fly.yaw, fromPitch: fly.pitch,
			toPosition: pose.position, toYaw: fly.yaw + yawDelta, toPitch: pose.pitch,
		};

	}

	update( dt ) {

		this.refreshXray();
		this.driveAuto( dt );
		const f = this.follow;
		if ( f ) {
			f.time = Math.min( f.duration, f.time + dt );
			const t = f.time / f.duration, ease = t * t * ( 3 - 2 * t );
			const position = f.fromPosition.clone().lerp( f.toPosition, ease );
			this.app.fly.setPose( position, f.fromYaw + ( f.toYaw - f.fromYaw ) * ease, f.fromPitch + ( f.toPitch - f.fromPitch ) * ease );
			this.app.fly.velocity.set( 0, 0, 0 );
			if ( t >= 1 ) this.follow = null;
		}
		if ( this.buildingIndex !== null ) {
			const tower = this.field.renderTowers.find( ( item ) => item.index === this.buildingIndex );
			if ( tower ) {
				const stage = Math.min( this.field.parts.length - 1, Math.floor( tower.born * this.field.parts.length ) );
				const status = this.root.querySelector( '[data-role="status"]' );
				if ( tower.born < 1 ) status.textContent = `正在营造 · ${ String( stage + 1 ).padStart( 2, '0' ) } / 12 ${ this.field.parts[ stage ].name }`;
				else {
					status.textContent = `第 ${ this.field.count.toLocaleString( 'zh-CN' ) } 座白塔 · 十二构件营造完成`;
					this.buildingIndex = null;
				}
			}
		}

	}

	visit( activate = true ) {

		this.follow = null;
		this.app.setFreeCam( true );
		this.field.overviewCamera( this.app.fly );
		if ( activate ) this.setActive( true );

	}

	setActive( on ) {

		this.active = on;
		document.body.classList.toggle( 'merit-building', on );
		this.root.classList.toggle( 'is-active', on );
		this.refresh();
		if ( on ) this.showNotice( '顺序落塔已开启 · 飞行视角可继续自由操作' );

	}

	showNotice( text, blessing = false ) {

		this.notice.textContent = text;
		this.notice.classList.toggle( 'is-blessing', blessing );
		this.notice.classList.remove( 'is-on' );
		void this.notice.offsetWidth;
		this.notice.classList.add( 'is-on' );
		clearTimeout( this._noticeTimer );
		this._noticeTimer = setTimeout( () => this.notice.classList.remove( 'is-on' ), 2400 );
		this.root.querySelector( '[data-role="status"]' ).textContent = text;

	}

	refreshXray() {

		const on = !! this.app.enshrinement?.xray;
		if ( on === this.xrayOn ) return;
		this.xrayOn = on;
		this.xrayButton.textContent = on ? '透视眼 · 开' : '透视眼 · 关';
		this.xrayButton.classList.toggle( 'is-on', on );
		this.xrayButton.setAttribute( 'aria-pressed', String( on ) );

	}

	refresh() {

		this.refreshXray();
		this.refreshAuto();
		const field = this.field;
		const count = field.count, capacity = field.capacity;
		this.root.querySelector( '[data-role="merit"]' ).textContent = field.merit.toLocaleString( 'zh-CN' );
		this.root.querySelector( '[data-role="count"]' ).textContent = count.toLocaleString( 'zh-CN' );
		this.root.querySelector( '[data-role="capacity"]' ).textContent = capacity.toLocaleString( 'zh-CN' );
		this.root.querySelector( '[data-role="total"]' ).textContent = field.totalCount.toLocaleString( 'zh-CN' );
		this.root.querySelector( '[data-role="fieldname"]' ).textContent = field.activeFieldName;
		this.root.querySelector( '[data-role="fieldmeta"]' ).textContent = `${ field.fieldCount.toLocaleString( 'zh-CN' ) } / 1000 处`;
		this.root.querySelector( '[data-role="bar"]' ).style.width = `${ Math.min( 100, count / capacity * 100 ) }%`;
		this.root.querySelector( '[data-role="mode"]' ).textContent = this.active ? '顺序落塔 · 飞行视角可用' : '点击“落下一塔”开始';
		this.root.querySelector( '[data-role="scenery"]' ).textContent = this.field.scenery?.biomeName || '高原草甸 · 金色野花';
		this.sizeSelect.value = String( this.field.selectedSize );
		const expand = this.root.querySelector( '[data-action="expand"]' );
		expand.textContent = this.field.canExpand ? `扩建至 ${ this.field.nextCapacity.toLocaleString( 'zh-CN' ) } 位` : '千万塔林已圆满';
		expand.disabled = ! this.field.canExpand;
		const create = this.root.querySelector( '[data-action="newfield"]' );
		create.disabled = ! field.canCreateField;
		create.textContent = field.canCreateField ? '另辟新福地' : '福地已满 1000 处';
		// 面板开着的时候，塔数变化也要跟着走；只在福地增删或切换时重建
		const signature = `${ field.fieldCount }/${ field.activeFieldId }`;
		if ( ! this.fieldPanel.hidden ) {
			if ( signature !== this.fieldSignature ) this.renderFields();
			else {
				const active = this.fieldRows.querySelector( '.merit-field-row.is-on span' );
				if ( active ) active.textContent = `${ count.toLocaleString( 'zh-CN' ) } 座 · ${ capacity.toLocaleString( 'zh-CN' ) } 塔位`;
			}
		}

	}

}
