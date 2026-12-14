package com.modernlearners.webapp

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.CookieManager
import android.webkit.DownloadListener
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.Canvas
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.WifiOff
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.FileProvider
import androidx.core.view.WindowCompat
import java.io.File

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }
        setContent {
            WebAppShell()
        }
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun WebAppShell() {
    val context = LocalContext.current
    var webViewRef by remember { mutableStateOf<WebView?>(null) }
    var progress by remember { mutableIntStateOf(0) }
    var firstLoadDone by remember { mutableStateOf(false) }
    var loadError by remember { mutableStateOf<String?>(null) }

    var pendingFileCallback by remember { mutableStateOf<ValueCallback<Array<Uri>>?>(null) }
    var pendingCameraUri by remember { mutableStateOf<Uri?>(null) }

    val fileChooserLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val cb = pendingFileCallback
        pendingFileCallback = null
        if (cb == null) return@rememberLauncherForActivityResult

        val clipData = result.data?.clipData
        val dataUri = result.data?.data
        val cameraUri = pendingCameraUri
        pendingCameraUri = null

        val uris = when {
            result.resultCode != android.app.Activity.RESULT_OK -> null
            clipData != null -> Array(clipData.itemCount) { i -> clipData.getItemAt(i).uri }
            dataUri != null -> arrayOf(dataUri)
            cameraUri != null -> arrayOf(cameraUri)
            else -> null
        }
        cb.onReceiveValue(uris)
    }

    BackHandler(enabled = webViewRef?.canGoBack() == true) {
        webViewRef?.goBack()
    }

    val externalSchemes = remember {
        setOf("upi", "tez", "gpay", "phonepe", "paytmmp", "whatsapp", "tel", "mailto", "intent")
    }

    fun launchExternalUri(uri: Uri) {
        runCatching {
            val intent = if (uri.scheme.equals("intent", ignoreCase = true)) {
                Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME)
            } else {
                Intent(Intent.ACTION_VIEW, uri)
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF050608))
            .statusBarsPadding()
            .navigationBarsPadding()
            .imePadding()
    ) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { ctx ->
                WebView(ctx).apply {
                    webViewRef = this
                    setBackgroundColor(android.graphics.Color.parseColor("#050608"))

                    CookieManager.getInstance().setAcceptCookie(true)
                    CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)

                    settings.apply {
                        javaScriptEnabled = true
                        domStorageEnabled = true
                        databaseEnabled = true
                        allowFileAccess = true
                        allowContentAccess = true
                        mediaPlaybackRequiresUserGesture = false
                        useWideViewPort = true
                        loadWithOverviewMode = true
                        setSupportZoom(true)
                        builtInZoomControls = true
                        displayZoomControls = false
                        cacheMode = WebSettings.LOAD_DEFAULT
                    }

                    setDownloadListener(DownloadListener { url, _, _, _, _ ->
                        runCatching {
                            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                        }
                    })

                    webChromeClient = object : WebChromeClient() {
                        override fun onProgressChanged(view: WebView?, newProgress: Int) {
                            progress = newProgress
                            if (newProgress >= 85) firstLoadDone = true
                        }

                        override fun onShowFileChooser(
                            webView: WebView?,
                            filePathCallback: ValueCallback<Array<Uri>>?,
                            fileChooserParams: FileChooserParams?
                        ): Boolean {
                            pendingFileCallback?.onReceiveValue(null)
                            pendingFileCallback = filePathCallback

                            val cameraDir = File(ctx.cacheDir, "camera").apply { mkdirs() }
                            val photoFile = File.createTempFile("ml_capture_", ".jpg", cameraDir)
                            val captureUri = FileProvider.getUriForFile(
                                ctx,
                                "${ctx.packageName}.fileprovider",
                                photoFile
                            )
                            pendingCameraUri = captureUri

                            val cameraIntent = Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE).apply {
                                putExtra(android.provider.MediaStore.EXTRA_OUTPUT, captureUri)
                            }
                            val contentIntent = fileChooserParams?.createIntent()
                                ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                                    addCategory(Intent.CATEGORY_OPENABLE)
                                    type = "*/*"
                                }
                            val chooser = Intent(Intent.ACTION_CHOOSER).apply {
                                putExtra(Intent.EXTRA_INTENT, contentIntent)
                                putExtra(Intent.EXTRA_TITLE, "Select file or capture photo")
                                putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(cameraIntent))
                            }
                            fileChooserLauncher.launch(chooser)
                            return true
                        }
                    }

                    webViewClient = object : WebViewClient() {
                        override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                            val url = request?.url ?: return false
                            val scheme = url.scheme?.lowercase().orEmpty()
                            val host = url.host?.lowercase().orEmpty()
                            if (scheme in externalSchemes || host == "wa.me" || host == "api.whatsapp.com") {
                                launchExternalUri(url)
                                return true
                            }
                            return false
                        }

                        override fun onPageFinished(view: WebView?, url: String?) {
                            firstLoadDone = true
                            CookieManager.getInstance().flush()
                        }

                        override fun onReceivedError(
                            view: WebView?,
                            request: WebResourceRequest?,
                            error: WebResourceError?
                        ) {
                            if (request?.isForMainFrame == true) {
                                loadError = error?.description?.toString() ?: "Unable to connect to Mindora."
                            }
                        }
                    }

                    loadUrl(BuildConfig.WEBAPP_URL)
                }
            }
        )

        if (!firstLoadDone && progress in 1..99 && loadError == null) {
            LinearProgressIndicator(
                progress = { progress / 100f },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(3.dp)
                    .align(Alignment.TopCenter),
                color = Color(0xFFD9BC85),
                trackColor = Color(0x33D9BC85)
            )
        }

        AnimatedVisibility(
            visible = !firstLoadDone && loadError == null,
            exit = slideOutVertically(
                animationSpec = tween(durationMillis = 680),
                targetOffsetY = { it }
            ) + fadeOut(tween(420)),
            modifier = Modifier.fillMaxSize()
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(0xFFD9BC85))
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(bottom = 42.dp)
                        .clip(RoundedCornerShape(bottomStart = 40.dp, bottomEnd = 40.dp))
                        .background(Color(0xFF08080A)),
                    contentAlignment = Alignment.Center
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        modifier = Modifier.padding(28.dp)
                    ) {
                        Canvas(modifier = Modifier.size(72.dp)) {
                            val sx = size.width / 64f
                            val sy = size.height / 64f
                            val strokeW = 6.2f * minOf(sx, sy)
                            drawPath(
                                Path().apply {
                                    moveTo(30f * sx, 10f * sy)
                                    cubicTo(18.5f * sx, 9.2f * sy, 10f * sx, 17.5f * sy, 11.2f * sx, 28.5f * sy)
                                    cubicTo(12.1f * sx, 36.2f * sy, 20.6f * sx, 39.2f * sy, 28.2f * sx, 44.8f * sy)
                                },
                                color = Color(0xFFF4F0E8),
                                style = Stroke(width = strokeW, cap = StrokeCap.Round)
                            )
                            drawPath(
                                Path().apply {
                                    moveTo(25.5f * sx, 24.5f * sy)
                                    cubicTo(31.5f * sx, 14f * sy, 40f * sx, 9.5f * sy, 48.2f * sx, 12.8f * sy)
                                    cubicTo(55.4f * sx, 15.8f * sy, 55.8f * sx, 25.5f * sy, 52f * sx, 31.8f * sy)
                                },
                                color = Color(0xFFD9BC85),
                                style = Stroke(width = strokeW, cap = StrokeCap.Round)
                            )
                            drawPath(
                                Path().apply {
                                    moveTo(34f * sx, 19.2f * sy)
                                    cubicTo(41.6f * sx, 24.8f * sy, 50.1f * sx, 27.8f * sy, 51.2f * sx, 35.5f * sy)
                                    cubicTo(52.6f * sx, 46.5f * sy, 44.1f * sx, 54.8f * sy, 32.8f * sx, 54f * sy)
                                },
                                color = Color(0xFFF4F0E8),
                                style = Stroke(width = strokeW, cap = StrokeCap.Round)
                            )
                            drawPath(
                                Path().apply {
                                    moveTo(12f * sx, 32.2f * sy)
                                    cubicTo(8.2f * sx, 38.5f * sy, 8.6f * sx, 48.2f * sy, 15.8f * sx, 51.2f * sy)
                                    cubicTo(24f * sx, 54.5f * sy, 32.5f * sx, 50f * sy, 38.5f * sx, 39.5f * sy)
                                },
                                color = Color(0xFFD9BC85),
                                style = Stroke(width = strokeW, cap = StrokeCap.Round)
                            )
                            drawCircle(Color(0xFFE2BA64), radius = 3.2f * minOf(sx, sy), center = Offset(48.5f * sx, 14f * sy))
                        }
                        Spacer(Modifier.height(16.dp))
                        Text(
                            text = "MINDORA",
                            color = Color(0xFFD9BC85),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.ExtraBold,
                            letterSpacing = 3.sp
                        )
                        Spacer(Modifier.height(8.dp))
                        Text(
                            text = buildAnnotatedString {
                                append("Learning,\n")
                                withStyle(
                                    SpanStyle(
                                        color = Color(0xFFD9BC85),
                                        fontFamily = FontFamily.Serif,
                                        fontStyle = FontStyle.Italic
                                    )
                                ) {
                                    append("Reimagined.")
                                }
                            },
                            color = Color(0xFFF4F0E8),
                            fontSize = 34.sp,
                            lineHeight = 38.sp,
                            fontWeight = FontWeight.ExtraBold,
                            textAlign = TextAlign.Center
                        )
                        Spacer(Modifier.height(22.dp))
                        CircularProgressIndicator(
                            color = Color(0xFFD9BC85),
                            strokeWidth = 2.5.dp,
                            modifier = Modifier.size(28.dp)
                        )
                    }
                }
                Text(
                    text = "MINDORA · ICSE CLASSES 6–10",
                    color = Color(0xFF101114),
                    fontSize = 10.sp,
                    fontWeight = FontWeight.ExtraBold,
                    letterSpacing = 1.6.sp,
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .padding(bottom = 14.dp)
                )
            }
        }

        if (loadError != null) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(0xF5101114)),
                contentAlignment = Alignment.Center
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.padding(28.dp)
                ) {
                    Icon(Icons.Rounded.WifiOff, contentDescription = null, tint = Color(0xFFD9BC85), modifier = Modifier.size(44.dp))
                    Spacer(Modifier.height(12.dp))
                    Text("Connection Interrupted", color = Color(0xFFF4F0E8), fontWeight = FontWeight.Bold, fontSize = 18.sp)
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = loadError ?: "Check your internet connection and retry.",
                        color = Color(0xFFA5A3A1),
                        fontSize = 13.sp,
                        textAlign = TextAlign.Center
                    )
                    Spacer(Modifier.height(18.dp))
                    Button(
                        onClick = {
                            loadError = null
                            webViewRef?.reload()
                        },
                        shape = RoundedCornerShape(999.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color(0xFFD9BC85),
                            contentColor = Color(0xFF101114)
                        )
                    ) {
                        Icon(Icons.Rounded.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(8.dp))
                        Text("Retry", fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}
