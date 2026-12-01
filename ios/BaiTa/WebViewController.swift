import UIKit
import WebKit

// Full-screen WKWebView running the bundled WebGPU scene.
// The touch layer (joystick, look-drag, construction sheet) lives in
// Inject/touch.js and is injected here: the original web project is shipped
// byte-for-byte unmodified.
final class WebViewController: UIViewController, WKNavigationDelegate {

	private var webView: WKWebView!
	private var server: LocalServer?
	private var processRestarts = 0
	private var sceneURL: URL?
	// 画面档位由网页层决定并回传（QualityBridge）。原生只在页面被杀之后
	// 从这个档位往下退一档重载，不再自己猜一个 1.5。
	private var fallbackScale: Double = QualityBridge.stored()
	private let saveBridge = SaveBridge()
	private let qualityBridge = QualityBridgeHandler()
	// 后台 / 锁屏超过十分钟后，WKWebView 的 GPU 资源可能已经被系统回收，
	// 而旧画面仍在。回到前台时主动读条，比等玩家建塔时再黑屏更可控。
	private let backgroundReloadInterval: TimeInterval = 10 * 60
	private var backgroundedAt: Date?
	private var backgroundReloading = false
	private var lifecycleObservers: [ NSObjectProtocol ] = []

	override var prefersStatusBarHidden: Bool { true }
	override var prefersHomeIndicatorAutoHidden: Bool { true }

	override func viewDidLoad() {
		super.viewDidLoad()
		view.backgroundColor = .black

		let config = WKWebViewConfiguration()
		config.allowsInlineMediaPlayback = true
		config.mediaTypesRequiringUserActionForPlayback = []
		if let script = Self.touchScript() {
			config.userContentController.addUserScript( script )
		}
		config.userContentController.add( saveBridge, name: SaveBridge.handlerName )
		config.userContentController.add( qualityBridge, name: QualityBridge.handlerName )

		let webView = WKWebView( frame: .zero, configuration: config )
		webView.navigationDelegate = self
		webView.isOpaque = false
		webView.backgroundColor = .black
		webView.scrollView.isScrollEnabled = false
		webView.scrollView.bounces = false
		webView.scrollView.contentInsetAdjustmentBehavior = .never
		webView.isInspectable = true // Safari > Develop, for on-device debugging
		webView.translatesAutoresizingMaskIntoConstraints = false
		view.addSubview( webView )
		NSLayoutConstraint.activate( [
			webView.leadingAnchor.constraint( equalTo: view.leadingAnchor ),
			webView.trailingAnchor.constraint( equalTo: view.trailingAnchor ),
			webView.topAnchor.constraint( equalTo: view.topAnchor ),
			webView.bottomAnchor.constraint( equalTo: view.bottomAnchor ),
		] )
		self.webView = webView
		observeLifecycle()

		guard let root = Bundle.main.resourceURL?.appendingPathComponent( "Web" ) else {
			showError( "应用资源缺失：Web 目录未打入包内。" )
			return
		}
		let server = LocalServer( root: root )
		self.server = server
		// Builds before 1.0(7) saved under a random port. Adopt the richest of
		// those before the first page load, so the update does not orphan a field
		// that was already built.
		SaveMirror.recoverLegacySave()
		server.restoreScript = SaveMirror.restoreScript()
		server.start( onReady: { [weak self] port in
			DispatchQueue.main.async {
				// The touch layer picks the render scale itself (1.5x of the CSS
				// size — native 3x made iOS kill the WebContent process, which
				// looked like a crash right after the loader).
				let url = URL( string: "http://127.0.0.1:\(port)/" )!
				self?.sceneURL = url
				self?.webView.load( URLRequest( url: url ) )
			}
		}, onError: { [weak self] error in
			DispatchQueue.main.async { self?.showError( "本地服务启动失败：\(error.localizedDescription)" ) }
		} )
	}

	deinit {
		for observer in lifecycleObservers { NotificationCenter.default.removeObserver( observer ) }
	}

	private func observeLifecycle() {
		let center = NotificationCenter.default
		lifecycleObservers.append( center.addObserver(
			forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main
		) { [ weak self ] _ in
			guard let self, self.backgroundedAt == nil else { return }
			self.backgroundedAt = Date()
			// 进入后台时先落一份存档；即使稍后进程被挂起或回收也不丢进度。
			self.webView.evaluateJavaScript( "try{window.__app?.meritField?._save();true}catch(e){false}" )
		} )
		lifecycleObservers.append( center.addObserver(
			forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main
		) { [ weak self ] _ in self?.reloadIfBackgroundExpired() } )
		lifecycleObservers.append( center.addObserver(
			forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main
		) { [ weak self ] _ in self?.reloadIfBackgroundExpired() } )
	}

	private func reloadIfBackgroundExpired() {
		guard let leftAt = backgroundedAt else { return }
		backgroundedAt = nil
		guard Date().timeIntervalSince( leftAt ) >= backgroundReloadInterval, !backgroundReloading else { return }
		backgroundReloading = true
		// 统一由原生执行这一次重载，网页只负责同步保存，避免 visibilitychange
		// 与原生通知各 reload 一次。计划内恢复不降低画质，也不计入崩溃重试。
		webView.evaluateJavaScript( "try{window.__app?.meritField?._save();sessionStorage.removeItem('twm.reloads');true}catch(e){false}" ) { [ weak self ] _, _ in
			guard let self else { return }
			DispatchQueue.main.async {
				guard self.backgroundReloading else { return }
				self.backgroundReloading = false
				self.fallbackScale = QualityBridge.stored()
				self.reloadScene()
			}
		}
		// 主线程或 WebContent 已卡住时 evaluateJavaScript 可能没有回调；
		// 原生层必须仍能发起恢复。正常保存路径会先把标记清掉，不会重载两次。
		DispatchQueue.main.asyncAfter( deadline: .now() + 1.5 ) { [ weak self ] in
			guard let self, self.backgroundReloading else { return }
			self.backgroundReloading = false
			self.fallbackScale = QualityBridge.stored()
			self.reloadScene()
		}
	}

	private static func touchScript() -> WKUserScript? {
		guard let url = Bundle.main.url( forResource: "touch", withExtension: "js" ),
			  let source = try? String( contentsOf: url, encoding: .utf8 ) else { return nil }
		return WKUserScript( source: source, injectionTime: .atDocumentEnd, forMainFrameOnly: true )
	}

	func webView( _ webView: WKWebView, didFinish navigation: WKNavigation! ) {
		webView.evaluateJavaScript( "!!navigator.gpu" ) { [weak self] result, _ in
			guard ( result as? Bool ) == false else { return }
			self?.showError( "这台设备或系统版本不支持 WebGPU。\n\n白塔营造需要 iOS / iPadOS 26 及以上，并使用较新的机型。请升级系统后再试。" )
		}
	}

	func webView( _ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error ) {
		showError( "页面加载失败：\(error.localizedDescription)" )
	}

	// The web content process was killed (on a phone this is almost always GPU
	// memory pressure). Without this the window just stays black, so bring the
	// scene back one notch lower than the level the page was actually running.
	func webViewWebContentProcessDidTerminate( _ webView: WKWebView ) {
		processRestarts += 1
		guard processRestarts <= 3 else {
			showRecovery()
			return
		}
		fallbackScale = max( 1.0, QualityBridge.stored() - 0.25 )
		QualityBridge.store( fallbackScale )
		reloadScene()
	}

	private func reloadScene() {
		if let sceneURL,
		   var parts = URLComponents( url: sceneURL, resolvingAgainstBaseURL: false ) {
			parts.queryItems = [ URLQueryItem( name: "scale", value: String( format: "%.2f", fallbackScale ) ) ]
			guard let url = parts.url else { webView.reload(); return }
			webView.load( URLRequest( url: url ) )
		} else {
			webView.reload()
		}
	}

	// Never leave the player on a dead black canvas. Automatic retries stop
	// after three attempts, but a manual, lower-resolution re-entry remains available.
	private func showRecovery() {
		guard presentedViewController == nil else { return }
		let alert = UIAlertController( title: "白塔营造", message: "画面引擎已暂停，福地数据已保留。可以重新进入。", preferredStyle: .alert )
		alert.addAction( UIAlertAction( title: "重新进入", style: .default ) { [ weak self ] _ in
			guard let self else { return }
			self.processRestarts = 0
			// 以前这里把档位重置到 1.0，一次意外之后就永远是最糊的画面。
			// 现在只退一档，并让网页层接着用这个档位。
			self.fallbackScale = max( 1.0, QualityBridge.stored() - 0.25 )
			QualityBridge.store( self.fallbackScale )
			self.reloadScene()
		} )
		present( alert, animated: true )
	}

	private func showError( _ message: String ) {
		let alert = UIAlertController( title: "白塔营造", message: message, preferredStyle: .alert )
		alert.addAction( UIAlertAction( title: "知道了", style: .default ) )
		present( alert, animated: true )
	}

}

// Receives every merit-field save from the touch layer and mirrors it into the
// app container. Kept as a tiny object so the web view's content controller does
// not retain the view controller.
private final class SaveBridge: NSObject, WKScriptMessageHandler {

	static let handlerName = "twmSave"

	func userContentController( _ controller: WKUserContentController, didReceive message: WKScriptMessage ) {
		guard message.name == Self.handlerName, let json = message.body as? String else { return }
		SaveMirror.store( json )
	}

}

// 网页层每换一次画面档位都会回传一次（1.0…2.0）。原生把它记在 UserDefaults，
// 页面被系统杀掉时按这一档退一级重载，两边不会各降一次。
enum QualityBridge {

	static let handlerName = "twmQuality"
	static let key = "twm.quality"

	static func stored() -> Double {
		let value = UserDefaults.standard.double( forKey: key )
		guard value >= 1.0, value <= 2.0 else { return 1.75 }
		return value
	}

	static func store( _ value: Double ) {
		UserDefaults.standard.set( min( 2.0, max( 1.0, value ) ), forKey: key )
	}

}

final class QualityBridgeHandler: NSObject, WKScriptMessageHandler {

	func userContentController( _ controller: WKUserContentController, didReceive message: WKScriptMessage ) {
		guard message.name == QualityBridge.handlerName else { return }
		guard let text = message.body as? String, let value = Double( text ) else { return }
		QualityBridge.store( value )
	}

}
