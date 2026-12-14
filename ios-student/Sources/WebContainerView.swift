import SwiftUI
import WebKit

struct ContentView: View {
    private let appURL = URL(string: "https://modernlearns.vercel.app")!

    @Environment(\.colorScheme) private var colorScheme
    @State private var estimatedProgress: Double = 0
    @State private var isLoading: Bool = true
    @State private var hasCompletedInitialLoad: Bool = false
    @State private var loadError: String?

    private var accentColor: Color {
        colorScheme == .dark
            ? Color(red: 0.980, green: 0.800, blue: 0.082) // Champagne Gold #FACC15
            : Color(red: 0.035, green: 0.035, blue: 0.043) // Obsidian #09090B
    }

    private var canvasColor: Color {
        colorScheme == .dark
            ? Color(red: 0.020, green: 0.024, blue: 0.031) // CRED Obsidian #050608
            : Color(red: 0.973, green: 0.980, blue: 0.988) // Apple Porcelain #F8FAFC
    }

    var body: some View {
        ZStack(alignment: .top) {
            canvasColor.ignoresSafeArea()

            WebViewContainer(
                url: appURL,
                estimatedProgress: $estimatedProgress,
                isLoading: $isLoading,
                loadError: $loadError
            )
            .ignoresSafeArea(.container, edges: .bottom)

            if isLoading && estimatedProgress < 1.0 {
                ProgressView(value: estimatedProgress)
                    .progressViewStyle(.linear)
                    .tint(accentColor)
                    .transition(.opacity)
            }

            if !hasCompletedInitialLoad && loadError == nil {
                VStack(spacing: 18) {
                    ZStack(alignment: .topTrailing) {
                        RoundedRectangle(cornerRadius: 20, style: .continuous)
                            .fill(
                                LinearGradient(
                                    colors: [
                                        Color(red: 0.15, green: 0.15, blue: 0.17),
                                        Color(red: 0.035, green: 0.035, blue: 0.043)
                                    ],
                                    startPoint: .topLeading,
                                    endPoint: .bottomTrailing
                                )
                            )
                            .frame(width: 68, height: 68)
                            .overlay(
                                RoundedRectangle(cornerRadius: 20, style: .continuous)
                                    .stroke(Color.white.opacity(0.18), lineWidth: 1)
                            )
                            .overlay(
                                Text("ML")
                                    .font(.system(size: 26, weight: .heavy, design: .rounded))
                                    .foregroundStyle(.white)
                            )
                        Circle()
                            .fill(Color(red: 0.980, green: 0.800, blue: 0.082))
                            .frame(width: 10, height: 10)
                            .offset(x: 2, y: -2)
                    }

                    Text("SAIF CLASSES · STUDENT PORTAL")
                        .font(.system(size: 11, weight: .bold))
                        .tracking(1.2)
                        .foregroundStyle(Color(red: 0.443, green: 0.443, blue: 0.478))
                        .padding(.horizontal, 12)
                        .padding(.vertical, 5)
                        .background(.ultraThinMaterial, in: Capsule())

                    Text("Learning,\nReimagined.")
                        .font(.system(size: 38, weight: .heavy))
                        .multilineTextAlignment(.center)
                        .tracking(-1.0)

                    ProgressView()
                        .tint(accentColor)
                        .padding(.top, 4)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(canvasColor.opacity(0.96))
                .transition(.opacity.animation(.easeOut(duration: 0.28)))
            }

            if let error = loadError {
                VStack(spacing: 16) {
                    Image(systemName: "wifi.exclamationmark")
                        .font(.system(size: 42, weight: .semibold))
                        .foregroundStyle(accentColor)
                    Text("Learning, Reimagined.")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(.secondary)
                    Text("Unable to load Modern Learners")
                        .font(.headline)
                    Text(error)
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 24)
                    Button("Retry") {
                        loadError = nil
                        NotificationCenter.default.post(name: .modernLearnersReload, object: nil)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(accentColor)
                    .foregroundStyle(colorScheme == .dark ? Color.black : Color.white)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(.ultraThinMaterial)
            }
        }
        .onChange(of: estimatedProgress) { progress in
            if progress >= 0.72 {
                withAnimation(.easeOut(duration: 0.28)) {
                    hasCompletedInitialLoad = true
                }
            }
        }
        .onChange(of: isLoading) { loading in
            if !loading {
                withAnimation(.easeOut(duration: 0.28)) {
                    hasCompletedInitialLoad = true
                }
            }
        }
    }
}

private extension Notification.Name {
    static let modernLearnersReload = Notification.Name("modernLearnersReload")
}

struct WebViewContainer: UIViewRepresentable {
    let url: URL
    @Binding var estimatedProgress: Double
    @Binding var isLoading: Bool
    @Binding var loadError: String?

    func makeCoordinator() -> Coordinator {
        Coordinator(self)
    }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.websiteDataStore = .default()

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator
        webView.allowsBackForwardNavigationGestures = true
        webView.scrollView.bounces = true

        let refreshControl = UIRefreshControl()
        refreshControl.addTarget(
            context.coordinator,
            action: #selector(Coordinator.handleRefresh(_:)),
            for: .valueChanged
        )
        webView.scrollView.refreshControl = refreshControl

        context.coordinator.observe(webView: webView)
        webView.load(URLRequest(url: url))
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        private let parent: WebViewContainer
        private weak var webView: WKWebView?
        private var progressObservation: NSKeyValueObservation?
        private var loadingObservation: NSKeyValueObservation?
        private var reloadObserver: NSObjectProtocol?

        private let externalSchemes: Set<String> = [
            "upi", "tez", "gpay", "phonepe", "paytmmp", "tel", "mailto"
        ]

        init(_ parent: WebViewContainer) {
            self.parent = parent
            super.init()
            reloadObserver = NotificationCenter.default.addObserver(
                forName: .modernLearnersReload,
                object: nil,
                queue: .main
            ) { [weak self] _ in
                guard let self, let webView = self.webView else { return }
                if webView.url != nil {
                    webView.reload()
                } else {
                    webView.load(URLRequest(url: self.parent.url))
                }
            }
        }

        deinit {
            if let reloadObserver {
                NotificationCenter.default.removeObserver(reloadObserver)
            }
        }

        func observe(webView: WKWebView) {
            self.webView = webView
            progressObservation = webView.observe(\.estimatedProgress, options: [.new]) { [weak self] view, _ in
                DispatchQueue.main.async {
                    self?.parent.estimatedProgress = view.estimatedProgress
                }
            }
            loadingObservation = webView.observe(\.isLoading, options: [.new]) { [weak self] view, _ in
                DispatchQueue.main.async {
                    self?.parent.isLoading = view.isLoading
                    if !view.isLoading {
                        view.scrollView.refreshControl?.endRefreshing()
                    }
                }
            }
        }

        @objc func handleRefresh(_ sender: UIRefreshControl) {
            webView?.reload()
        }

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction,
            decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
        ) {
            guard let targetURL = navigationAction.request.url else {
                decisionHandler(.allow)
                return
            }

            if let scheme = targetURL.scheme?.lowercased(), externalSchemes.contains(scheme) {
                UIApplication.shared.open(targetURL, options: [:], completionHandler: nil)
                decisionHandler(.cancel)
                return
            }

            decisionHandler(.allow)
        }

        func webView(
            _ webView: WKWebView,
            createWebViewWith configuration: WKWebViewConfiguration,
            for navigationAction: WKNavigationAction,
            windowFeatures: WKWindowFeatures
        ) -> WKWebView? {
            if navigationAction.targetFrame == nil, let targetURL = navigationAction.request.url {
                if let scheme = targetURL.scheme?.lowercased(), externalSchemes.contains(scheme) {
                    UIApplication.shared.open(targetURL, options: [:], completionHandler: nil)
                } else {
                    webView.load(URLRequest(url: targetURL))
                }
            }
            return nil
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            let nsError = error as NSError
            if nsError.code == NSURLErrorCancelled { return }
            DispatchQueue.main.async {
                self.parent.loadError = error.localizedDescription
            }
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            let nsError = error as NSError
            if nsError.code == NSURLErrorCancelled { return }
            DispatchQueue.main.async {
                self.parent.loadError = error.localizedDescription
            }
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            DispatchQueue.main.async {
                self.parent.loadError = nil
            }
        }
    }
}
