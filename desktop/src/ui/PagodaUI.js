import { PAGODA_STEPS } from '../world/WhitePagoda.js';

// Architectural sequencing controls. Kept separate from the simulation settings UI.
export class PagodaUI {

	constructor( app ) {

		this.app = app;
		this.pagoda = app.whitePagoda;
		this.auto = false;
		this.timer = 0;
		this.interval = 2.8;
		this.root = document.createElement( 'aside' );
		this.root.className = 'pagoda-panel tw-interactive';
		this.root.setAttribute( 'aria-label', '白塔营造控制' );
		this.root.innerHTML = `
			<header class="pagoda-heading">
				<div><span class="pagoda-eyebrow">日布寺白塔 · 布顿大菩提塔体系</span><h1>白塔营造</h1></div>
				<button class="pagoda-icon" data-action="collapse" aria-label="收起营造面板" title="收起面板">−</button>
			</header>
			<div class="pagoda-body">
				<div class="pagoda-progress-label"><span>营造进度</span><strong data-role="progress">12 / 12</strong></div>
				<div class="pagoda-progress"><i data-role="bar"></i></div>
				<ol class="pagoda-steps">${ PAGODA_STEPS.map( ( step, i ) => `
					<li><button data-step="${ i + 1 }" title="营造至：${ step.name }"><span>${ String( i + 1 ).padStart( 2, '0' ) }</span><b>${ step.short }</b><i></i></button></li>` ).join( '' ) }
				</ol>
				<section class="pagoda-detail" aria-live="polite">
					<div class="pagoda-detail-meta"><span data-role="number">第十二式</span><span data-role="craft"></span></div>
					<h2 data-role="name"></h2>
					<p data-role="description"></p>
				</section>
				<div class="pagoda-actions">
					<button data-action="reset">重新营造</button>
					<button data-action="auto" class="pagoda-accent">自动营造</button>
					<button data-action="prev">上一步</button>
					<button data-action="next" class="pagoda-primary">下一部件</button>
				</div>
				<div class="pagoda-view-actions">
					<button data-action="overview">白塔全景</button>
					<button data-action="focus">聚焦当前部件</button>
					<button data-action="complete">完整白塔</button>
				</div>
				<p class="pagoda-help">自由视角：WASD 移动，Q / E 升降，Shift 加速。点击画面后可拖动或锁定鼠标环视。</p>
				<p class="pagoda-note">D=9 米，56 小分=25.2 米，另计台基后通高 27 米。依日布寺复建照片与布顿量度对勘；顶冠细分及台基为采用值，非原塔实测。</p>
			</div>`;
		document.body.appendChild( this.root );
		this.collapsedButton = document.createElement( 'button' );
		this.collapsedButton.className = 'pagoda-reopen tw-interactive';
		this.collapsedButton.textContent = '白塔营造';
		this.collapsedButton.hidden = true;
		this.collapsedButton.addEventListener( 'click', () => this.toggle( false ) );
		document.body.appendChild( this.collapsedButton );
		this.root.addEventListener( 'click', ( event ) => {

			const step = event.target.closest( '[data-step]' );
			if ( step ) {

				this.setAuto( false );
				this.setCount( Number( step.dataset.step ), true, true );
				return;

			}
			const button = event.target.closest( '[data-action]' );
			if ( button ) this.action( button.dataset.action );

		} );
		this.refresh();

	}

	action( name ) {

		switch ( name ) {

			case 'collapse': this.toggle( true ); break;
			case 'reset': this.setAuto( false ); this.setCount( 0, false ); break;
			case 'auto': this.auto ? this.setAuto( false ) : this.startAuto(); break;
			case 'prev': this.setAuto( false ); this.setCount( this.pagoda.builtCount - 1 ); break;
			case 'next': this.setAuto( false ); this.setCount( this.pagoda.builtCount + 1, true, true ); break;
			case 'overview': this.setAuto( false ); this.overview(); break;
			case 'focus': this.setAuto( false ); this.focus(); break;
			case 'complete': this.setAuto( false ); this.setCount( PAGODA_STEPS.length ); this.overview(); break;

		}

	}

	setCount( count, animate = true, focus = false ) {

		this.pagoda.setBuiltCount( count, animate );
		if ( focus ) this.focus();
		this.refresh();

	}

	startAuto() {

		if ( this.pagoda.builtCount >= PAGODA_STEPS.length ) this.setCount( 0, false );
		this.setAuto( true );
		this.timer = this.interval;
		this.overview();

	}

	setAuto( on ) {

		this.auto = on;
		this.timer = 0;
		const button = this.root.querySelector( '[data-action="auto"]' );
		button.textContent = on ? '暂停营造' : '自动营造';
		button.classList.toggle( 'is-active', on );

	}

	overview() {

		this.app.setFreeCam( true );
		this.app.whitePagoda.overviewCamera( this.app.fly );

	}

	focus() {

		this.app.setFreeCam( true );
		if ( this.pagoda.builtCount === 0 ) this.overview();
		else this.pagoda.focusCamera( this.app.fly );

	}

	toggle( collapsed ) {

		this.root.classList.toggle( 'is-collapsed', collapsed );
		this.collapsedButton.hidden = ! collapsed;
		if ( collapsed ) this.setAuto( false );

	}

	refresh() {

		const count = this.pagoda.builtCount;
		const index = Math.max( 0, Math.min( PAGODA_STEPS.length - 1, count - 1 ) );
		const step = PAGODA_STEPS[ index ];
		this.root.querySelector( '[data-role="progress"]' ).textContent = `${ count } / ${ PAGODA_STEPS.length }`;
		this.root.querySelector( '[data-role="bar"]' ).style.width = `${ count / PAGODA_STEPS.length * 100 }%`;
		this.root.querySelector( '[data-role="number"]' ).textContent = count ? `第 ${ count } 式` : '营造准备';
		this.root.querySelector( '[data-role="craft"]' ).textContent = count ? step.craft : '平整基址 · 备料';
		this.root.querySelector( '[data-role="name"]' ).textContent = count ? step.name : '从台基开始营造';
		this.root.querySelector( '[data-role="description"]' ).textContent = count ? step.description : '寺院广场与礼佛空间已经就绪。点击“下一部件”或“自动营造”，从下层方台开始，依次完成整座白塔。';
		for ( const button of this.root.querySelectorAll( '[data-step]' ) ) {

			const n = Number( button.dataset.step );
			button.classList.toggle( 'is-built', n <= count );
			button.classList.toggle( 'is-current', n === count );
			button.setAttribute( 'aria-current', n === count ? 'step' : 'false' );

		}
		this.root.querySelector( '[data-action="prev"]' ).disabled = count === 0;
		this.root.querySelector( '[data-action="next"]' ).disabled = count === PAGODA_STEPS.length;

	}

	update( dt ) {

		if ( ! this.auto ) return;
		this.timer += dt;
		if ( this.timer < this.interval ) return;
		this.timer = 0;
		if ( this.pagoda.builtCount >= PAGODA_STEPS.length ) {

			this.setAuto( false );
			this.overview();
			return;

		}
		this.setCount( this.pagoda.builtCount + 1, true, true );

	}

}
