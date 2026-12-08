/* 白塔营造 iOS 触屏层
 *
 * Injected by the native shell (WKUserScript, atDocumentEnd). The bundled web
 * project is untouched: this file only writes into the game's existing Input
 * object and calls the existing PagodaUI / MeritUI actions, and mirrors the
 * desktop panels' text into a thumb-friendly bottom sheet.
 *
 *   left  : floating joystick (8-way, push to the rim to run)
 *   right : drag to look around
 *   right : build / jump-or-rise / sink / fly buttons
 */
( () => {

	'use strict';

	const CSS = `
		.twm, .twm-sheet { -webkit-user-select:none; user-select:none; -webkit-tap-highlight-color:transparent;
			font-family:-apple-system,'PingFang SC','Noto Sans SC',sans-serif; }
		.twm { position:fixed; inset:0; pointer-events:none; z-index:9000; }
		.twm [hidden], .twm-sheet[hidden] { display:none !important; }
		.twm-stick-zone { position:absolute; left:0; bottom:0; width:42%; height:72%; pointer-events:auto; touch-action:none; }
		.twm-stick-base { position:fixed; width:132px; height:132px; transform:translate(-50%,-50%); border-radius:50%;
			background:radial-gradient(circle,rgba(14,22,30,.34) 0%,rgba(14,22,30,.16) 62%,rgba(14,22,30,0) 72%);
			border:1.5px solid rgba(255,244,224,.22); opacity:.55; transition:opacity .15s; pointer-events:none; }
		.twm-stick-base.is-live { opacity:1; }
		.twm-stick-ring { position:absolute; inset:16px; border-radius:50%; border:1px dashed rgba(255,244,224,.16); }
		.twm-stick-knob { position:absolute; left:50%; top:50%; width:58px; height:58px; border-radius:50%;
			transform:translate(-50%,-50%); background:radial-gradient(circle at 36% 30%,rgba(255,252,244,.92),rgba(214,196,163,.72) 70%);
			border:1px solid rgba(255,255,255,.55); box-shadow:0 3px 14px rgba(0,0,0,.35); }
		.twm-actions { position:absolute; inset:0; pointer-events:none; }
		.twm-btn { position:absolute; pointer-events:auto; touch-action:none; display:flex; flex-direction:column;
			align-items:center; justify-content:center; gap:1px; padding:0; width:62px; height:62px; border-radius:50%;
			color:#fdf6e8; background:rgba(16,24,33,.42); border:1.5px solid rgba(255,240,214,.34);
			box-shadow:0 3px 12px rgba(0,0,0,.25); transition:transform .08s,background .12s; }
		.twm-btn .twm-ico { font-size:21px; line-height:1.1; font-weight:600; }
		.twm-btn small { font-size:10px; letter-spacing:.06em; opacity:.85; }
		.twm-btn.is-down { transform:scale(.92); background:rgba(240,220,180,.4); }
		.twm-btn.is-on { border-color:#f2cd7d; background:rgba(150,108,40,.5); }
		.twm-pagoda { right:24px; bottom:34px; width:86px; height:86px;
			background:radial-gradient(circle at 38% 30%,rgba(196,148,74,.86),rgba(104,68,32,.8)); border-color:rgba(250,222,171,.75); }
		.twm-pagoda .twm-ico { font-size:30px; }
		.twm-pagoda small { font-size:12px; }
		.twm-up { right:126px; bottom:78px; width:70px; height:70px; }
		.twm-down { right:130px; bottom:164px; width:56px; height:56px; }
		.twm-fly { right:38px; bottom:140px; width:56px; height:56px; }
		.twm-xray { right:38px; bottom:204px; width:56px; height:56px; }
		.twm-auto { right:122px; bottom:20px; width:56px; height:56px; }
		.twm-auto .twm-ico { font-size:14px; letter-spacing:.02em; }
		.twm-hint { position:absolute; left:50%; bottom:18px; transform:translateX(-50%); font-size:12px;
			color:rgba(255,248,234,.85); background:rgba(10,16,24,.4); padding:6px 14px; border-radius:20px;
			transition:opacity .8s; white-space:nowrap; }
		.twm-hint.is-gone { opacity:0; }
		.twm-recovery { position:fixed; inset:0; z-index:20000; display:flex; align-items:center; justify-content:center;
			pointer-events:auto; touch-action:manipulation; background:rgba(34,46,48,.32);
			backdrop-filter:blur(18px); -webkit-backdrop-filter:blur(18px); }
		.twm-recovery-card { display:flex; flex-direction:column; align-items:center; gap:9px; min-width:230px; padding:24px;
			color:#30453f; background:rgba(250,252,248,.88); border:1px solid rgba(255,255,255,.7); border-radius:18px;
			box-shadow:0 16px 48px rgba(20,32,30,.2); font-family:-apple-system,'PingFang SC',sans-serif; }
		.twm-recovery-card b { font-size:18px; font-weight:600; }
		.twm-recovery-card span { color:#6c7873; font-size:13px; }
		.twm-recovery-card button { min-width:150px; min-height:44px; margin-top:7px; color:#fff; background:#4e7b69;
			border:0; border-radius:12px; font-size:15px; }
		/* long-press ring: pick a tower size, arranged around the build button */
		.twm.is-ring .twm-btn:not(.twm-pagoda), .twm.is-ring .twm-stick-zone { opacity:.18; pointer-events:none; }
		.twm.is-ring .twm-pagoda { opacity:.6; }
		.twm.is-ring .twm-hint { opacity:0; }
		.twm-btn { transition:transform .08s, background .12s, opacity .2s; }
		.twm-pagoda.is-down { transform:scale(.94); background:radial-gradient(circle at 38% 30%,rgba(214,166,88,.95),rgba(120,80,38,.9)); }
		/* hold-to-pick: the arc around the button fills up while the finger is down,
		   so the gesture is visible before the size ring opens */
		.twm-pagoda::after { content:''; position:absolute; inset:-7px; border-radius:50%; pointer-events:none;
			background:conic-gradient( rgba(242,205,125,.95) calc(var(--p,0) * 1turn), rgba(255,255,255,.07) 0 );
			-webkit-mask:radial-gradient( farthest-side, transparent calc(100% - 3.5px), #000 calc(100% - 3.5px) );
			mask:radial-gradient( farthest-side, transparent calc(100% - 3.5px), #000 calc(100% - 3.5px) );
			opacity:0; transition:opacity .1s ease; }
		.twm-pagoda.is-charging::after { opacity:1; }
		.twm-pagoda.is-charging { border-color:rgba(242,205,125,.85); }
		.twm-ring { position:fixed; inset:0; z-index:9400; -webkit-user-select:none; user-select:none; }
		.twm-ring[hidden] { display:none !important; }
		.twm-ring-shade { position:absolute; inset:0; pointer-events:auto;
			background:radial-gradient(circle at var(--cx) var(--cy), rgba(8,14,20,.12) 0%, rgba(6,10,14,.5) 78%);
			-webkit-backdrop-filter:blur(1.5px); backdrop-filter:blur(1.5px); }
		.twm-ring svg { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; }
		.twm-ring-opt { position:absolute; display:flex; flex-direction:column; align-items:center; justify-content:center;
			pointer-events:auto; touch-action:none;
			width:54px; height:54px; padding:0; border-radius:50%; color:#fdf6e8;
			background:rgba(18,26,35,.82); border:1.5px solid rgba(255,240,214,.28);
			box-shadow:0 4px 16px rgba(0,0,0,.42); opacity:0;
			transform:translate(-50%,-50%) scale(.45);
			transition:transform .22s cubic-bezier(.2,.9,.3,1.12), opacity .17s ease, border-color .15s, background .15s; }
		.twm-ring.is-open .twm-ring-opt { opacity:1; transform:translate(-50%,-50%) scale(1); }
		.twm-ring-opt b { font-size:12px; font-weight:600; letter-spacing:.02em; line-height:1.1; }
		.twm-ring-opt em { font-size:9px; font-style:normal; opacity:.55; margin-top:1px; }
		.twm-ring-opt.is-on { border-color:#f2cd7d; background:rgba(150,108,40,.85); box-shadow:0 0 0 3px rgba(242,205,125,.16), 0 4px 16px rgba(0,0,0,.42); }
		.twm-ring-opt.is-tap { transform:translate(-50%,-50%) scale(.88); }
		.twm-ring-opt.is-hover { transform:translate(-50%,-50%) scale(1.14); border-color:#ffe0a0;
			background:rgba(160,114,44,.94); box-shadow:0 0 0 4px rgba(242,205,125,.2), 0 6px 20px rgba(0,0,0,.45); }
		.twm-sheet { position:fixed; left:0; right:0; bottom:0; z-index:9500; max-height:54vh; display:flex; flex-direction:column;
			color:#f4ecdd; background:linear-gradient(180deg,rgba(20,26,33,.92),rgba(14,18,24,.96));
			border-top:1px solid rgba(238,209,157,.32); border-radius:16px 16px 0 0; box-shadow:0 -8px 30px rgba(0,0,0,.35); }
		.twm-sheet-head { display:flex; align-items:center; justify-content:space-between; padding:12px 16px 6px; }
		.twm-sheet-title { display:flex; align-items:baseline; gap:10px; }
		.twm-sheet-title b { font-size:18px; letter-spacing:.08em; }
		.twm-sheet-title span { font-size:11px; opacity:.6; }
		.twm-sheet-close { width:34px; height:34px; border-radius:50%; font-size:22px; line-height:1; color:#f4ecdd;
			background:rgba(255,255,255,.08); border:none; }
		.twm-sheet-tabs { display:flex; gap:8px; padding:0 16px 8px; }
		.twm-sheet-tabs button { padding:6px 14px; border-radius:16px; font-size:13px; color:#e9dcc4;
			background:rgba(255,255,255,.06); border:1px solid transparent; }
		.twm-sheet-tabs button.is-on { background:rgba(196,148,74,.28); border-color:rgba(238,209,157,.5); color:#ffe9bd; }
		.twm-sheet-body { overflow-y:auto; padding:0 16px 16px; -webkit-overflow-scrolling:touch; }
		/* 画面档位：手机上唯一能调分辨率的地方（桌面版右栏在触屏层里是隐藏的） */
		.twm-quality { display:flex; align-items:center; gap:9px; flex:0 0 auto; padding:9px 16px calc(12px + env(safe-area-inset-bottom,0px));
			border-top:1px solid rgba(238,209,157,.18); background:rgba(10,14,19,.35); }
		.twm-quality-label { flex:0 0 auto; font-size:11px; color:rgba(244,236,221,.55); letter-spacing:.08em; }
		.twm-quality-opts { display:flex; flex:1 1 auto; gap:6px; }
		.twm-quality-opts button { flex:1 1 0; padding:9px 2px; border-radius:9px; font-size:11.5px; color:#e9dcc4;
			background:rgba(255,255,255,.06); border:1px solid rgba(255,255,255,.1); }
		.twm-quality-opts button.is-on { color:#20170c; font-weight:600;
			background:linear-gradient(180deg,#c99a52,#a4763a); border-color:#e6c68c; }
		.twm-quality-opts button:disabled { opacity:.28; }
		.twm-toast { position:fixed; left:50%; z-index:9600; bottom:calc(env(safe-area-inset-bottom,0px) + 132px);
			transform:translate(-50%,8px); padding:8px 15px; border-radius:999px; font-size:12px; color:#20302c;
			background:rgba(250,251,247,.92); border:1px solid rgba(255,255,255,.6);
			box-shadow:0 8px 22px rgba(24,38,34,.16); opacity:0; pointer-events:none;
			transition:opacity .18s ease, transform .18s ease; }
		.twm-toast.is-on { opacity:1; transform:translate(-50%,0); }
		.twm-progress { position:relative; height:16px; border-radius:8px; background:rgba(255,255,255,.09); overflow:hidden; margin-bottom:10px; }
		.twm-progress i { position:absolute; inset:0 auto 0 0; background:linear-gradient(90deg,#b98a45,#f0d59a); }
		.twm-progress span { position:absolute; inset:0; display:grid; place-items:center; font-size:11px; color:#fff8ea;
			text-shadow:0 1px 2px rgba(0,0,0,.5); }
		.twm-steps { display:flex; gap:6px; list-style:none; margin:0 0 10px; padding:0 0 4px; overflow-x:auto; }
		.twm-steps li { flex:0 0 auto; }
		.twm-steps button { display:flex; flex-direction:column; align-items:center; gap:2px; min-width:56px; padding:7px 6px;
			border-radius:10px; background:rgba(255,255,255,.05); border:1px solid rgba(255,255,255,.08); color:#ddd2bd; }
		.twm-steps button span { font-size:10px; opacity:.6; }
		.twm-steps button b { font-size:12px; font-weight:500; }
		.twm-steps button.is-built { background:rgba(196,148,74,.24); color:#ffe9bd; }
		.twm-steps button.is-current { border-color:#f0d59a; }
		.twm-detail-meta { display:flex; gap:10px; font-size:11px; color:#d8b97e; margin-bottom:2px; }
		.twm-detail h3 { margin:0 0 4px; font-size:16px; font-weight:600; }
		.twm-detail p { margin:0 0 12px; font-size:12.5px; line-height:1.65; color:rgba(244,236,221,.82); }
		.twm-row { display:flex; gap:8px; margin-bottom:8px; }
		.twm-row button { flex:1; padding:12px 4px; border-radius:10px; font-size:13.5px; color:#f4ecdd;
			background:rgba(255,255,255,.08); border:1px solid rgba(255,255,255,.1); }
		.twm-row button.is-primary { background:linear-gradient(180deg,#c99a52,#a4763a); border-color:#e6c68c; color:#20170c; font-weight:600; }
		.twm-row button:disabled { opacity:.35; }
		.twm-merit-stats { font-size:14px; margin:2px 0 8px; }
		.twm-merit-stats b { color:#f0d59a; }
		.twm-merit-note { font-size:12px; line-height:1.6; color:rgba(244,236,221,.7); margin:0 0 12px; }
		.twm-merit-note b { color:#f0d59a; font-weight:600; }
		.twm-mfields-head { font-size:11px; color:rgba(244,236,221,.55); margin:0 0 6px; }
		.twm-mfields-head b { color:#f0d59a; font-weight:600; }
		.twm-mfields { max-height:26vh; overflow-y:auto; -webkit-overflow-scrolling:touch; margin:0 0 12px; }
		.twm-mfield { display:flex; align-items:baseline; gap:8px; width:100%; margin-bottom:5px; padding:10px 12px;
			border-radius:10px; color:#e9dcc4; background:rgba(255,255,255,.05);
			border:1px solid rgba(255,255,255,.08); text-align:left; }
		.twm-mfield b { flex:1 1 auto; overflow:hidden; font-size:14px; font-weight:500; white-space:nowrap; text-overflow:ellipsis; }
		.twm-mfield span { flex:0 0 auto; font-size:11px; color:rgba(244,236,221,.55); }
		.twm-mfield i { flex:0 0 auto; padding:1px 6px; border-radius:5px; font-size:10px; font-style:normal;
			color:#20170c; background:#f0d59a; }
		.twm-mfield.is-on { border-color:rgba(240,213,154,.6); background:rgba(196,148,74,.22); }
		/* 左上角直接切换福地：不再把入口藏进营造抽屉。 */
		.tw-brand-name.twm-brand-original { display:none !important; }
		.twm-field-trigger { display:flex; align-items:center; gap:7px; max-width:154px; min-height:34px; padding:5px 11px;
			pointer-events:auto; touch-action:manipulation; color:#30453f; background:rgba(252,253,249,.7);
			border:1px solid rgba(255,255,255,.62); border-radius:17px; box-shadow:0 3px 14px rgba(24,38,34,.12);
			backdrop-filter:blur(18px) saturate(1.25); -webkit-backdrop-filter:blur(18px) saturate(1.25); }
		.twm-field-trigger b { overflow:hidden; font-size:13px; font-weight:600; letter-spacing:.06em; white-space:nowrap; text-overflow:ellipsis; }
		.twm-field-trigger i { flex:0 0 auto; color:#557d70; font-size:10px; font-style:normal; transition:transform .18s; }
		.twm-field-trigger[aria-expanded="true"] { background:rgba(239,246,241,.96); border-color:rgba(103,143,128,.42); }
		.twm-field-trigger[aria-expanded="true"] i { transform:rotate(180deg); }
		.twm-field-trigger.is-idle { opacity:0; pointer-events:none; }
		.twm-field-menu { position:fixed; z-index:30; inset:0; pointer-events:none; }
		.twm-field-menu[hidden] { display:none !important; }
		.twm-field-shade { position:absolute; inset:0; pointer-events:auto; background:rgba(18,28,25,.06); }
		.twm-field-card { position:absolute; width:min(296px,calc(100vw - 28px)); max-height:min(430px,72vh); display:flex; flex-direction:column;
			overflow:hidden; pointer-events:auto; touch-action:pan-y; color:#33443f;
			background:rgba(250,251,247,.74); border:1px solid rgba(255,255,255,.58); border-radius:16px;
			box-shadow:0 12px 34px rgba(24,38,34,.18); backdrop-filter:blur(26px) saturate(1.35); -webkit-backdrop-filter:blur(26px) saturate(1.35); }
		.twm-field-card-head { display:flex; align-items:baseline; justify-content:space-between; padding:14px 15px 8px; }
		.twm-field-card-head b { color:#2e453e; font-size:16px; font-weight:600; letter-spacing:.05em; }
		.twm-field-card-head span { color:#83908a; font-size:11px; }
		.twm-field-card-note { margin:0; padding:0 15px 9px; color:#8a948f; font-size:11px; }
		.twm-topfields { min-height:48px; overflow-y:auto; overscroll-behavior:contain; -webkit-overflow-scrolling:touch; padding:0 9px 5px; }
		.twm-topfield { display:flex; align-items:center; gap:8px; width:100%; min-height:46px; margin-bottom:5px; padding:8px 11px;
			color:#41524c; background:rgba(255,255,255,.38); border:1px solid rgba(226,231,225,.76); border-radius:10px; text-align:left; }
		.twm-topfield b { flex:1 1 auto; overflow:hidden; font-size:14px; font-weight:500; white-space:nowrap; text-overflow:ellipsis; }
		.twm-topfield span { flex:0 0 auto; color:#8a948f; font-size:11px; }
		.twm-topfield i { flex:0 0 auto; padding:2px 6px; color:#fff; background:#648c7d; border-radius:5px; font-size:10px; font-style:normal; }
		.twm-topfield.is-on { color:#315a4c; background:rgba(231,240,234,.68); border-color:rgba(169,192,180,.82); }
		.twm-field-card-foot { display:grid; grid-template-columns:1fr; gap:8px; padding:9px; border-top:1px solid rgba(231,234,229,.72); }
		.twm-field-card-foot button { min-height:40px; padding:8px 6px; color:#5c6964; background:rgba(255,255,255,.58);
			border:1px solid #dfe5df; border-radius:10px; font-size:13px; }
		.twm-field-card-foot button:first-child { color:#fff; background:#648c7d; border-color:#648c7d; font-weight:500; }
		.twm-field-card-foot button:disabled { opacity:.38; }
		.pagoda-panel, .pagoda-reopen, .merit-panel { display:none !important; }
		.tw-start-keys { display:none !important; }
		/* phones: the desktop minimap sits right on top of the thumb buttons, and the
		   settings rail eats the right edge — both go, the touch layer replaces them.
		   The keyboard prompt ("F 步行") is meaningless without a keyboard. */
		.gm-map, .tw-rail, .tw-prompt { display:none !important; }
		/* while the title card is up the whole layer steps aside: it is painted
		   above the card and its joystick zone covers the lower-left of the
		   screen, which is where the "进入寺院" button would otherwise be
		   unreachable */
		.twm.is-idle, .twm.is-idle * { opacity:0 !important; pointer-events:none !important; }
		html, body { overscroll-behavior:none; -webkit-user-select:none; user-select:none; -webkit-touch-callout:none; }
		#app, #app canvas { touch-action:none; }
	`;

	const style = document.createElement( 'style' );
	style.textContent = CSS;
	document.head.appendChild( style );

	// safe-area insets + no pinch zoom, without editing the shipped index.html
	const viewport = document.querySelector( 'meta[name="viewport"]' );
	if ( viewport ) viewport.setAttribute( 'content', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover' );

	// ------------------------------------------------------------ save mirror
	// The merit field lives in localStorage under this key, and localStorage is
	// scoped to the page origin. Copy every write to the native side so an app
	// update (new build, new WebKit store) can never take the towers away: the
	// native shell keeps the JSON in the app container and seeds it back before
	// the game boots when the page's own storage came up empty.
	const SAVE_KEY = 'tidewater.meritField.v1';
	( function mirrorSaves() {

		const bridge = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.twmSave;
		if ( ! bridge ) return;
		const push = ( value ) => { try { bridge.postMessage( String( value ) ); } catch ( e ) {} };

		try { const raw = localStorage.getItem( SAVE_KEY ); if ( raw ) push( raw ); } catch ( e ) {}

		const setItem = Storage.prototype.setItem;
		Storage.prototype.setItem = function ( key, value ) {

			setItem.apply( this, arguments );
			if ( key === SAVE_KEY ) push( value );

		};

	} )();

	const boot = () => {

		const app = window.__app;
		if ( ! app || ! app.pagodaUI || ! app.meritUI || ! app.input ) {
			setTimeout( boot, 300 );
			return;
		}
		try { init( app ); } catch ( e ) { console.error( 'touch layer failed', e ); }

	};

	function init( app ) {

		const input = app.input;
		input.requestLock = () => {}; // no pointer lock on iOS

		// the minimap is hidden by the CSS above; stopping its per-frame canvas
		// redraw buys back a little GPU time on a phone
		const minimap = app.game && app.game.minimap;
		if ( minimap ) {
			minimap.update = () => {};
			minimap.highlight = () => {};
		}
		const R = 58, DEAD = 0.12, GAIN = 1.65;
		const DIRS = [ [ 'KeyD' ], [ 'KeyW', 'KeyD' ], [ 'KeyW' ], [ 'KeyW', 'KeyA' ], [ 'KeyA' ], [ 'KeyS', 'KeyA' ], [ 'KeyS' ], [ 'KeyS', 'KeyD' ] ];

		const root = document.createElement( 'div' );
		root.className = 'twm';
		root.innerHTML = `
			<div class="twm-stick-zone"><div class="twm-stick-base"><i class="twm-stick-ring"></i><b class="twm-stick-knob"></b></div></div>
			<div class="twm-actions">
				<button class="twm-btn twm-xray" data-btn="xray" aria-label="透视眼" aria-pressed="false"><span class="twm-ico">眼</span><small>透视</small></button>
				<button class="twm-btn twm-fly" data-btn="fly"><span class="twm-ico">飞</span><small>飞行</small></button>
				<button class="twm-btn twm-down" data-btn="down"><span class="twm-ico">↓</span><small>下降</small></button>
				<button class="twm-btn twm-up" data-btn="up"><span class="twm-ico">↥</span><small>跳跃</small></button>
				<button class="twm-btn twm-auto" data-btn="auto" aria-pressed="false"><span class="twm-ico">自动</span><small>关</small></button>
				<button class="twm-btn twm-pagoda" data-btn="pagoda"><span class="twm-ico">塔</span><small>造塔</small></button>
			</div>
			<div class="twm-hint">点「造塔」落塔 · 按住选规格 · 「自动」连续落塔 · 左下摇杆移动</div>`;
		document.body.appendChild( root );
		const $ = ( s ) => root.querySelector( s );
		const base = $( '.twm-stick-base' ), knob = $( '.twm-stick-knob' ), zone = $( '.twm-stick-zone' );
		const buttons = {};
		for ( const el of root.querySelectorAll( '[data-btn]' ) ) buttons[ el.dataset.btn ] = el;

		// ------------------------------------------------------------ joystick
		const stick = { id: null, cx: 0, cy: 0, keys: new Set() };
		const home = () => ( { x: 118, y: window.innerHeight - 122 } );

		function applyStick( dx, dy ) {

			const mag = Math.min( 1, Math.hypot( dx, dy ) / R );
			const next = new Set();
			if ( mag > DEAD ) {
				const angle = Math.atan2( - dy, dx ); // screen up = forward
				const sector = ( ( Math.round( angle / ( Math.PI / 4 ) ) % 8 ) + 8 ) % 8;
				for ( const k of DIRS[ sector ] ) next.add( k );
				if ( mag > 0.9 ) next.add( 'ShiftLeft' );
			}
			for ( const k of stick.keys ) if ( ! next.has( k ) ) input.keys.delete( k );
			for ( const k of next ) input.keys.add( k );
			stick.keys = next;

		}

		function resetStick() {
			for ( const k of stick.keys ) input.keys.delete( k );
			stick.keys.clear();
			base.classList.remove( 'is-live' );
			const h = home();
			base.style.left = h.x + 'px';
			base.style.top = h.y + 'px';
			knob.style.transform = 'translate(-50%,-50%)';
		}

		zone.addEventListener( 'pointerdown', ( e ) => {
			if ( stick.id !== null ) return;
			e.preventDefault();
			stick.id = e.pointerId;
			zone.setPointerCapture( e.pointerId );
			const h = home();
			const near = Math.hypot( e.clientX - h.x, e.clientY - h.y ) < 90;
			stick.cx = near ? h.x : e.clientX;
			stick.cy = near ? h.y : e.clientY;
			base.classList.add( 'is-live' );
			move( e );
		} );
		function move( e ) {
			let dx = e.clientX - stick.cx, dy = e.clientY - stick.cy;
			const len = Math.hypot( dx, dy );
			if ( len > R ) { dx *= R / len; dy *= R / len; }
			base.style.left = stick.cx + 'px';
			base.style.top = stick.cy + 'px';
			knob.style.transform = `translate(-50%,-50%) translate(${ dx }px,${ dy }px)`;
			applyStick( dx, dy );
		}
		zone.addEventListener( 'pointermove', ( e ) => { if ( e.pointerId === stick.id ) { e.preventDefault(); move( e ); } } );
		const stickEnd = ( e ) => { if ( e.pointerId === stick.id ) { stick.id = null; resetStick(); } };
		zone.addEventListener( 'pointerup', stickEnd );
		zone.addEventListener( 'pointercancel', stickEnd );
		zone.addEventListener( 'lostpointercapture', stickEnd );
		resetStick();

		// ------------------------------------------------------------ look
		const dom = app.engine.domElement;
		const look = { id: null, x: 0, y: 0 };
		dom.addEventListener( 'pointerdown', ( e ) => {
			if ( look.id !== null ) return;
			e.preventDefault();
			look.id = e.pointerId; look.x = e.clientX; look.y = e.clientY;
			dom.setPointerCapture( e.pointerId );
		} );
		dom.addEventListener( 'pointermove', ( e ) => {
			if ( e.pointerId !== look.id ) return;
			e.preventDefault();
			input.look.x += ( e.clientX - look.x ) * GAIN;
			input.look.y += ( e.clientY - look.y ) * GAIN;
			look.x = e.clientX; look.y = e.clientY;
		} );
		const lookEnd = ( e ) => { if ( e.pointerId === look.id ) look.id = null; };
		dom.addEventListener( 'pointerup', lookEnd );
		dom.addEventListener( 'pointercancel', lookEnd );
		dom.addEventListener( 'lostpointercapture', lookEnd );

		// ------------------------------------------------------------ buttons
		function hold( el, codes ) {
			el.addEventListener( 'pointerdown', ( e ) => {
				e.preventDefault();
				el.setPointerCapture( e.pointerId );
				el.classList.add( 'is-down' );
				for ( const c of codes() ) {
					if ( ! input.keys.has( c ) ) input.pressed.add( c );
					input.keys.add( c );
				}
			} );
			const up = () => {
				el.classList.remove( 'is-down' );
				for ( const c of [ 'Space', 'KeyE', 'KeyQ', 'KeyC' ] ) input.keys.delete( c );
			};
			el.addEventListener( 'pointerup', up );
			el.addEventListener( 'pointercancel', up );
			el.addEventListener( 'lostpointercapture', up );
		}
		function tap( el, fn ) {
			el.addEventListener( 'pointerdown', ( e ) => { e.preventDefault(); el.classList.add( 'is-down' ); fn(); } );
			const up = () => el.classList.remove( 'is-down' );
			el.addEventListener( 'pointerup', up );
			el.addEventListener( 'pointercancel', up );
		}
		hold( buttons.up, () => app.freeCam ? [ 'KeyE' ] : [ 'Space' ] );
		hold( buttons.down, () => app.freeCam ? [ 'KeyQ' ] : [ 'KeyC' ] );
		tap( buttons.fly, () => { app.setFreeCam( ! app.freeCam ); refreshButtons(); } );
		// 自动造塔：点一下开始连续落塔，再点一下停下。按钮始终可点。
		tap( buttons.auto, () => { if ( app.meritUI ) app.meritUI.toggleAuto(); refreshButtons(); } );
		tap( buttons.xray, () => {
			if ( ! app.enshrinement ) return;
			app.enshrinement.setXray( ! app.enshrinement.xray );
			refreshButtons();
		} );

		// ------------------------------------------------------------ build ring
		// The build button: tap raises one tower straight away, holding it opens a
		// ring of the seven tower sizes the merit field offers. Sizes are read off
		// the (hidden) desktop panel, so the two never drift apart.
		const sizeSelect = document.querySelector( '.merit-panel [data-role="size"]' );
		const SHORT = { '玲珑': '玲珑', '标准': '标准', '庄严': '庄严', '主塔同高': '同高',
			'主塔2倍': '2×', '主塔5倍': '5×', '主塔10倍': '10×' };
		const SIZES = sizeSelect ? [ ...sizeSelect.options ].map( ( o ) => {
			const [ label, height ] = o.textContent.split( '·' ).map( ( s ) => s.trim() );
			const flat = ( label || '' ).replace( /\s+/g, '' );
			return {
				scale: Number( o.value ),
				label,
				short: SHORT[ flat ] || flat.slice( 0, 2 ),
				height: ( height || '' ).replace( /^约\s*/, '' ).replace( /\s*米$/, 'm' ),
			};
		} ) : [];

		const ring = document.createElement( 'div' );
		ring.className = 'twm-ring';
		ring.hidden = true;
		ring.innerHTML = '<div class="twm-ring-shade"></div><svg></svg>';
		root.appendChild( ring );

		const ringOpts = SIZES.map( ( s ) => {
			const b = document.createElement( 'button' );
			b.className = 'twm-ring-opt';
			b.dataset.scale = String( s.scale );
			b.innerHTML = `<b>${ s.short }</b><em>${ s.height }</em>`;
			ring.appendChild( b );
			return b;
		} );

		const selectedScale = () => app.meritField ? app.meritField.selectedSize : 1;
		let ringOpen = false;

		function openRing() {
			if ( ! ringOpts.length ) return;
			const r = buttons.pagoda.getBoundingClientRect();
			const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
			const R = Math.max( 170, Math.min( 250, window.innerHeight * 0.58 ) );
			const a0 = 180, a1 = 270;
			ring.style.setProperty( '--cx', cx + 'px' );
			ring.style.setProperty( '--cy', cy + 'px' );
			const arc = R - 44;
			ring.querySelector( 'svg' ).innerHTML =
				`<path d="M ${ cx - arc } ${ cy } A ${ arc } ${ arc } 0 0 0 ${ cx } ${ cy - arc }" fill="none" stroke="rgba(242,205,125,.26)" stroke-width="1.4" stroke-dasharray="3 9" stroke-linecap="round"/>`;
			ringOpts.forEach( ( b, i ) => {
				const t = ( a0 + ( a1 - a0 ) * i / Math.max( 1, ringOpts.length - 1 ) ) * Math.PI / 180;
				b.style.left = ( cx + Math.cos( t ) * R ) + 'px';
				b.style.top = ( cy + Math.sin( t ) * R ) + 'px';
				b.style.transitionDelay = ( i * 24 ) + 'ms';
				b.classList.toggle( 'is-on', Number( b.dataset.scale ) === selectedScale() );
			} );
			ring.hidden = false;
			ringOpen = true;
			root.classList.add( 'is-ring' );
			requestAnimationFrame( () => ring.classList.add( 'is-open' ) );
			refreshButtons();
		}

		function closeRing() {
			if ( ! ringOpen ) return;
			ringOpen = false;
			ring.classList.remove( 'is-open' );
			root.classList.remove( 'is-ring' );
			ringOpts.forEach( ( b ) => { b.style.transitionDelay = '0ms'; b.classList.remove( 'is-tap', 'is-hover' ); } );
			setTimeout( () => { if ( ! ringOpen ) ring.hidden = true; }, 190 );
			refreshButtons();
		}

		function buildTower() {
			if ( ! app.meritUI || ! app.meritField || app.meritField.isBuilding ) return;
			app.meritUI.action( 'build' );
		}

		ring.addEventListener( 'pointerdown', ( e ) => {
			const b = e.target.closest( '.twm-ring-opt' );
			if ( ! b ) { closeRing(); return; }
			e.preventDefault();
			b.classList.add( 'is-tap' );
		} );
		ring.addEventListener( 'pointerup', ( e ) => {
			const b = e.target.closest( '.twm-ring-opt' );
			if ( ! b ) return;
			e.preventDefault();
			b.classList.remove( 'is-tap' );
			choose( b );
			closeRing();
		} );

		// apply one ring option: remember the size and nothing else. Picking a size
		// used to raise a tower as a side effect, so simply browsing the sizes left
		// a tower behind every time — the next tap on 塔 builds with the new size.
		function choose( b ) {

			const scale = Number( b.dataset.scale );
			if ( app.meritField ) app.meritField.setSize( scale );
			if ( app.meritUI && app.meritUI.sizeSelect ) app.meritUI.sizeSelect.value = String( scale );
			ringOpts.forEach( ( o ) => o.classList.toggle( 'is-on', o === b ) );

		}

		// tap = build one tower now, hold = open the size ring (a firm press opens
		// it at once on the few screens that still report touch force), and while
		// the ring is open sliding the finger picks the option under it
		const HOLD_MS = 340;
		const press = { id: null, raf: 0, from: 0, opened: false, hover: null };

		function setProgress( p ) {

			buttons.pagoda.style.setProperty( '--p', String( p ) );

		}

		function charge() {

			const t = ( performance.now() - press.from ) / HOLD_MS;
			if ( t >= 1 ) {
				press.raf = 0;
				setProgress( 1 );
				buttons.pagoda.classList.remove( 'is-down' );
				press.opened = true;
				openRing();
				return;
			}
			setProgress( t );
			press.raf = requestAnimationFrame( charge );

		}

		function endCharge() {

			if ( press.raf ) cancelAnimationFrame( press.raf );
			press.raf = 0;
			buttons.pagoda.classList.remove( 'is-down', 'is-charging' );
			setProgress( 0 );

		}

		function setHover( b ) {

			if ( press.hover === b ) return;
			if ( press.hover ) press.hover.classList.remove( 'is-hover' );
			press.hover = b || null;
			if ( press.hover ) press.hover.classList.add( 'is-hover' );

		}

		// element under the finger; pointer capture keeps the events on the button,
		// hit testing is unaffected
		function optionAt( x, y ) {

			const el = document.elementFromPoint( x, y );
			const b = el && el.closest ? el.closest( '.twm-ring-opt' ) : null;
			return b && ringOpts.includes( b ) ? b : null;

		}

		// a real force press (3D Touch era screens, or a stylus) skips the wait
		function forcePressed( e ) {

			const f = e.pressure;
			return press.opened ? false : ( f > 0.62 && f < 0.99 );

		}

		buttons.pagoda.addEventListener( 'pointerdown', ( e ) => {

			e.preventDefault();
			if ( press.id !== null ) return;
			press.id = e.pointerId;
			try { buttons.pagoda.setPointerCapture( e.pointerId ); } catch ( err ) { /* ignore */ }
			if ( ringOpen ) { closeRing(); return; }
			press.opened = false;
			press.from = performance.now();
			buttons.pagoda.classList.add( 'is-down', 'is-charging' );
			setProgress( 0 );
			press.raf = requestAnimationFrame( charge );
			if ( forcePressed( e ) ) {
				press.opened = true;
				endCharge();
				openRing();
			}

		} );

		buttons.pagoda.addEventListener( 'pointermove', ( e ) => {

			if ( e.pointerId !== press.id ) return;
			if ( ! press.opened && forcePressed( e ) ) {
				press.opened = true;
				endCharge();
				openRing();
				return;
			}
			if ( press.opened && ringOpen ) setHover( optionAt( e.clientX, e.clientY ) );

		} );

		buttons.pagoda.addEventListener( 'pointerup', ( e ) => {

			if ( e.pointerId !== press.id ) return;
			press.id = null;
			const wasOpen = press.opened;
			endCharge();
			if ( ! wasOpen ) { buildTower(); return; }
			const picked = optionAt( e.clientX, e.clientY );
			setHover( null );
			if ( picked ) choose( picked );
			closeRing();

		} );

		const abortPress = ( e ) => {

			if ( e.pointerId !== press.id ) return;
			press.id = null;
			endCharge();
			setHover( null );
			press.opened = false;

		};
		buttons.pagoda.addEventListener( 'pointercancel', abortPress );
		buttons.pagoda.addEventListener( 'lostpointercapture', abortPress );

		function refreshButtons() {
			const fly = !! app.freeCam;
			const swim = ! fly && app.player && app.player.mode === 'swim';
			buttons.up.querySelector( '.twm-ico' ).textContent = fly || swim ? '↑' : '↥';
			buttons.up.querySelector( 'small' ).textContent = fly ? '升高' : swim ? '上浮' : '跳跃';
			buttons.fly.querySelector( '.twm-ico' ).textContent = fly ? '走' : '飞';
			buttons.fly.querySelector( 'small' ).textContent = fly ? '步行' : '飞行';
			buttons.fly.classList.toggle( 'is-on', fly );
			const xray = !! app.enshrinement?.xray;
			buttons.xray.classList.toggle( 'is-on', xray );
			buttons.xray.setAttribute( 'aria-pressed', String( xray ) );
			const auto = !! app.meritUI?.auto;
			buttons.auto.classList.toggle( 'is-on', auto );
			buttons.auto.setAttribute( 'aria-pressed', String( auto ) );
			buttons.auto.querySelector( 'small' ).textContent = auto ? '开' : '关';
			buttons.down.hidden = ! fly && ! swim;
			buttons.down.querySelector( 'small' ).textContent = fly ? '下降' : '下潜';

			const cur = SIZES.find( ( s ) => s.scale === selectedScale() );
			buttons.pagoda.querySelector( 'small' ).textContent = ringOpen ? '选尺寸' : ( cur ? cur.short : '造塔' );
		}
		refreshButtons();
		setInterval( refreshButtons, 200 );
		setTimeout( () => $( '.twm-hint' ).classList.add( 'is-gone' ), 9000 );

		// ------------------------------------------------------------ sheet
		const sheet = document.createElement( 'section' );
		sheet.className = 'twm-sheet';
		sheet.hidden = true;
		sheet.innerHTML = `
			<header class="twm-sheet-head">
				<div class="twm-sheet-title"><b>白塔营造</b><span>日布寺 · 布顿大菩提塔体系</span></div>
				<button class="twm-sheet-close" data-close>×</button>
			</header>
			<nav class="twm-sheet-tabs"><button data-tab="main" class="is-on">主塔十二式</button><button data-tab="merit">塔林福地</button></nav>
			<div class="twm-sheet-body" data-pane="main">
				<div class="twm-progress"><i data-role="bar"></i><span data-role="progress"></span></div>
				<ol class="twm-steps"></ol>
				<div class="twm-detail">
					<div class="twm-detail-meta"><span data-role="number"></span><span data-role="craft"></span></div>
					<h3 data-role="name"></h3><p data-role="description"></p>
				</div>
				<div class="twm-row"><button data-act="prev">上一步</button><button data-act="next" class="is-primary">下一部件</button><button data-act="auto">自动营造</button></div>
				<div class="twm-row"><button data-act="overview">白塔全景</button><button data-act="focus">聚焦部件</button><button data-act="reset">重新营造</button></div>
			</div>
			<div class="twm-sheet-body" data-pane="merit" hidden>
				<p class="twm-merit-stats">已建 <b data-role="mcount">0</b> 座 · 塔位 <b data-role="mcap">25</b> · 累计 <b data-role="mtotal">0</b> 座</p>
				<p class="twm-merit-note" data-role="mnote">福报 <b data-role="mmerit">0</b> · 每座白塔 108 点，切换福地不影响福报。</p>
				<div class="twm-mfields-head">我的福地 · <b data-role="mfieldtotal">1</b> / 1000 处 · 切换后旧福地原样保留</div>
				<div class="twm-mfields" data-role="mfields"></div>
				<div class="twm-row"><button data-mact="visit" class="is-primary">进入福地</button><button data-mact="build">落下一塔</button><button data-mact="auto">自动造塔</button></div>
				<div class="twm-row"><button data-mact="newfield">另辟新福地</button><button data-mact="overview">塔林全景</button></div>
				<div class="twm-row"><button data-mact="expand">扩建塔位</button><button data-mact="main">返回主塔</button></div>
			</div>
			<footer class="twm-quality" data-role="quality">
				<span class="twm-quality-label">画面</span>
				<div class="twm-quality-opts">
					<button data-q="1">省电</button>
					<button data-q="1.25">标准</button>
					<button data-q="1.5">清晰</button>
					<button data-q="1.75">高清</button>
					<button data-q="2">极清</button>
				</div>
			</footer>`;
		document.body.appendChild( sheet );
		const q = ( s ) => sheet.querySelector( s );
		const panel = document.querySelector( '.pagoda-panel' );

		// step buttons are built from the desktop panel, so no text is duplicated here
		const stepsEl = q( '.twm-steps' );
		stepsEl.innerHTML = [ ...panel.querySelectorAll( '[data-step]' ) ].map( ( b ) =>
			`<li><button data-step="${ b.dataset.step }"><span>${ String( b.dataset.step ).padStart( 2, '0' ) }</span><b>${ b.querySelector( 'b' ).textContent }</b></button></li>` ).join( '' );

		sheet.addEventListener( 'click', ( e ) => {
			if ( e.target.closest( '[data-close]' ) ) return toggleSheet( false );
			const tab = e.target.closest( '[data-tab]' );
			if ( tab ) {
				for ( const b of sheet.querySelectorAll( '[data-tab]' ) ) b.classList.toggle( 'is-on', b === tab );
				for ( const p of sheet.querySelectorAll( '[data-pane]' ) ) p.hidden = p.dataset.pane !== tab.dataset.tab;
				return;
			}
			const step = e.target.closest( '[data-step]' );
			if ( step ) return app.pagodaUI.setCount( Number( step.dataset.step ), true, true );
			const act = e.target.closest( '[data-act]' );
			if ( act ) return app.pagodaUI.action( act.dataset.act );
			const mfield = e.target.closest( '[data-mfield]' );
			if ( mfield ) return switchField( Number( mfield.dataset.mfield ) );
			const mact = e.target.closest( '[data-mact]' );
			if ( mact ) app.meritUI.action( mact.dataset.mact );
			const quality = e.target.closest( '[data-q]' );
			if ( quality && ! quality.disabled ) setQuality( Number( quality.dataset.q ), true );
		} );

		function toggleSheet( force ) {
			sheet.hidden = force === undefined ? ! sheet.hidden : ! force;
			buttons.pagoda.classList.toggle( 'is-on', ! sheet.hidden );
			buttons.pagoda.querySelector( 'small' ).textContent = sheet.hidden ? '造塔' : '收起';
			if ( ! sheet.hidden ) sync();
		}

		// ------------------------------------------------------------ 左上角福地切换
		// 原「白塔营造」只是静态标题，手机端把它换成当前福地按钮。
		// 下拉框只负责福地切换与新建，不混入其他入口。
		const brand = document.querySelector( '.tw-brand' );
		const brandName = brand && brand.querySelector( '.tw-brand-name' );
		const fieldTrigger = document.createElement( 'button' );
		fieldTrigger.className = 'twm-field-trigger tw-interactive';
		fieldTrigger.setAttribute( 'aria-haspopup', 'listbox' );
		fieldTrigger.setAttribute( 'aria-expanded', 'false' );
		fieldTrigger.setAttribute( 'aria-label', '切换福地' );
		fieldTrigger.innerHTML = '<b>第 1 福地</b><i>⌄</i>';
		if ( brand && brandName ) {
			brandName.classList.add( 'twm-brand-original' );
			brand.insertBefore( fieldTrigger, brandName );
		} else root.appendChild( fieldTrigger );

		const fieldMenu = document.createElement( 'div' );
		fieldMenu.className = 'twm-field-menu tw-interactive';
		fieldMenu.hidden = true;
		fieldMenu.innerHTML = `
			<div class="twm-field-shade" data-fieldclose></div>
			<section class="twm-field-card" aria-label="切换福地">
				<div class="twm-field-card-head"><b>切换福地</b><span data-role="topfieldtotal">1 / 1000 处</span></div>
				<p class="twm-field-card-note">旧福地原样保留，点名称即可切回</p>
				<div class="twm-topfields" data-role="topfields" role="listbox"></div>
				<div class="twm-field-card-foot">
					<button data-fieldnew>＋ 另辟新福地</button>
				</div>
			</section>`;
		root.appendChild( fieldMenu );
		const fieldCard = fieldMenu.querySelector( '.twm-field-card' );

		function positionFieldMenu() {
			const rect = fieldTrigger.getBoundingClientRect();
			const width = Math.min( 304, window.innerWidth - 28 );
			const top = Math.max( 12, Math.min( rect.bottom + 8, window.innerHeight - 90 ) );
			fieldCard.style.left = `${ Math.max( 14, Math.min( rect.left, window.innerWidth - width - 14 ) ) }px`;
			fieldCard.style.top = `${ top }px`;
			// 横屏高度很小，底部两个按钮必须始终完整留在安全区内。
			fieldCard.style.maxHeight = `${ Math.max( 76, window.innerHeight - top - 14 ) }px`;
		}

		function toggleFieldMenu( force ) {
			fieldMenu.hidden = force === undefined ? ! fieldMenu.hidden : ! force;
			fieldTrigger.setAttribute( 'aria-expanded', String( ! fieldMenu.hidden ) );
			if ( ! fieldMenu.hidden ) {
				toggleSheet( false );
				renderFields();
				positionFieldMenu();
			}
		}

		fieldTrigger.addEventListener( 'click', () => toggleFieldMenu() );
		fieldMenu.addEventListener( 'click', ( event ) => {
			if ( event.target.closest( '[data-fieldclose]' ) ) return toggleFieldMenu( false );
			const row = event.target.closest( '[data-topfield]' );
			if ( row ) {
				switchField( Number( row.dataset.topfield ) );
				toggleFieldMenu( false );
				return;
			}
			if ( event.target.closest( '[data-fieldnew]' ) ) {
				app.meritUI.action( 'newfield' );
				renderFields();
				positionFieldMenu();
			}
		} );
		window.addEventListener( 'resize', () => { if ( ! fieldMenu.hidden ) positionFieldMenu(); } );

		// ------------------------------------------------------------ 福地列表
		// 一个账号可以有上千处福地，全都留着；这里只镜像当前这一页，
		// 点哪一处就切到哪一处，旧的白塔一座都不会丢。
		let fieldSignature = '';
		const escapeHtml = ( text ) => String( text ).replace( /[&<>"]/g, ( c ) => (
			c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;'
		) );
		const fieldTowers = ( item ) => ( item.id === app.meritField.activeFieldId ? app.meritField.count : item.cursor + item.manual.size );

		function syncFieldSummary() {
			const field = app.meritField;
			if ( ! field ) return;
			fieldTrigger.querySelector( 'b' ).textContent = field.activeField?.name || '第 1 福地';
			fieldTrigger.setAttribute( 'aria-label', `当前${ field.activeField?.name || '福地' }，点击切换` );
			const active = fieldMenu.querySelector( '.twm-topfield.is-on span' );
			if ( active ) active.textContent = `${ field.count.toLocaleString( 'zh-CN' ) } 座`;
		}

		function renderFields() {

			const field = app.meritField;
			if ( ! field ) return;
			q( '[data-role="mfields"]' ).innerHTML = field.fields.map( ( item ) => {
				const active = item.id === field.activeFieldId;
				return `<button class="twm-mfield${ active ? ' is-on' : '' }" data-mfield="${ item.id }">`
					+ `<b>${ escapeHtml( item.name ) }</b><span>${ fieldTowers( item ).toLocaleString( 'zh-CN' ) } 座</span>`
					+ ( active ? '<i>当前</i>' : '' ) + '</button>';
			} ).join( '' );
			q( '[data-role="mfieldtotal"]' ).textContent = field.fieldCount.toLocaleString( 'zh-CN' );
			fieldMenu.querySelector( '[data-role="topfields"]' ).innerHTML = field.fields.map( ( item ) => {
				const active = item.id === field.activeFieldId;
				return `<button class="twm-topfield${ active ? ' is-on' : '' }" data-topfield="${ item.id }" role="option" aria-selected="${ active }">`
					+ `<b>${ escapeHtml( item.name ) }</b><span>${ fieldTowers( item ).toLocaleString( 'zh-CN' ) } 座</span>`
					+ ( active ? '<i>当前</i>' : '' ) + '</button>';
			} ).join( '' );
			fieldMenu.querySelector( '[data-role="topfieldtotal"]' ).textContent = `${ field.fieldCount.toLocaleString( 'zh-CN' ) } / 1000 处`;
			const create = fieldMenu.querySelector( '[data-fieldnew]' );
			create.disabled = ! field.canCreateField;
			create.textContent = field.canCreateField ? '＋ 另辟新福地' : '福地已满 1000 处';
			fieldSignature = `${ field.fieldCount }/${ field.activeFieldId }`;
			syncFieldSummary();
			const current = fieldMenu.querySelector( '.twm-topfield.is-on' );
			if ( current && current.scrollIntoView ) current.scrollIntoView( { block: 'nearest' } );

		}

		function switchField( id ) {

			const field = app.meritField;
			if ( ! field || ! field.switchField( id ) ) return;
			if ( app.meritUI ) app.meritUI.refresh();
			renderFields();
			sync();

		}

		// mirror the desktop panels (they keep running, just hidden by the CSS above)
		function sync() {
			syncFieldSummary();
			if ( sheet.hidden ) return;
			const read = ( role ) => {
				const el = panel.querySelector( `[data-role="${ role }"]` );
				return el ? el.textContent : '';
			};
			q( '[data-role="progress"]' ).textContent = read( 'progress' );
			q( '[data-role="bar"]' ).style.width = panel.querySelector( '[data-role="bar"]' ).style.width;
			q( '[data-role="number"]' ).textContent = read( 'number' );
			q( '[data-role="craft"]' ).textContent = read( 'craft' );
			q( '[data-role="name"]' ).textContent = read( 'name' );
			q( '[data-role="description"]' ).textContent = read( 'description' );
			const desktop = panel.querySelectorAll( '[data-step]' );
			for ( const b of stepsEl.querySelectorAll( '[data-step]' ) ) {
				const src = desktop[ Number( b.dataset.step ) - 1 ];
				b.classList.toggle( 'is-built', src.classList.contains( 'is-built' ) );
				b.classList.toggle( 'is-current', src.classList.contains( 'is-current' ) );
			}
			q( '[data-act="prev"]' ).disabled = panel.querySelector( '[data-action="prev"]' ).disabled;
			q( '[data-act="next"]' ).disabled = panel.querySelector( '[data-action="next"]' ).disabled;
			q( '[data-act="auto"]' ).textContent = app.pagodaUI.auto ? '暂停营造' : '自动营造';

			const merit = app.meritUI.root;
			const m = ( role ) => {
				const el = merit.querySelector( `[data-role="${ role }"]` );
				return el ? el.textContent : '';
			};
			q( '[data-role="mcount"]' ).textContent = m( 'count' );
			q( '[data-role="mcap"]' ).textContent = m( 'capacity' );
			q( '[data-role="mtotal"]' ).textContent = m( 'total' );
			q( '[data-role="mmerit"]' ).textContent = m( 'merit' );
			q( '[data-mact="auto"]' ).textContent = merit.querySelector( '[data-action="auto"]' ).textContent;
			q( '[data-mact="expand"]' ).textContent = merit.querySelector( '[data-action="expand"]' ).textContent;
			q( '[data-mact="expand"]' ).disabled = merit.querySelector( '[data-action="expand"]' ).disabled;
			if ( app.meritField ) {
				const signature = `${ app.meritField.fieldCount }/${ app.meritField.activeFieldId }`;
				if ( signature !== fieldSignature ) renderFields();
				else {
					const active = q( '.twm-mfield.is-on span' );
					if ( active ) active.textContent = `${ app.meritField.count.toLocaleString( 'zh-CN' ) } 座`;
				}
			}
		}
		setInterval( sync, 200 );
		sync();

		// ------------------------------------------------------------ picture quality
		// 自适应分辨率。画面档位是一条固定阶梯，选择会落盘；启动时先采用记住的档位，
		// 只有当这一档真的把页面拖垮（GPU device lost / 原生进程被杀）才自动降一档，
		// 不会再自己往上试探 —— 宁可少一档清晰度，也不要反复读条、黑屏。
		//
		// 参考值（440×956 CSS，3x 屏，后处理链大约每像素 100 B 渲染目标）：
		//   1.0x ≈ 42 MB   1.5x ≈ 95 MB   1.75x ≈ 129 MB   2.0x ≈ 168 MB
		//   3x 原生 ≈ 380 MB —— iOS 会直接 jetsam，表现为读完条就黑屏、退回桌面。
		// 手机端阴影贴图同时在 App.js 里降到 1024（48 MB → 12 MB），
		// 省下的显存正好抵掉 1.5 → 1.75 增加的部分，所以默认档既更清楚也仍然安全。
		const SCALE_KEY = 'twm.scale';
		const LADDER = [ 1, 1.25, 1.5, 1.75, 2 ];
		const CAP = Math.min( 2, Math.max( 1.5, devicePixelRatio || 2 ) );
		const DPR = devicePixelRatio || 1;

		function clampScale( value ) {

			let best = LADDER[ 0 ];
			for ( const v of LADDER ) if ( v <= value + 1e-6 && v <= CAP + 1e-6 ) best = v;
			return best;

		}

		// 全新安装时的默认档：17/16 Pro Max 这类大屏 3x 机型给 1.75x
		// （770×1673，仍是面板的 2 倍上采样余量），其余机型保守用 1.5x。
		function defaultScale() {

			const longSide = Math.max( screen.width || 0, screen.height || 0 );
			if ( DPR >= 2.9 && longSide >= 900 ) return clampScale( 1.75 );
			if ( DPR >= 2.9 ) return clampScale( 1.5 );
			return clampScale( 1.5 );

		}

		let current = defaultScale();
		try {
			const saved = Number( localStorage.getItem( SCALE_KEY ) );
			if ( saved >= 1 ) current = clampScale( saved );
		} catch ( e ) {}
		// 原生壳重启页面时会带 ?scale=：那是它自己降过的档，直接采纳
		const asked = Number( new URLSearchParams( location.search ).get( 'scale' ) );
		if ( asked >= 1 && asked <= CAP ) current = clampScale( asked );

		const qualityEl = sheet.querySelector( '[data-role="quality"]' );
		function syncQualityUI() {

			if ( ! qualityEl ) return;
			for ( const b of qualityEl.querySelectorAll( '[data-q]' ) ) {
				const v = Number( b.dataset.q );
				b.disabled = v > CAP + 1e-6;
				b.classList.toggle( 'is-on', Math.abs( v - current ) < 1e-6 );
			}

		}

		const toastEl = document.createElement( 'div' );
		toastEl.className = 'twm-toast';
		root.appendChild( toastEl );
		let toastTimer = 0;
		function toast( text ) {

			toastEl.textContent = text;
			toastEl.classList.add( 'is-on' );
			clearTimeout( toastTimer );
			toastTimer = setTimeout( () => toastEl.classList.remove( 'is-on' ), 1800 );

		}

		// persist=false 只用于本会话的自动降档（发热掉帧），不改写下次启动的档位
		function applyScale( s, persist = true ) {

			const engine = app.engine;
			engine.renderScale = s;
			engine.resize();
			if ( app.settings ) app.settings.renderScale = s;
			current = s;
			if ( persist ) { try { localStorage.setItem( SCALE_KEY, String( s ) ); } catch ( e ) {} }
			// 让原生壳知道现在跑哪一档：页面被杀重载时它从这一档往下退，
			// 不会和 JS 各降一次（之前会从 1.75 直接掉到 1.25）
			try { window.webkit?.messageHandlers?.twmQuality?.postMessage( String( s ) ); } catch ( e ) {}
			syncQualityUI();

		}

		function setQuality( value, announce = false ) {

			const next = clampScale( Number( value ) );
			if ( Math.abs( next - current ) > 1e-6 ) applyScale( next );
			else syncQualityUI();
			if ( announce ) toast( `画面 ${ next.toFixed( next === 1 ? 1 : 2 ) }x · ${ Math.round( innerWidth * next ) }×${ Math.round( innerHeight * next ) }` );
			return next;

		}

		// 只降不升，且一次一档；档位到底就不再动
		function downshift( persist ) {

			const i = LADDER.indexOf( current );
			if ( i <= 0 ) return false;
			applyScale( LADDER[ i - 1 ], persist );
			return true;

		}

		applyScale( current );

		// ------------------------------------------------------------ frame watchdog
		// 持续掉帧（烫、塔太多、景致太密）先自己降一档，比等系统杀进程再读条温和得多。
		// 连续两个 3 秒窗口低于 24fps 才动手：一次落塔动画、一次切换的瞬时卡顿不算。
		// 这种降档只影响本次会话，不写进存档档位。
		if ( typeof requestAnimationFrame === 'function' ) {

			let windowStart = 0, windowFrames = 0, lowWindows = 0;
			const warmUntil = performance.now() + 12000;
			const frameProbe = ( t ) => {

				requestAnimationFrame( frameProbe );
				if ( document.hidden || t < warmUntil ) { windowStart = t; windowFrames = 0; return; }
				if ( ! windowStart ) { windowStart = t; return; }
				windowFrames ++;
				const span = t - windowStart;
				if ( span < 3000 ) return;
				const fps = windowFrames * 1000 / span;
				windowStart = t;
				windowFrames = 0;
				if ( fps < 24 ) lowWindows ++; else lowWindows = 0;
				if ( lowWindows >= 2 && current > LADDER[ 0 ] ) {

					lowWindows = 0;
					if ( downshift( false ) ) console.warn( '白塔营造：帧率偏低，临时把画面降到 ' + current + 'x' );

				}

			};
			requestAnimationFrame( frameProbe );

		}

		// ------------------------------------------------------------ frozen-frame watchdog
		// 帧率探针只能发现“还能出帧但很慢”；这里专门覆盖按钮仍响应、画布却彻底
		// 不再出帧的 WebKit/GPU 假死。App 每次 GPU.submit() 后只写一个时间戳，
		// 本看门狗每两秒读一次，不查询 GPU、不额外渲染，也不定期写存档。
		const FRAME_STALL_AFTER = 8000;
		let frameWatchdogReadyAt = performance.now() + 12000;
		let frameRecovering = false;
		setInterval( () => {

			if ( frameRecovering || document.hidden ) return;
			const now = performance.now();
			if ( now < frameWatchdogReadyAt ) return;
			const loader = document.querySelector( '#loader' );
			if ( loader ) {
				const style = getComputedStyle( loader );
				if ( style.display !== 'none' && style.visibility !== 'hidden' && Number( style.opacity ) > 0.05 ) return;
			}
			const last = Number( app.lastRenderedAt ) || 0;
			if ( ! last || now - last < FRAME_STALL_AFTER ) return;
			frameRecovering = true;
			console.warn( '白塔营造：检测到画面停止出帧，保持画质主动恢复' );
			recover( 'render heartbeat stalled', true );

		}, 2000 );
		document.addEventListener( 'visibilitychange', () => {
			if ( ! document.hidden ) frameWatchdogReadyAt = performance.now() + 10000;
		} );

		// ------------------------------------------------------------ idle refresh
		// 切后台 / 锁屏由原生壳统一处理，避免与 visibilitychange 重复重载。
		// 这里补上前台一直亮屏但超过十分钟没有操作的情况：玩家再次触碰时，
		// 先保存并重新读条，释放长期闲置后可能失效的 GPU 资源。主动恢复不降画质。
		const IDLE_RELOAD_AFTER = 10 * 60 * 1000;
		let lastActivityAt = Date.now();
		let idleReloading = false;
		const noteActivity = () => { if ( ! idleReloading ) lastActivityAt = Date.now(); };
		const onActivity = () => {
			if ( idleReloading || document.hidden ) return;
			const now = Date.now();
			if ( now - lastActivityAt < IDLE_RELOAD_AFTER ) { lastActivityAt = now; return; }
			idleReloading = true;
			try {
				app.meritField?._save();
				sessionStorage.removeItem( 'twm.reloads' );
			} catch ( e ) {}
			console.warn( '白塔营造：久置后主动恢复画面' );
			setTimeout( () => location.reload(), 100 );
		};
		for ( const type of [ 'pointerdown', 'touchstart', 'keydown' ] ) {
			window.addEventListener( type, onActivity, { capture: true, passive: true } );
		}
		document.addEventListener( 'visibilitychange', () => { if ( ! document.hidden ) noteActivity(); } );

		// ------------------------------------------------------------ crash recovery
		// A lost GPU device (driver reset, memory pressure, backgrounded too long)
		// leaves a frozen black canvas with no way back from JS. Reload the page so
		// the scene comes back, and remember one notch lower for the next load.
		function showRecovery() {

			if ( document.querySelector( '.twm-recovery' ) ) return;
			const layer = document.createElement( 'div' );
			layer.className = 'twm-recovery';
			layer.innerHTML = '<div class="twm-recovery-card"><b>画面已暂停</b><span>福地数据已保留，可以重新进入</span><button type="button">重新进入</button></div>';
			layer.querySelector( 'button' ).addEventListener( 'click', () => {
				// 以前这里硬写 1 倍，等于一次意外之后永远糊掉；现在只退一档
				try {
					app.meritField?._save();
					const next = Math.max( 1, current - 0.25 );
					localStorage.setItem( SCALE_KEY, String( next ) );
				} catch ( e ) {}
				location.reload();
			} );
			document.body.appendChild( layer );

		}

		function recover( why, preserveQuality = false ) {

			let n = 0;
			try {
				// 自动恢复也先保存当前福地；原生镜像会同时收到这一份最新存档。
				app.meritField?._save();
				n = Number( sessionStorage.getItem( 'twm.reloads' ) || 0 );
				if ( n >= 2 ) { showRecovery(); return; } // 不循环，也不留下黑色死画面
				sessionStorage.setItem( 'twm.reloads', String( n + 1 ) );
				// 真正的设备丢失才降一档；画面假死与后台主动恢复保持原画质。
				if ( ! preserveQuality ) localStorage.setItem( SCALE_KEY, String( Math.max( 1, current - 0.25 ) ) );
			} catch ( e ) { showRecovery(); return; }
			console.warn( '白塔营造：重载页面（' + why + '）' );
			setTimeout( () => location.reload(), 100 );

		}

		const gpu = app.gpu || ( app.engine && app.engine.renderer );
		const device = gpu && gpu.device;
		if ( device && device.lost ) device.lost.then( ( info ) => {
			if ( info && info.reason === 'destroyed' ) return;
			setTimeout( () => recover( 'device lost' ), 600 );
		} );

		window.__twm = {
			app, input, stick, look, sheet, toggleSheet, fieldMenu, toggleFieldMenu, sync,
			quality: {
				get value() { return current; },
				get cap() { return CAP; },
				get ladder() { return LADDER.slice(); },
				set: ( v ) => setQuality( v, false ),
			},
		};

		// ------------------------------------------------------------ title card
		// Hand the touch layer over to the game while any of the game's own screens
		// is up (title card, first-run guide, help sheet). Our layer is painted
		// above all of them and its joystick zone covers the lower-left 42% of the
		// screen, so without this the "进入寺院" button and the guide's "继续" get
		// eaten by the joystick and the game looks frozen on the title screen.
		const OVERLAYS = '.tw-start, .gm-guide.is-on, .tw-help.is-on';
		const shell = setInterval( () => {

			let up = false;
			for ( const el of document.querySelectorAll( OVERLAYS ) ) {

				if ( el.classList.contains( 'tw-start' ) && el.hidden ) continue;
				const style = getComputedStyle( el );
				if ( style.display === 'none' || style.visibility === 'hidden' || Number( style.opacity ) <= 0.05 ) continue;
				up = true;
				break;

			}

			root.classList.toggle( 'is-idle', up );
			fieldTrigger.classList.toggle( 'is-idle', up );
			if ( up && ! fieldMenu.hidden ) toggleFieldMenu( false );

			// once the title card is gone its full-screen box must not keep
			// swallowing joystick touches
			const start = document.querySelector( '.tw-start' );
			if ( start ) {
				if ( up && start.style.pointerEvents === 'none' ) start.style.pointerEvents = '';
				else if ( ! up && start.style.pointerEvents !== 'none' ) start.style.pointerEvents = 'none';
			}

		}, 250 );


	}

	if ( document.readyState === 'loading' ) document.addEventListener( 'DOMContentLoaded', boot );
	else boot();

} )();
