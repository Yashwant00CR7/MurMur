package com.murmur.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Base64;
import android.util.Log;

import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Keeps one quiet connection open, so messages and calls arrive while MurMur is closed. */
public class PushService extends Service {
    private static final String TAG = "MurMurPush";
    private final Object nap = new Object();
    private volatile boolean running;
    private volatile HttpURLConnection line;
    private volatile long heard; // when the connection last said anything
    private Thread worker;
    private ConnectivityManager.NetworkCallback network;

    static boolean wanted(Context c) {
        return WebPush.store(c).getBoolean("on", false);
    }

    static void start(Context c) {
        try {
            ContextCompat.startForegroundService(c, new Intent(c, PushService.class));
        } catch (RuntimeException e) {
            Log.w(TAG, "can't start now", e); // Android allows it again when the app is opened
        }
    }

    private static PendingIntent check(Context c) {
        return PendingIntent.getBroadcast(c, 1, new Intent(c, Receiver.class).setAction(Receiver.CHECK), PendingIntent.FLAG_IMMUTABLE);
    }

    static void stop(Context c) {
        c.getSystemService(AlarmManager.class).cancel(check(c));
        c.stopService(new Intent(c, PushService.class));
    }

    @Override
    public void onCreate() {
        super.onCreate();
        // If the phone stops us anyway, look again every quarter of an hour
        getSystemService(AlarmManager.class).setInexactRepeating(AlarmManager.ELAPSED_REALTIME_WAKEUP,
                SystemClock.elapsedRealtime() + AlarmManager.INTERVAL_FIFTEEN_MINUTES, AlarmManager.INTERVAL_FIFTEEN_MINUTES, check(this));
        network = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(Network n) {
                wake(false);
            }
        };
        getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(network);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int id) {
        ServiceCompat.startForeground(this, Notes.SERVICE_ID, Notes.service(this),
                Build.VERSION.SDK_INT >= 34 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE : 0);
        if (!wanted(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (worker == null || !worker.isAlive()) {
            running = true;
            worker = new Thread(this::listen, "murmur-push");
            worker.start();
        } else if (SystemClock.elapsedRealtime() - heard > 150_000) {
            wake(true);
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        running = false;
        wake(true);
        getSystemService(ConnectivityManager.class).unregisterNetworkCallback(network);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void wake(boolean hangUp) {
        synchronized (nap) {
            nap.notifyAll();
        }
        HttpURLConnection open = line;
        if (hangUp && open != null) new Thread(open::disconnect).start();
    }

    private void listen() {
        int fails = 0;
        while (running) {
            long began = SystemClock.elapsedRealtime();
            try {
                String last = WebPush.store(this).getString("last", null);
                URL url = new URL(WebPush.HOST + WebPush.topic(this) + "/json" + (last == null ? "" : "?since=" + last));
                HttpURLConnection c = (HttpURLConnection) url.openConnection();
                line = c;
                c.setConnectTimeout(20_000);
                c.setReadTimeout(120_000); // it says "still here" every 45 seconds
                c.setRequestProperty("User-Agent", "Android");
                if (c.getResponseCode() == 200) {
                    BufferedReader in = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8));
                    for (String row; running && (row = in.readLine()) != null; ) {
                        heard = SystemClock.elapsedRealtime();
                        fails = 0;
                        if (!row.isEmpty()) take(new JSONObject(row));
                    }
                }
            } catch (Exception e) {
                Log.i(TAG, "connection closed: " + e.getClass().getSimpleName());
            } finally {
                if (line != null) line.disconnect();
                line = null;
            }
            if (!running) return;
            if (SystemClock.elapsedRealtime() - began > 60_000) fails = 0;
            long pause = Math.min(300_000L, 3_000L << Math.min(fails++, 7));
            synchronized (nap) {
                try {
                    nap.wait(pause);
                } catch (InterruptedException e) {
                    return;
                }
            }
        }
    }

    private void take(JSONObject event) {
        if (!"message".equals(event.optString("event"))) return;
        PowerManager.WakeLock awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "murmur:push");
        awake.acquire(20_000);
        try {
            WebPush.store(this).edit().putString("last", event.getString("id")).commit();
            String body = event.optString("message");
            byte[] sealed = "base64".equals(event.optString("encoding")) ? Base64.decode(body, Base64.DEFAULT) : body.getBytes(StandardCharsets.UTF_8);
            Notes.arrived(this, new JSONObject(WebPush.open(this, sealed)), event.optLong("time") * 1000);
        } catch (Exception e) {
            Log.w(TAG, "couldn't open a notification", e); // somebody else's message to this address: ignore it
        } finally {
            if (awake.isHeld()) awake.release();
        }
    }
}
