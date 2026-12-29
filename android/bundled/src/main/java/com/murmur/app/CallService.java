package com.murmur.app;

import android.Manifest;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

/** While you're on a call: lets the microphone and camera go on when you switch to another app. */
public class CallService extends Service {
    static void start(Context c, String name, boolean video) {
        if (c.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) return;
        try {
            ContextCompat.startForegroundService(c, new Intent(c, CallService.class).putExtra("name", name).putExtra("video", video));
        } catch (RuntimeException ignored) {
            // The call itself still works while the app is open.
        }
    }

    static void stop(Context c) {
        c.stopService(new Intent(c, CallService.class));
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int id) {
        int type = 0;
        if (Build.VERSION.SDK_INT >= 30) {
            type = ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
            if (intent != null && intent.getBooleanExtra("video", false)
                    && checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) type |= ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA;
        }
        try {
            ServiceCompat.startForeground(this, Notes.ONGOING_ID, Notes.ongoing(this, intent == null ? "MurMur" : intent.getStringExtra("name")), type);
        } catch (RuntimeException e) {
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent root) {
        stopSelf(); // the app was swiped away, and the call with it
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
