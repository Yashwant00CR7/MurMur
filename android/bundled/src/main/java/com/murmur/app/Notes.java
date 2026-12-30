package com.murmur.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Shader;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.Person;
import androidx.core.app.RemoteInput;
import androidx.core.graphics.drawable.IconCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** Everything MurMur puts in the notification bar. */
final class Notes {
    static final int SERVICE_ID = 1, CALL_ID = 2, ONGOING_ID = 3;
    static final String REPLY = "reply";
    private static final int CORAL = 0xFF8B6CFF;
    private static final long RING_MS = 45_000;
    private static volatile long ringingUntil;
    private static volatile String ringingId = "";

    private Notes() {}

    static void channels(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager m = c.getSystemService(NotificationManager.class);
        m.createNotificationChannel(new NotificationChannel("messages", "Messages", NotificationManager.IMPORTANCE_HIGH));
        NotificationChannel calls = new NotificationChannel("calls", "Incoming calls", NotificationManager.IMPORTANCE_HIGH);
        calls.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE), new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        calls.enableVibration(true);
        calls.setVibrationPattern(new long[]{0, 800, 700, 800, 700});
        calls.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        m.createNotificationChannel(calls);
        NotificationChannel ongoing = new NotificationChannel("ongoing", "During a call", NotificationManager.IMPORTANCE_LOW);
        m.createNotificationChannel(ongoing);
        NotificationChannel quiet = new NotificationChannel("service", "Listening for messages", NotificationManager.IMPORTANCE_MIN);
        quiet.setShowBadge(false);
        m.createNotificationChannel(quiet);
    }

    /** Opens the app on one of its own pages. */
    static PendingIntent open(Context c, String path) {
        Intent i = new Intent(c, MainActivity.class).setAction("open:" + path).putExtra("path", path)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent act(Context c, String action, String id, boolean typed) {
        Intent i = new Intent(c, Receiver.class).setAction(action).setData(Uri.parse("murmur:" + id)).putExtra("id", id);
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT
                | (typed && Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : typed ? 0 : PendingIntent.FLAG_IMMUTABLE));
    }

    private static NotificationCompat.Builder base(Context c, String channel) {
        channels(c);
        return new NotificationCompat.Builder(c, channel).setSmallIcon(R.drawable.ic_notification).setColor(CORAL);
    }

    static Notification service(Context c) {
        return base(c, "service").setGroup("service").setContentTitle("MurMur is listening").setContentText("So messages and calls reach you")
                .setPriority(NotificationCompat.PRIORITY_MIN).setOngoing(true).setShowWhen(false).setContentIntent(open(c, "/dashboard")).build();
    }

    static Notification ongoing(Context c, String name) {
        return base(c, "ongoing").setGroup("ongoing").setContentTitle("On a call").setContentText(name).setOngoing(true)
                .setCategory(NotificationCompat.CATEGORY_CALL).setUsesChronometer(true).setContentIntent(open(c, "")).build();
    }

    private static boolean has(JSONObject prefs, String list, String value) {
        JSONArray a = prefs.optJSONArray(list);
        for (int i = 0; a != null && i < a.length(); i++) if (a.optString(i).equals(value)) return true;
        return false;
    }

    /** One opened push from the server. */
    static void arrived(Context c, JSONObject push, long sentAt) throws Exception {
        if (MainActivity.visible) return; // the app itself shows it
        JSONObject prefs = new JSONObject(WebPush.store(c).getString("prefs", "{}"));
        String type = push.optString("type");
        String chat = push.optString("conversationId");
        String title = push.optString("title", "MurMur");
        String body = push.optString("body");
        if (has(prefs, "blocked", chat)) return;
        if ("incoming_call".equals(type)) {
            String name = body.replaceAll(" is calling( you| .*)?$", "");
            if (has(prefs, "blockedNames", name)) return;
            long left = sentAt + RING_MS - System.currentTimeMillis();
            int in = body.indexOf(" is calling ");
            String group = in < 0 ? "you" : body.substring(in + " is calling ".length());
            if (!"you".equals(group)) title += " · " + group;
            if (left > 3_000) ring(c, push.optString("callId"), title, body, name, push.optString("icon"), Math.min(left, RING_MS));
            return;
        }
        if ("missed_call".equals(type)) stopRinging(c, null);
        if (tally(body)) return;
        JSONObject muted = prefs.optJSONObject("muted");
        if (muted != null && muted.has(chat) && (muted.optLong(chat) == 0 || muted.optLong(chat) > System.currentTimeMillis())) return;
        message(c, chat, title, tidy(body), push.optString("icon"), push.optString("url", "/dashboard"),
                has(prefs, "locked", chat), prefs.optBoolean("preview", true), sentAt);
    }

    // Votes, answers and pins travel as messages (see client/src/utils/rich.js)
    private static boolean tally(String body) {
        return body.startsWith("🗳️ ") || body.startsWith("📌 Pinned a message") || body.startsWith("📌 Unpinned a message")
                || body.equals("🙋 Going") || body.equals("🤔 Maybe") || body.equals("🙅 Can't go");
    }

    private static String tidy(String body) {
        if (body.startsWith("↪️ Forwarded\n")) body = body.substring("↪️ Forwarded\n".length());
        int line = body.indexOf('\n');
        return line > 0 && (body.startsWith("📊 ") || body.startsWith("📅 ")) ? body.substring(0, line) : body;
    }

    static void message(Context c, String chat, String title, String body, String icon, String path,
                        boolean locked, boolean preview, long at) {
        NotificationManagerCompat m = NotificationManagerCompat.from(c);
        if (!m.areNotificationsEnabled()) return;
        String tag = "chat:" + chat;
        if (locked) title = "MurMur";
        if (locked || !preview) body = "New message";
        Bitmap face = locked ? null : face(icon);
        Person.Builder who = new Person.Builder().setName(title).setKey(chat);
        if (face != null) who.setIcon(IconCompat.createWithBitmap(face));

        // Keep what is already waiting from this chat
        Notification before = waiting(c, tag);
        NotificationCompat.MessagingStyle style = before == null ? null : NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(before);
        if (style == null) style = new NotificationCompat.MessagingStyle(new Person.Builder().setName("You").build());
        style.addMessage(body, at, who.build());

        NotificationCompat.Builder b = base(c, "messages").setStyle(style).setAutoCancel(true).setWhen(at)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE).setPriority(NotificationCompat.PRIORITY_HIGH)
                .setDefaults(NotificationCompat.DEFAULT_ALL).setContentIntent(open(c, path));
        if (face != null) b.setLargeIcon(face);
        if (!locked && chat.matches("[0-9a-f]{24}")) {
            b.addAction(new NotificationCompat.Action.Builder(0, "Reply", act(c, Receiver.REPLY, chat, true))
                    .addRemoteInput(new RemoteInput.Builder(REPLY).setLabel("Message").build())
                    .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY).setShowsUserInterface(false).build());
            b.addAction(new NotificationCompat.Action.Builder(0, "Mark as read", act(c, Receiver.READ, chat, false))
                    .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_MARK_AS_READ).setShowsUserInterface(false).build());
        }
        post(c, tag, 0, b.build());
    }

    private static Notification waiting(Context c, String tag) {
        for (android.service.notification.StatusBarNotification n : c.getSystemService(NotificationManager.class).getActiveNotifications()) {
            if (tag.equals(n.getTag())) return n.getNotification();
        }
        return null;
    }

    /** After an answer typed in the notification bar. */
    static void replied(Context c, String chat, boolean sent, String text) {
        if (sent) {
            // Android keeps an answered notification until the app shows the answer in it
            Notification n = waiting(c, "chat:" + chat);
            NotificationCompat.MessagingStyle style = n == null ? null : NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(n);
            if (style != null) {
                style.addMessage(text, System.currentTimeMillis(), (Person) null);
                post(c, "chat:" + chat, 0, new NotificationCompat.Builder(c, n).setStyle(style).setSilent(true).build());
                android.os.SystemClock.sleep(1_200);
            }
            clear(c, chat);
        } else post(c, "chat:" + chat, 0, base(c, "messages").setContentTitle("Your reply wasn't sent").setContentText(text)
                .setAutoCancel(true).setContentIntent(open(c, "/dashboard/chat?conv=" + chat)).build());
    }

    static void clear(Context c, String chat) {
        NotificationManagerCompat.from(c).cancel("chat:" + chat, 0);
    }

    /** The app is open, where missed calls are listed. */
    static void clearMissed(Context c) {
        for (android.service.notification.StatusBarNotification n : c.getSystemService(NotificationManager.class).getActiveNotifications()) {
            if (n.getTag() != null && n.getTag().startsWith("chat:call:")) NotificationManagerCompat.from(c).cancel(n.getTag(), n.getId());
        }
    }

    static void ring(Context c, String callId, String title, String body, String name, String icon, long ms) {
        if (!NotificationManagerCompat.from(c).areNotificationsEnabled()) return;
        ringingUntil = System.currentTimeMillis() + ms;
        ringingId = callId;
        Intent full = new Intent(c, CallActivity.class).putExtra("id", callId).putExtra("title", title).putExtra("name", name)
                .putExtra("until", ringingUntil).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent screen = PendingIntent.getActivity(c, 7, full, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Bitmap face = face(icon);
        Person.Builder who = new Person.Builder().setName(name).setImportant(true);
        if (face != null) who.setIcon(IconCompat.createWithBitmap(face));
        Notification n = base(c, "calls").setContentTitle(name).setContentText(title)
                .setStyle(NotificationCompat.CallStyle.forIncomingCall(who.build(), act(c, Receiver.DECLINE, callId, false), answer(c, callId)))
                .setCategory(NotificationCompat.CATEGORY_CALL).setPriority(NotificationCompat.PRIORITY_MAX)
                .setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)).setVibrate(new long[]{0, 800, 700, 800, 700})
                .setOngoing(true).setTimeoutAfter(ms).setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setContentIntent(screen).setFullScreenIntent(screen, true).build();
        n.flags |= Notification.FLAG_INSISTENT; // until answered, not once
        post(c, null, CALL_ID, n);
        new Thread(() -> {
            if (!Quick.callOver(c, callId) || !ringing() || !callId.equals(ringingId)) return;
            stopRinging(c, callId);
            message(c, "call:" + name, name, "📞 Missed call", icon, "/dashboard/calls", false, true, System.currentTimeMillis());
        }).start();
    }

    static PendingIntent answer(Context c, String callId) {
        return open(c, "/dashboard?answer=" + Uri.encode(callId));
    }

    static boolean ringing() {
        return System.currentTimeMillis() < ringingUntil;
    }

    /** `callId` null: whatever is ringing. */
    static void stopRinging(Context c, String callId) {
        if (callId != null && !callId.equals(ringingId)) return;
        ringingUntil = 0;
        NotificationManagerCompat.from(c).cancel(CALL_ID);
        CallActivity.close();
    }

    private static void post(Context c, String tag, int id, Notification n) {
        try {
            NotificationManagerCompat.from(c).notify(tag, id, n);
        } catch (SecurityException notAllowed) {
            // The person turned notifications off.
        }
    }

    private static Bitmap face(String url) {
        if (url == null || !url.startsWith("https://")) return null;
        try {
            HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
            h.setConnectTimeout(3_000);
            h.setReadTimeout(4_000);
            try (InputStream in = h.getInputStream()) {
                BitmapFactory.Options o = new BitmapFactory.Options();
                o.inSampleSize = h.getContentLength() > 400_000 ? 4 : 1;
                Bitmap b = BitmapFactory.decodeStream(in, null, o);
                if (b == null) return null;
                int size = Math.min(b.getWidth(), b.getHeight());
                Bitmap square = Bitmap.createScaledBitmap(Bitmap.createBitmap(b, (b.getWidth() - size) / 2, (b.getHeight() - size) / 2, size, size), 192, 192, true);
                Bitmap round = Bitmap.createBitmap(192, 192, Bitmap.Config.ARGB_8888);
                Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
                p.setShader(new BitmapShader(square, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP));
                new Canvas(round).drawCircle(96, 96, 96, p);
                return round;
            } finally {
                h.disconnect();
            }
        } catch (Exception e) {
            return null;
        }
    }
}
