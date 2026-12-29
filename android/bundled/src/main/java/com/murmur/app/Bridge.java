package com.murmur.app;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.net.Uri;
import android.os.Build;
import android.os.CancellationSignal;
import android.os.Environment;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;

import androidx.core.app.NotificationManagerCompat;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;

/** What the pages may ask the phone for, as window.MurMurNative. Only our own pages ever load in this view. */
final class Bridge {
    private static final long MAX_SHARE = 40L << 20;
    private final MainActivity app;
    private String sharedText;
    private final List<Uri> sharedFiles = new ArrayList<>();
    private int skipped;
    private boolean waiting;

    Bridge(MainActivity app) {
        this.app = app;
    }

    // ── Notifications ────────────────────────────────────────────────────────
    @JavascriptInterface
    public boolean pushAllowed() {
        return NotificationManagerCompat.from(app).areNotificationsEnabled();
    }

    @JavascriptInterface
    public void pushAsk() {
        app.runOnUiThread(app::askNotifications);
    }

    @JavascriptInterface
    public String pushInfo() throws Exception {
        return new JSONObject().put("endpoint", WebPush.HOST + WebPush.topic(app) + "?up=1")
                .put("keys", new JSONObject().put("p256dh", WebPush.publicKey(app)).put("auth", WebPush.secret(app))).toString();
    }

    @JavascriptInterface
    public void pushStart(String token) {
        WebPush.store(app).edit().putBoolean("on", true).putString("token", token).commit();
        PushService.start(app);
    }

    @JavascriptInterface
    public boolean pushOn() {
        return PushService.wanted(app) && pushAllowed();
    }

    @JavascriptInterface
    public void pushStop() {
        PushService.stop(app);
        WebPush.forget(app);
        NotificationManagerCompat.from(app).cancelAll();
    }

    @JavascriptInterface
    public void pushPrefs(String json) {
        WebPush.store(app).edit().putString("prefs", json).apply();
    }

    @JavascriptInterface
    public void notify(String json) throws JSONException {
        JSONObject o = new JSONObject(json);
        new Thread(() -> Notes.message(app, o.optString("chat"), o.optString("title"), o.optString("body"), o.optString("icon"),
                o.optString("url", "/dashboard"), false, true, System.currentTimeMillis())).start();
    }

    @JavascriptInterface
    public void clear(String chat) {
        Notes.clear(app, chat);
    }

    @JavascriptInterface
    public void ring(String json) throws JSONException {
        JSONObject o = new JSONObject(json);
        new Thread(() -> Notes.ring(app, o.optString("callId"), o.optString("title"), "", o.optString("name"), o.optString("icon"), 45_000)).start();
    }

    @JavascriptInterface
    public boolean isRinging() {
        return Notes.ringing();
    }

    @JavascriptInterface
    public void stopRinging() {
        Notes.stopRinging(app, null);
    }

    @JavascriptInterface
    public void inCall(boolean on, String name, boolean video) {
        if (on) CallService.start(app, name, video);
        else CallService.stop(app);
    }

    // ── Screen ───────────────────────────────────────────────────────────────
    @JavascriptInterface
    public void secure(boolean on) {
        app.runOnUiThread(() -> {
            if (on) app.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            else app.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
        });
    }

    @JavascriptInterface
    public boolean canUnlock() {
        if (Build.VERSION.SDK_INT < 29) return false;
        BiometricManager m = app.getSystemService(BiometricManager.class);
        return (Build.VERSION.SDK_INT >= 30 ? m.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK) : m.canAuthenticate()) == BiometricManager.BIOMETRIC_SUCCESS;
    }

    @JavascriptInterface
    public void unlock() {
        if (!canUnlock()) return;
        app.runOnUiThread(() -> new BiometricPrompt.Builder(app).setTitle("Unlock MurMur")
                .setNegativeButton("Use PIN", app.getMainExecutor(), (d, w) -> { })
                .build().authenticate(new CancellationSignal(), app.getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult r) {
                        app.js("window.__murmurUnlocked && window.__murmurUnlocked(true)");
                    }
                }));
    }

    // ── Files ────────────────────────────────────────────────────────────────
    @JavascriptInterface
    public boolean saveFile(String data, String name, String type) {
        String safe = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_");
        byte[] bytes = Base64.decode(data, Base64.DEFAULT);
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                ContentResolver r = app.getContentResolver();
                boolean image = type.startsWith("image/"), video = type.startsWith("video/");
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, safe);
                v.put(MediaStore.MediaColumns.MIME_TYPE, type);
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, (image ? Environment.DIRECTORY_PICTURES : video ? Environment.DIRECTORY_MOVIES : Environment.DIRECTORY_DOWNLOADS) + "/MurMur");
                Uri to = r.insert(image ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI : video ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                try (OutputStream out = r.openOutputStream(to)) {
                    out.write(bytes);
                }
                return true;
            }
            if (app.checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                app.runOnUiThread(() -> app.requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, 1));
                return false;
            }
            File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "MurMur");
            dir.mkdirs();
            try (OutputStream out = new FileOutputStream(new File(dir, System.currentTimeMillis() + "-" + safe))) {
                out.write(bytes);
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    // ── Shared in from another app ───────────────────────────────────────────
    synchronized boolean take(Intent i) {
        boolean many = Intent.ACTION_SEND_MULTIPLE.equals(i.getAction());
        if (!many && !Intent.ACTION_SEND.equals(i.getAction())) return false;
        sharedFiles.clear();
        skipped = 0;
        sharedText = i.getStringExtra(Intent.EXTRA_TEXT);
        List<Uri> from = new ArrayList<>();
        if (many) {
            List<Uri> all = i.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (all != null) from.addAll(all);
        } else {
            Uri one = i.getParcelableExtra(Intent.EXTRA_STREAM);
            if (one != null) from.add(one);
        }
        for (Uri u : from) {
            // Only what other apps hand over; never a path into our own storage
            if (u != null && "content".equals(u.getScheme()) && sharedFiles.size() < 30 && size(u) <= MAX_SHARE) sharedFiles.add(u);
            else skipped++;
        }
        waiting = true;
        return true;
    }

    private long size(Uri u) {
        try (Cursor q = app.getContentResolver().query(u, new String[]{OpenableColumns.SIZE}, null, null, null)) {
            return q != null && q.moveToFirst() ? q.getLong(0) : 0;
        } catch (RuntimeException e) {
            return Long.MAX_VALUE;
        }
    }

    @JavascriptInterface
    public synchronized String takeShared() throws JSONException {
        if (!waiting) return null;
        waiting = false;
        return new JSONObject().put("text", sharedText).put("files", sharedFiles.size()).put("skipped", skipped).toString();
    }

    @JavascriptInterface
    public String readShared(int i) {
        Uri u;
        synchronized (this) {
            if (i < 0 || i >= sharedFiles.size()) return null;
            u = sharedFiles.get(i);
        }
        ContentResolver r = app.getContentResolver();
        try (InputStream in = r.openInputStream(u); Cursor q = r.query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            ByteArrayOutputStream all = new ByteArrayOutputStream();
            byte[] part = new byte[65536];
            for (int n; (n = in.read(part)) > 0; ) {
                all.write(part, 0, n);
                if (all.size() > MAX_SHARE) return null;
            }
            String type = r.getType(u);
            return new JSONObject().put("name", q != null && q.moveToFirst() && q.getString(0) != null ? q.getString(0) : "file")
                    .put("type", type == null ? "application/octet-stream" : type)
                    .put("data", Base64.encodeToString(all.toByteArray(), Base64.NO_WRAP)).toString();
        } catch (Exception | OutOfMemoryError e) {
            return null;
        }
    }

    // ── Battery: without this, phones pause the connection when the screen is off ──
    static void askBattery(MainActivity app) {
        PowerManager p = app.getSystemService(PowerManager.class);
        if (p.isIgnoringBatteryOptimizations(app.getPackageName())) return;
        try {
            app.startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + app.getPackageName())));
        } catch (RuntimeException ignored) {
            // This phone has no such screen.
        }
    }
}
