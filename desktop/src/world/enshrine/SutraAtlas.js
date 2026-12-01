// 经文贴图排版器
//
// 四部经的正文在 sutras.json 里（CBETA 大正藏底本）。每部经排成一条完整长卷，
// 字竖排、列从右往左，再各自收在卷轴上；卷外不展开，卷内不缺少任何一页。
// 这里只做一件事——把汉字排进一张张正方形的「带」，每张带 48 列、每列 36 字，
// 输出成单通道灰度贴图（字 = 亮），交给材质去乘金属度/自发光。
//
// 为什么是单通道：13,447 字按 32px 见方排，灰度约 14MB，RGBA 要 56MB。
// 经文只有「有字/没字」，不需要彩色。

export const ATLAS = {
	char: 32,          // 单字格边长（像素）
	column: 36,        // 每列字数（竖排从上到下）
	columns: 48,       // 每张带 48 列（= 一行横排的宽度）
	pad: 16,           // 带边留白
	font: '"Kaiti SC", "Kaiti TC", "STKaiti", "Songti SC", "Noto Serif CJK SC", serif',
	ink: 1,            // 字色（灰度）
	paper: 0,          // 纸色（灰度）
};

// 一部经 → 列数组。标点不断列，按字格逐字入列。
function columnsOf( text ) {

	const columns = [];
	let current = [];
	for ( const ch of text ) {

		// 按 Unicode 码点分列，避免稀有汉字/悉昙字的代理对被拆到两列
		current.push( ch );
		if ( current.length >= ATLAS.column ) { columns.push( current.join( '' ) ); current = []; }

	}
	if ( current.length ) columns.push( current.join( '' ) );
	return columns;

}

// 一部经 → 若干张正方形的带；每张带记下它承载的列区间。
// 卷首按老规矩：经题一列（字略大）、译者一列（小字），空一列再接正文。
export function paginate( sutra ) {

	const perPage = ATLAS.columns;
	const head = [ { text: sutra.short || sutra.title, kind: 'title' } ];
	if ( sutra.translator ) head.push( { text: sutra.translator, kind: 'translator' } );
	head.push( { text: '', kind: 'blank' } );
	const columns = [ ...head, ...columnsOf( sutra.paragraphs.join( '' ) ) ];
	const pages = [];
	for ( let i = 0; i < columns.length; i += perPage ) {

		pages.push( {
			sutra: sutra.short,
			index: pages.length,
			firstColumn: i,
			columns: columns.slice( i, i + perPage ),
		} );

	}
	return pages;

}

export function atlasSize() {

	return ATLAS.pad * 2 + ATLAS.columns * ATLAS.char;

}

// 一张带 → 灰度像素（Uint8Array），行优先，直接可上传成 r8unorm
export function renderPagePixels( page ) {

	const size = atlasSize();
	const canvas = document.createElement( 'canvas' );
	canvas.width = canvas.height = size;
	const ctx = canvas.getContext( '2d', { willReadFrequently: true } );
	ctx.fillStyle = '#000';
	ctx.fillRect( 0, 0, size, size );
	ctx.fillStyle = '#fff';
	ctx.font = `${ATLAS.char * 0.92}px ${ATLAS.font}`;
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';

	// 竖排、右起：第 0 列在最右
	page.columns.forEach( ( column, index ) => {

		const text = typeof column === 'string' ? column : column.text;
		const kind = typeof column === 'string' ? 'body' : column.kind;
		if ( ! text ) return;
		// 经题略大、译者小字，正文照旧
		const scale = kind === 'title' ? 1.08 : kind === 'translator' ? 0.78 : 0.92;
		ctx.font = `${ ATLAS.char * scale }px ${ ATLAS.font }`;
		const x = size - ATLAS.pad - ATLAS.char * ( index + 0.5 );
		const chars = Array.from( text );
		for ( let row = 0; row < chars.length; row ++ ) {

			const y = ATLAS.pad + ATLAS.char * ( row + 0.5 );
			ctx.fillText( chars[ row ], x, y );

		}

	} );

	const image = ctx.getImageData( 0, 0, size, size ).data;
	const gray = new Uint8Array( size * size );
	for ( let i = 0, p = 0; i < gray.length; i ++, p += 4 ) gray[ i ] = image[ p ];

	return { gray, size, canvas };

}

// 供调试/预览：把整部经排成一张长条 PNG 用的列数据
export function allColumns( sutra ) {

	return columnsOf( sutra.paragraphs.join( '' ) );

}
