import Foundation
import SQLite3

// The scene keeps everything the player has raised in localStorage under
// "tidewater.meritField.v1". localStorage is scoped to the page origin, and this
// shell serves the bundle from http://127.0.0.1:<port> — with an ephemeral port
// that meant a brand new origin on every launch, which looked exactly like an
// update wiping the merit field (the towers were never touched, they were just
// stored on an origin the next launch would never visit again).
//
// Three layers:
//   1. LocalServer asks for a fixed port, so the origin is stable across
//      launches and updates and localStorage simply keeps working.
//   2. This mirror keeps a copy of the same JSON in the app container and hands
//      it back on boot when localStorage came up empty (port fallback, WebKit
//      storage eviction, reinstall).
//   3. recoverLegacySave() adopts the save that older builds left behind on a
//      random port, so upgrading does not orphan a field that was already built.
enum SaveMirror {

	static let key = "tidewater.meritField.v1"

	private static let queue = DispatchQueue( label: "cn.baita.savemirror" )
	private static var pending: String?
	private static var scheduled = false

	// MARK: - writing (game → file)

	/// Called for every localStorage write of the merit field. Coalesced: the
	/// scene saves on each tower, and there is no point in touching the disk
	/// once per tap.
	static func store( _ json: String ) {

		guard !json.isEmpty, json.utf8.count < 4 << 20 else { return }
		queue.async {
			pending = json
			guard !scheduled else { return }
			scheduled = true
			queue.asyncAfter( deadline: .now() + 1 ) {
				scheduled = false
				guard let value = pending else { return }
				pending = nil
				write( value )
			}
		}

	}

	private static func write( _ json: String ) {

		guard let url = fileURL else { return }
		try? Data( json.utf8 ).write( to: url, options: .atomic )

	}

	// MARK: - reading (file → game)

	static func snapshot() -> String? {

		guard let url = fileURL,
			  let data = try? Data( contentsOf: url ), !data.isEmpty,
			  ( try? JSONSerialization.jsonObject( with: data, options: [ .fragmentsAllowed ] ) ) != nil,
			  let text = String( data: data, encoding: .utf8 ) else { return nil }
		return text

	}

	/// A <script> that seeds localStorage before the game's module runs. It only
	/// writes when the page has nothing, or has less progress than the mirror —
	/// so a healthy origin with more towers always keeps its own save.
	static func restoreScript() -> String? {

		guard let snapshot = snapshot(), let literal = jsonLiteral( snapshot ) else { return nil }
		return "<script>(function(){try{var k='" + key + "',raw=" + literal + ";"
			+ "var cur=localStorage.getItem(k);"
			+ "if(cur){try{var a=JSON.parse(cur),b=JSON.parse(raw);"
			+ "function p(o){if(!o)return 0;if(o.version===3&&Array.isArray(o.fields)){"
			+ "var n=0;for(var i=0;i<o.fields.length;i++){var f=o.fields[i]||{};"
			+ "n+=(Number(f.cursor)||0)+(Array.isArray(f.manual)?f.manual.length:0);}return n;}"
			+ "return Number(o.cursor)||0;}"
			// 多福地必须比较总塔数。切到空白新福地时顶层 cursor 会变成 0，
			// 但这份存档仍比旧镜像新，绝不能因此被旧镜像覆盖。
			+ "if(p(a)>=p(b))return;}catch(e){}}"
			+ "localStorage.setItem(k,raw);}catch(e){}})();</script>"

	}

	// snapshot as a JS/JSON string literal; "<" is escaped so the literal cannot
	// close the surrounding <script> element early
	private static func jsonLiteral( _ text: String ) -> String? {

		guard let data = try? JSONSerialization.data( withJSONObject: text, options: [ .fragmentsAllowed ] ),
			  let quoted = String( data: data, encoding: .utf8 ) else { return nil }
		return quoted.replacingOccurrences( of: "<", with: "\\u003c" )

	}

	// MARK: - one-off rescue of the pre-fixed-port saves

	/// Builds up to 1.0(6) served the page from a random loopback port, so each
	/// launch saved to a different origin. WebKit keeps one SQLite database per
	/// origin on disk; adopt the richest one — but only when the current save is
	/// empty. A field that already has towers always wins, this is a rescue for
	/// an empty one, never a replacement.
	/// `root` is only for tests — the app always uses the real WebKit folder.
	@discardableResult
	static func recoverLegacySave( root: URL? = nil ) -> Bool {

		guard progress( snapshot() ) <= 0 else { return false }
		guard let best = richestLegacySave( root: root ) else { return false }
		write( best.json )
		return true

	}

	private static func richestLegacySave( root: URL? ) -> ( json: String, score: Int )? {

		var best: ( json: String, score: Int )?
		for url in legacyStores( root: root ) {
			guard let json = storedValue( in: url, key: key ) else { continue }
			let score = progress( json )
			guard score > 0 else { continue }
			if best == nil || score > best!.score { best = ( json, score ) }
		}
		return best

	}

	// How much the player has built. v3 spans many fields: compare the total,
	// never the active field's cursor (which legitimately drops to zero after
	// opening a new field). This keeps rescue writes from rolling back a newer save.
	private static func progress( _ json: String? ) -> Int {

		guard let json, let data = json.data( using: .utf8 ),
			  let object = try? JSONSerialization.jsonObject( with: data ) as? [ String: Any ] else { return -1 }
		if ( object[ "version" ] as? NSNumber )?.intValue == 3,
		   let fields = object[ "fields" ] as? [ [ String: Any ] ] {
			return fields.reduce( 0 ) { total, field in
				let cursor = ( field[ "cursor" ] as? NSNumber )?.intValue ?? 0
				let manual = ( field[ "manual" ] as? [ Any ] )?.count ?? 0
				return total + cursor + manual
			}
		}
		return ( object[ "cursor" ] as? NSNumber )?.intValue ?? 0

	}

	// every per-origin localStorage database WebKit has written for this app
	private static func legacyStores( root: URL? ) -> [ URL ] {

		let base: URL
		if let root { base = root }
		else if let library = FileManager.default.urls( for: .libraryDirectory, in: .userDomainMask ).first {
			base = library.appendingPathComponent( "WebKit/WebsiteData", isDirectory: true )
		} else { return [] }

		guard let walker = FileManager.default.enumerator( at: base,
														  includingPropertiesForKeys: [ .fileSizeKey ],
														  options: [ .skipsHiddenFiles ] ) else { return [] }
		var found: [ URL ] = []
		for case let url as URL in walker {
			let name = url.lastPathComponent
			guard name.hasSuffix( ".sqlite3" ) || name.hasSuffix( ".localstorage" ) else { continue }
			guard url.path.contains( "LocalStorage" ) || name.hasSuffix( ".localstorage" ) else { continue }
			guard let size = ( try? url.resourceValues( forKeys: [ .fileSizeKey ] ) )?.fileSize,
				  size > 0, size < 8 << 20 else { continue }
			found.append( url )
			if found.count >= 64 { break }
		}
		return found

	}

	// WebKit stores the value as a UTF-16LE blob. The database may still have a
	// -wal next to it, so read a copy: that lets SQLite replay the log instead of
	// touching the real store.
	private static func storedValue( in database: URL, key: String ) -> String? {

		guard let copy = copyOfDatabase( database ) else { return nil }
		defer { try? FileManager.default.removeItem( at: copy.deletingLastPathComponent() ) }

		var handle: OpaquePointer?
		guard sqlite3_open_v2( copy.path, &handle, SQLITE_OPEN_READWRITE, nil ) == SQLITE_OK,
			  let handle else { return nil }
		defer { sqlite3_close( handle ) }

		var statement: OpaquePointer?
		guard sqlite3_prepare_v2( handle, "SELECT value FROM ItemTable WHERE key = ?", -1, &statement, nil ) == SQLITE_OK,
			  let statement else { return nil }
		defer { sqlite3_finalize( statement ) }

		sqlite3_bind_text( statement, 1, key, -1, unsafeBitCast( -1, to: sqlite3_destructor_type.self ) )
		guard sqlite3_step( statement ) == SQLITE_ROW, let bytes = sqlite3_column_blob( statement, 0 ) else { return nil }
		let count = Int( sqlite3_column_bytes( statement, 0 ) )
		let data = Data( bytes: bytes, count: count )
		return String( data: data, encoding: .utf16LittleEndian ) ?? String( data: data, encoding: .utf8 )

	}

	private static func copyOfDatabase( _ database: URL ) -> URL? {

		let folder = FileManager.default.temporaryDirectory
			.appendingPathComponent( "baita-restore-" + UUID().uuidString, isDirectory: true )
		guard ( try? FileManager.default.createDirectory( at: folder, withIntermediateDirectories: true ) ) != nil else { return nil }
		let copy = folder.appendingPathComponent( database.lastPathComponent )
		do {
			try FileManager.default.copyItem( at: database, to: copy )
			for suffix in [ "-wal", "-shm" ] {
				let side = URL( fileURLWithPath: database.path + suffix )
				if FileManager.default.fileExists( atPath: side.path ) {
					try? FileManager.default.copyItem( at: side, to: URL( fileURLWithPath: copy.path + suffix ) )
				}
			}
			return copy
		} catch {
			try? FileManager.default.removeItem( at: folder )
			return nil
		}

	}

	private static var fileURL: URL? {

		guard let base = try? FileManager.default.url( for: .applicationSupportDirectory,
													  in: .userDomainMask,
													  appropriateFor: nil,
													  create: true ) else { return nil }
		let dir = base.appendingPathComponent( "BaiTa", isDirectory: true )
		try? FileManager.default.createDirectory( at: dir, withIntermediateDirectories: true )
		return dir.appendingPathComponent( "meritField.json" )

	}

}
