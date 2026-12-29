package com.murmur.app;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.graphics.Color;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.browser.customtabs.CustomTabsIntent;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Shows the web app packed in assets/www, under the real site's address. */
public class MainActivity extends ComponentActivity {
    private static final int NIGHT = Color.parseColor("#0A0913");
    private static final Map<String, String> TYPES = new HashMap<>();
    static {
        TYPES.put("html", "text/html");
        TYPES.put("js", "text/javascript");
        TYPES.put("css", "text/css");
        TYPES.put("json", "application/json");
        TYPES.put("webmanifest", "application/manifest+json");
        TYPES.put("png", "image/png");
        TYPES.put("jpg", "image/jpeg");
        TYPES.put("svg", "image/svg+xml");
        TYPES.put("ico", "image/x-icon");
        TYPES.put("woff2", "font/woff2");
    }

    /** On screen right now: the pages show what arrives, not the notification bar. */
    static volatile boolean visible;

    private WebView web;
    private Bridge bridge;
    private ValueCallback<Uri[]> pendingFiles;
    private Runnable afterPermissions;

    private final ActivityResultLauncher<Intent> pickFile = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(), result -> {
                if (pendingFiles == null) return;
                pendingFiles.onReceiveValue(
                        WebChromeClient.FileChooserParams.parseResult(result.getResultCode(), result.getData()));
                pendingFiles = null;
            });

    private final ActivityResultLauncher<String[]> askPermissions = registerForActivityResult(
            new ActivityResultContracts.RequestMultiplePermissions(), granted -> {
                Runnable next = afterPermissions;
                afterPermissions = null;
                if (next != null) next.run();
            });

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);

        // The site's own service worker must never load here: it would cache and show the
        // deployed (older) pages instead of the packed ones.
        ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
                return notFound();
            }
        });
        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true);

        web = new WebView(this);
        web.setBackgroundColor(NIGHT);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // ringtone and the other person's voice
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        bridge = new Bridge(this);
        web.addJavascriptInterface(bridge, "MurMurNative");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Chrome());
        web.setDownloadListener((url, agent, disposition, type, length) -> openOutside(Uri.parse(url)));

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(NIGHT);
        root.addView(web);
        setContentView(root);

        // Keep the page clear of the status bar, navigation bar and keyboard.
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), root);
        bars.setAppearanceLightStatusBars(false);
        bars.setAppearanceLightNavigationBars(false);
        ViewCompat.setOnApplyWindowInsetsListener(root, (View v, WindowInsetsCompat insets) -> {
            Insets i = insets.getInsets(WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsetsCompat.CONSUMED;
        });

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (web.canGoBack()) web.goBack();
                else moveTaskToBack(true);
            }
        });

        Notes.channels(this);
        shortcuts();
        Uri link = siteLink(getIntent());
        if (state != null && web.restoreState(state) != null) return;
        bridge.take(getIntent());
        web.loadUrl(link != null ? link.toString() : BuildConfig.SITE_ORIGIN + "/");
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (bridge.take(intent)) {
            js("window.dispatchEvent(new Event('murmur-native-share'))");
            return;
        }
        Uri link = siteLink(intent);
        if (link == null) return;
        // From a notification: go there without starting the app over
        if (intent.hasExtra("path")) {
            String path = org.json.JSONObject.quote(intent.getStringExtra("path"));
            web.evaluateJavascript("Boolean(window.__murmurOpen && (window.__murmurOpen(" + path + "), true))",
                    done -> { if (!"true".equals(done)) web.loadUrl(link.toString()); });
            return;
        }
        // The app reads a returned sign-in only when the page starts, and a change after
        // "#" alone does not restart it, so make the address different.
        web.loadUrl(link.buildUpon()
                .appendQueryParameter("opened", String.valueOf(System.currentTimeMillis())).build().toString());
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onStart() {
        super.onStart();
        visible = true;
        Notes.stopRinging(this, null); // the call screen in the app takes over
        Notes.clearMissed(this);
        if (PushService.wanted(this)) PushService.start(this);
    }

    @Override
    protected void onStop() {
        visible = false;
        super.onStop();
    }

    void js(String code) {
        runOnUiThread(() -> web.evaluateJavascript(code, null));
    }

    void askNotifications() {
        Runnable then = () -> {
            if (!NotificationManagerCompat.from(this).areNotificationsEnabled()) return;
            js("window.dispatchEvent(new Event('murmur-push-allowed'))");
            Bridge.askBattery(this);
        };
        if (Build.VERSION.SDK_INT < 33) then.run();
        else withPermissions(Collections.singletonList(Manifest.permission.POST_NOTIFICATIONS), then);
    }

    /** Holding the app's icon. */
    private void shortcuts() {
        if (Build.VERSION.SDK_INT < 25) return;
        String[][] all = {{"calls", "Calls"}, {"discover", "Find people"}, {"settings", "Settings"}};
        List<ShortcutInfo> list = new ArrayList<>();
        for (String[] s : all) {
            list.add(new ShortcutInfo.Builder(this, s[0]).setShortLabel(s[1])
                    .setIcon(Icon.createWithResource(this, R.mipmap.ic_launcher))
                    .setIntent(new Intent(this, MainActivity.class).setAction("open").putExtra("path", "/dashboard/" + s[0])).build());
        }
        getSystemService(ShortcutManager.class).setDynamicShortcuts(list);
    }

    @Override
    protected void onDestroy() {
        CallService.stop(this);
        web.destroy();
        super.onDestroy();
    }

    private static Uri siteLink(Intent intent) {
        String path = intent == null ? null : intent.getStringExtra("path");
        // Other apps can start this screen too, so a path must stay on our own site
        if (path != null) return path.isEmpty() || path.startsWith("/dashboard") ? Uri.parse(BuildConfig.SITE_ORIGIN + (path.isEmpty() ? "/dashboard" : path)) : null;
        Uri uri = intent == null ? null : intent.getData();
        return uri != null && isSite(uri) ? uri : null;
    }

    private static boolean isSite(Uri uri) {
        return BuildConfig.SITE_ORIGIN.equals(uri.getScheme() + "://" + uri.getAuthority());
    }

    private void openOutside(Uri uri) {
        String scheme = uri.getScheme();
        if (!"https".equals(scheme) && !"http".equals(scheme) && !"mailto".equals(scheme) && !"tel".equals(scheme)) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException ignored) {
            // Nothing on this phone opens it.
        }
    }

    private static WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private class Pages extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (!isSite(uri)) return null; // the server, pictures, fonts: straight from the internet
            String path = uri.getPath() == null ? "/" : uri.getPath();
            String name = path.substring(path.lastIndexOf('/') + 1);
            int dot = name.lastIndexOf('.');
            boolean isPage = dot < 0; // /dashboard, /login…: the app draws these itself
            String type = isPage ? "text/html" : TYPES.get(name.substring(dot + 1).toLowerCase());
            try {
                InputStream file = getAssets().open("www" + (isPage ? "/index.html" : path));
                return new WebResourceResponse(type == null ? "application/octet-stream" : type,
                        type != null && type.startsWith("image/") ? null : "utf-8", 200, "OK",
                        Collections.singletonMap("Cache-Control", "no-cache"), file);
            } catch (IOException missing) {
                return notFound();
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (isSite(uri)) return false;
            if (!request.isForMainFrame()) return false;
            // Google refuses to sign people in inside an app's own web view.
            if (uri.toString().startsWith(BuildConfig.API_ORIGIN + "/")) {
                try {
                    new CustomTabsIntent.Builder().build().launchUrl(MainActivity.this, uri);
                } catch (ActivityNotFoundException e) {
                    openOutside(uri);
                }
            } else {
                openOutside(uri);
            }
            return true;
        }
    }

    private class Chrome extends WebChromeClient {
        @Override
        public void onPermissionRequest(PermissionRequest request) {
            runOnUiThread(() -> {
                String origin = request.getOrigin().toString().replaceAll("/$", "");
                if (!BuildConfig.SITE_ORIGIN.equals(origin)) {
                    request.deny();
                    return;
                }
                List<String> needed = new ArrayList<>();
                for (String r : request.getResources()) {
                    if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) needed.add(Manifest.permission.RECORD_AUDIO);
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) needed.add(Manifest.permission.CAMERA);
                }
                withPermissions(needed, () -> {
                    if (!needed.isEmpty() && allGranted(needed)) request.grant(request.getResources());
                    else request.deny();
                });
            });
        }

        @Override
        public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
            boolean ours = BuildConfig.SITE_ORIGIN.equals(origin.replaceAll("/$", ""));
            List<String> needed = Arrays.asList(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION);
            if (!ours) callback.invoke(origin, false, false);
            else withPermissions(needed, () -> callback.invoke(origin, allGranted(needed.subList(0, 1)), false));
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (pendingFiles != null) pendingFiles.onReceiveValue(null);
            pendingFiles = callback;
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
            List<String> types = new ArrayList<>();
            for (String group : params.getAcceptTypes()) {
                for (String t : group.split(",")) if (t.contains("/")) types.add(t.trim());
            }
            if (!types.isEmpty()) pick.putExtra(Intent.EXTRA_MIME_TYPES, types.toArray(new String[0]));
            try {
                pickFile.launch(pick);
            } catch (ActivityNotFoundException e) {
                pendingFiles = null;
                return false;
            }
            return true;
        }
    }

    private boolean allGranted(List<String> permissions) {
        for (String p : permissions) {
            if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) return false;
        }
        return true;
    }

    private void withPermissions(List<String> permissions, Runnable next) {
        if (allGranted(permissions)) {
            next.run();
            return;
        }
        afterPermissions = next;
        askPermissions.launch(permissions.toArray(new String[0]));
    }
}
