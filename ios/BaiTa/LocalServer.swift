import Foundation
import Network

// A tiny read-only static file server on 127.0.0.1.
//
// The scene is a WebGPU app that fetches its models / textures / audio, so it
// cannot run from file:// (those fetches are cross-origin failures). Serving
// the bundled "Web" folder over loopback HTTP keeps every asset request same
// origin and puts the page in a secure context, which WebGPU requires.
final class LocalServer {

	// A fixed port keeps the page origin identical on every launch. localStorage
	// (where the merit field is saved) is scoped per origin, so an ephemeral port
	// meant the player's towers were stored somewhere the next launch would never
	// visit again — i.e. an update looked like it cleared the field.
	static let preferredPort: UInt16 = 17860

	private let root: URL
	private let queue = DispatchQueue( label: "cn.baita.httpserver" )
	private var listener: NWListener?

	/// Markup injected into index.html ahead of the game's module script.
	var restoreScript: String?

	init( root: URL ) {
		self.root = root.standardizedFileURL
	}

	func start( preferredPort: UInt16 = LocalServer.preferredPort,
				onReady: @escaping ( UInt16 ) -> Void,
				onError: @escaping ( Error ) -> Void ) {
		guard let fixed = NWEndpoint.Port( rawValue: preferredPort ) else {
			listen( on: .any, onReady: onReady, onError: onError )
			return
		}
		listen( on: fixed, onReady: onReady, onError: { [weak self] _ in
			// The port is taken (leftover socket, or a second process). An
			// ephemeral port still works; SaveMirror covers the origin change.
			self?.listen( on: .any, onReady: onReady, onError: onError )
		} )
	}

	private func listen( on port: NWEndpoint.Port,
						 onReady: @escaping ( UInt16 ) -> Void,
						 onError: @escaping ( Error ) -> Void ) {
		do {
			let params = NWParameters.tcp
			params.requiredInterfaceType = .loopback
			params.allowLocalEndpointReuse = true
			let listener = try NWListener( using: params, on: port )
			listener.newConnectionHandler = { [weak self] connection in
				self?.receive( connection, into: Data() )
			}
			listener.stateUpdateHandler = { state in
				switch state {
				case .ready:
					if let port = listener.port?.rawValue { onReady( port ) }
				case .failed( let error ):
					onError( error )
				default:
					break
				}
			}
			listener.start( queue: queue )
			self.listener = listener
		} catch {
			onError( error )
		}
	}

	private func receive( _ connection: NWConnection, into buffer: Data ) {
		connection.start( queue: queue )
		connection.receive( minimumIncompleteLength: 1, maximumLength: 65536 ) { [weak self] data, _, isComplete, error in
			guard let self else { return }
			var buffer = buffer
			if let data { buffer.append( data ) }
			if let end = buffer.range( of: Data( "\r\n\r\n".utf8 ) ) {
				self.respond( connection, head: Data( buffer[ ..<end.lowerBound ] ) )
			} else if isComplete || error != nil {
				connection.cancel()
			} else {
				self.receive( connection, into: buffer )
			}
		}
	}

	private func respond( _ connection: NWConnection, head: Data ) {
		guard let text = String( data: head, encoding: .utf8 ),
			  let requestLine = text.components( separatedBy: "\r\n" ).first else {
			connection.cancel()
			return
		}
		let parts = requestLine.split( separator: " " )
		guard parts.count >= 2 else { connection.cancel(); return }

		var path = String( parts[ 1 ] )
		if let query = path.firstIndex( of: "?" ) { path = String( path[ ..<query ] ) }
		path = path.removingPercentEncoding ?? path
		if path == "/" { path = "/index.html" }
		let relative = path.hasPrefix( "/" ) ? String( path.dropFirst() ) : path
		let url = root.appendingPathComponent( relative ).standardizedFileURL
		guard url.path.hasPrefix( root.path ) else {
			send( connection, status: "403 Forbidden", mime: "text/plain", body: Data( "forbidden".utf8 ) )
			return
		}
		guard var body = try? Data( contentsOf: url ) else {
			send( connection, status: "404 Not Found", mime: "text/plain; charset=utf-8", body: Data( "not found".utf8 ) )
			return
		}
		if url.pathExtension.lowercased() == "html",
		   let script = restoreScript,
		   let text = String( data: body, encoding: .utf8 ) {
			body = Data( Self.inject( script, into: text ).utf8 )
		}
		send( connection, status: "200 OK", mime: Self.mime( for: url.pathExtension ), body: body )
	}

	private func send( _ connection: NWConnection, status: String, mime: String, body: Data ) {
		var head = "HTTP/1.1 \(status)\r\n"
		head += "Content-Type: \(mime)\r\n"
		head += "Content-Length: \(body.count)\r\n"
		head += "Cache-Control: no-cache\r\n"
		head += "Connection: close\r\n\r\n"
		var payload = Data( head.utf8 )
		payload.append( body )
		connection.send( content: payload, completion: .contentProcessed( { _ in
			connection.cancel()
		} ) )
	}

	// straight after <head>: the page's own script is type="module", so it runs
	// after parsing — anything inline before it is guaranteed to execute first
	private static func inject( _ script: String, into html: String ) -> String {

		guard let head = html.range( of: "<head>", options: .caseInsensitive ) else { return html }
		var out = html
		out.insert( contentsOf: script, at: head.upperBound )
		return out

	}

	static func mime( for ext: String ) -> String {
		switch ext.lowercased() {
		case "html", "htm": return "text/html; charset=utf-8"
		case "js", "mjs": return "text/javascript; charset=utf-8"
		case "css": return "text/css; charset=utf-8"
		case "json": return "application/json"
		case "wasm": return "application/wasm"
		case "png": return "image/png"
		case "jpg", "jpeg": return "image/jpeg"
		case "webp": return "image/webp"
		case "svg": return "image/svg+xml"
		case "ktx2": return "image/ktx2"
		case "bin", "glb": return "application/octet-stream"
		case "mp3": return "audio/mpeg"
		case "ogg": return "audio/ogg"
		case "wav": return "audio/wav"
		case "m4a", "mp4": return "audio/mp4"
		case "woff2": return "font/woff2"
		case "hdr": return "image/vnd.radiance"
		default: return "application/octet-stream"
		}
	}

}
