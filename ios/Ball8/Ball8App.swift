import SwiftUI
import UIKit
import QuartzCore
import WebKit
import CoreMotion

@main
struct Ball8App: App {
    var body: some Scene {
        WindowGroup {
            GameScreen()
                .ignoresSafeArea()
                .preferredColorScheme(.dark)
                .persistentSystemOverlays(.hidden)
        }
    }
}

/// Keep the playfield, physics and controls in one local build.
/// Only the device-facing pieces live in the native host.
@MainActor
private struct GameScreen: UIViewRepresentable {
    func makeCoordinator() -> DeviceBridge { DeviceBridge() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.userContentController.add(context.coordinator, name: "ball8")
        if let bootstrap = Preferences.bootstrap() {
            config.userContentController.addUserScript(bootstrap)
        }
        let view = WKWebView(frame: .zero, configuration: config)
        view.isOpaque = true
        view.backgroundColor = .black
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.scrollView.bounces = false
        view.scrollView.isScrollEnabled = false
        view.scrollView.delegate = context.coordinator
        view.isMultipleTouchEnabled = true
        view.navigationDelegate = context.coordinator
        context.coordinator.attach(to: view)
        guard let url = Bundle.main.url(forResource: "index", withExtension: "html",
                                        subdirectory: "Game") else {
            preconditionFailure("Missing bundled Game/index.html")
        }
        view.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {}

    static func dismantleUIView(_ view: WKWebView, coordinator: DeviceBridge) {
        coordinator.detach()
        view.configuration.userContentController.removeScriptMessageHandler(forName: "ball8")
    }
}

// Only known, typed fields cross the preferences boundary. Never persist poses.
private struct Preferences: Codable, Equatable {
    let best: Int
    let mode: String
    let gain: Int
    let reduce, sound, haptics, high, spin: Bool
    private static let key = "ball8.preferences.v1"

    @MainActor
    static func bootstrap() -> WKUserScript? {
        guard let data = UserDefaults.standard.data(forKey: key),
              let settings = try? JSONDecoder().decode(Self.self, from: data),
              let encoded = try? JSONEncoder().encode(settings),
              let text = String(data: encoded, encoding: .utf8) else { return nil }
        return WKUserScript(source: "window.ball8Settings = \(text);",
                            injectionTime: .atDocumentStart, forMainFrameOnly: true)
    }

    static func save(_ value: Any?) {
        guard let fields = value as? [String: Any],
              let data = try? JSONSerialization.data(withJSONObject: fields),
              let result = try? JSONDecoder().decode(Self.self, from: data),
              ["gyro", "follow"].contains(result.mode), result.best >= 0,
              (30...130).contains(result.gain) else { return }
        if let previous = UserDefaults.standard.data(forKey: key),
           (try? JSONDecoder().decode(Self.self, from: previous)) == result { return }
        if let encoded = try? JSONEncoder().encode(result) {
            UserDefaults.standard.set(encoded, forKey: key)
        }
    }
}

@MainActor
private final class DeviceBridge: NSObject, WKScriptMessageHandler, WKNavigationDelegate,
    UIScrollViewDelegate {
    weak var webView: WKWebView?
    private let sensors = CMMotionManager()
    private var link: CADisplayLink?
    private var generation = 0
    private var sampleTimestamp = -1.0
    private var lastUpdate: CFTimeInterval = 0
    private var delivering = false
    private var interruptedGame = false
    private let pageURL = Bundle.main.url(forResource: "index", withExtension: "html",
                                          subdirectory: "Game")?.resolvingSymlinksInPath()
    #if DEBUG && targetEnvironment(simulator)
    private var receivedPreferences = false
    #endif

    private func isLocalGame(_ url: URL?) -> Bool {
        guard let url, url.isFileURL, let pageURL else { return false }
        return url.resolvingSymlinksInPath() == pageURL
    }
    private let click = UIImpactFeedbackGenerator(style: .light)
    private let thump = UIImpactFeedbackGenerator(style: .medium)
    private let drain = UINotificationFeedbackGenerator()
    private var lastPulse: CFTimeInterval = 0

    func attach(to view: WKWebView) {
        webView = view
        NotificationCenter.default.addObserver(self, selector: #selector(interrupted),
            name: UIApplication.willResignActiveNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(resumed),
            name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    func detach() {
        stop()
        NotificationCenter.default.removeObserver(self)
        webView = nil
    }

    // The page allows zoom only in menus. Let an enlarged menu be panned, then lock the page again.
    func scrollViewDidZoom(_ scrollView: UIScrollView) {
        scrollView.isScrollEnabled = scrollView.zoomScale > 1.01
    }

    @objc private func resumed() {
        if interruptedGame {
            // A suspended web content process may not have run the first pause.
            interruptedGame = false
            webView?.evaluateJavaScript("window.ball8Pause?.()")
        }
    }

    @objc private func interrupted() {
        interruptedGame = true
        stop()
        webView?.evaluateJavaScript("window.ball8Pause?.()")
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction) async
        -> WKNavigationActionPolicy {
        guard navigationAction.targetFrame?.isMainFrame == true,
              isLocalGame(navigationAction.request.url) else { return .cancel }
        return .allow
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        stop()
        // Restore the latest settings even after a WebKit process restart.
        let controller = webView.configuration.userContentController
        controller.removeAllUserScripts()
        if let bootstrap = Preferences.bootstrap() { controller.addUserScript(bootstrap) }
        webView.reload()
    }

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) {
        guard message.name == "ball8", message.frameInfo.isMainFrame,
              isLocalGame(message.frameInfo.request.url),
              let body = message.body as? [String: Any],
              let action = body["action"] as? String else { return }
        switch action {
        case "start":
            guard let token = body["token"] as? Int else { return }
            start(token)
        case "stop": stop()
        case "impact": pulse(body["type"] as? String)
        case "preferences":
            Preferences.save(body["value"])
            #if DEBUG && targetEnvironment(simulator)
            receivedPreferences = Preferences.bootstrap() != nil
            #endif
        default: break
        }
    }

    private func pulse(_ type: String?) {
        guard UIApplication.shared.applicationState == .active else { return }
        let now = CACurrentMediaTime()
        guard now - lastPulse > 0.055 || type == "drain" else { return }
        lastPulse = now
        switch type {
        case "flipper": click.impactOccurred(intensity: 0.65)
        case "wall": click.impactOccurred(intensity: 0.35)
        case "target": click.impactOccurred(intensity: 0.75)
        case "save": thump.impactOccurred(intensity: 0.7)
        case "bumper": thump.impactOccurred(intensity: 0.9)
        case "drain": drain.notificationOccurred(.warning)
        default: break
        }
    }

    private func stop() {
        link?.invalidate()
        link = nil
        sensors.stopDeviceMotionUpdates()
        sampleTimestamp = -1
        delivering = false
    }

    private func start(_ token: Int) {
        stop()
        guard sensors.isDeviceMotionAvailable, UIApplication.shared.applicationState == .active else {
            webView?.evaluateJavaScript("window.ball8MotionError?.(\(token))")
            return
        }
        generation = token
        lastUpdate = CACurrentMediaTime()
        sensors.deviceMotionUpdateInterval = 1.0 / 60
        sensors.startDeviceMotionUpdates(using: .xArbitraryZVertical)
        let timer = CADisplayLink(target: self, selector: #selector(sample))
        timer.preferredFramesPerSecond = 60
        timer.add(to: .main, forMode: .common)
        link = timer
    }

    @objc private func sample() {
        // Check the hardware independently of delivery. WebGL shader compilation
        // can block the page for seconds even while Core Motion is running.
        guard let webView else { stop(); return }
        let now = CACurrentMediaTime()
        guard let motion = sensors.deviceMotion, motion.timestamp > sampleTimestamp else {
            if now - lastUpdate > 3.2 {
                stop()
                webView.evaluateJavaScript("window.ball8MotionError?.(\(generation))")
            }
            return
        }
        sampleTimestamp = motion.timestamp
        lastUpdate = now
        // At most one JS delivery in flight. Drop stale frames under GPU pressure.
        guard !delivering else { return }
        let m = motion.attitude.rotationMatrix
        // The back-facing optical axis in the reference frame is the
        // transposed attitude applied to (0,0,-1). Roll does not change it.
        let yaw = atan2(-m.m31, -m.m32)
        let pitch = asin(max(-1.0, min(1.0, -m.m33)))
        // The level parts of the device x and y axes let the game tell a turn
        // from tipping the phone over vertical.
        let axes = [m.m11, m.m12, m.m21, m.m22]
        guard yaw.isFinite, pitch.isFinite, axes.allSatisfy(\.isFinite) else { return }
        let values = ([yaw, pitch] + axes).map { "\($0)" }.joined(separator: ",")
        delivering = true
        let token = generation
        webView.evaluateJavaScript("window.ball8Motion?.(\(token),\(values))") { [weak self] _, _ in
            guard let self, self.generation == token else { return }
            self.delivering = false
        }
    }

    #if DEBUG && targetEnvironment(simulator)
    // Simulator only. Exercise the real bundled file and native message handler.
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        let args = ProcessInfo.processInfo.arguments
        guard let index = args.firstIndex(of: "--ball8-smoke"), index + 1 < args.count,
              let run = UUID(uuidString: args[index + 1]) else { return }
        Task { @MainActor in
            let result: String
            do {
                let value = try await webView.callAsyncJavaScript("""
                  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
                  const find = selector => document.querySelector(selector);
                  for(let i=0; i<600 && !find('#home [data-act=start]:enabled'); i++) await wait(50);
                  find('#home [data-act=follow]').click();
                  find('#home [data-act=start]').click();
                  await wait(1500);
                  if(!find('#world canvas')?.getContext('webgl2')) return 'no WebGL 2';
                  if(find('#launch').getBoundingClientRect().width === 0) return 'no launch control';
                  find('#launch').click();
                  await wait(250);
                  if(find('#flippers').hidden) return 'no flippers';
                  find('#left').click();
                  find('[data-act=pause]').click();
                  await wait(400);
                  if(find('#sheetTitle')?.textContent!=='PAUSED') return 'pause failed';
                  find('[data-act=continue]').click();
                  await wait(200);
                  if(find('dialog').open) return 'resume failed';
                  // Exercise restart, then leave Simulator on a stable launch-lane frame.
                  find('#table [data-act=pause]').click();
                  find('dialog [data-act=quit]').click();
                  find('dialog [data-act=home]').click();
                  find('#home [data-act=start]').click();
                  await wait(1000);
                  if(find('#score').textContent!=='000,000' || find('#count').textContent!=='1')
                    return 'restart failed';
                  return find('#launch').getBoundingClientRect().width > 0 ? 'PASS' : 'missing launcher';
                  """, arguments: [:], in: nil, contentWorld: .page)
                let report = value as? String ?? "Missing test result"
                let zoom = report == "PASS" ? try await menuZoomProblem(webView) : nil
                result = zoom ?? (self.receivedPreferences ? report : "Settings did not reach the native bridge")
            } catch {
                result = error.localizedDescription
            }
            let url = URL.cachesDirectory.appending(path: "ball8-\(run.uuidString).txt")
            try? result.write(to: url, atomically: true, encoding: .utf8)
        }
    }

    // Enlarge the pause menu, then check that resuming restores the normal, fixed page.
    private func menuZoomProblem(_ webView: WKWebView) async throws -> String? {
        let scroll = webView.scrollView
        func settles(_ done: () -> Bool) async throws -> Bool {
            for _ in 0..<300 {
                if done() { return true }
                try await Task.sleep(for: .milliseconds(50))
            }
            return done()
        }
        func click(_ selector: String) async throws {
            _ = try await webView.evaluateJavaScript("document.querySelector('\(selector)').click(); 0")
        }
        // Without a finger on the screen, a page update already on its way can undo
        // a zoom set from here. Set it again until it has held for 300 ms.
        func enlarge() async throws -> Bool {
            for _ in 0..<20 {
                if scroll.zoomScale < 1.9 { scroll.setZoomScale(2, animated: false) }
                try await Task.sleep(for: .milliseconds(300))
                if scroll.zoomScale > 1.9 { return true }
            }
            return false
        }
        for _ in 0..<3 {
            scroll.setZoomScale(2, animated: false)
            try await Task.sleep(for: .milliseconds(300))
            if scroll.zoomScale > 1.01 { return "play can be zoomed" }
            try await click("#table [data-act=pause]")
            guard try await settles({ scroll.maximumZoomScale > 1.9 }) else { return "menu cannot be zoomed" }
            guard try await enlarge() else { return "menu zoom does not hold" }
            // WebKit turns scrolling on once its own process has drawn the enlarged page.
            guard try await settles({ scroll.isScrollEnabled }) else {
                return "enlarged menu cannot be panned at zoom \(scroll.zoomScale)"
            }
            try await click("dialog [data-act=continue]")
            guard try await settles({ scroll.zoomScale < 1.01 }) else { return "zoom stayed on after the menu closed" }
            guard try await settles({ !scroll.isScrollEnabled }) else { return "play can be scrolled" }
        }
        return nil
    }
    #endif
}
