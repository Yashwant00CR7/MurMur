package com.murmur.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

import androidx.core.app.RemoteInput;

import org.json.JSONException;
import org.json.JSONObject;

/** The phone started, the app was updated, or a button in a notification was pressed. */
public class Receiver extends BroadcastReceiver {
    static final String CHECK = "check", REPLY = "reply", READ = "read", DECLINE = "decline";

    @Override
    public void onReceive(Context context, Intent intent) {
        Context c = context.getApplicationContext();
        String action = String.valueOf(intent.getAction());
        String id = intent.getStringExtra("id");
        if (REPLY.equals(action)) {
            Bundle typed = RemoteInput.getResultsFromIntent(intent);
            String text = typed == null ? "" : String.valueOf(typed.getCharSequence(Notes.REPLY)).trim();
            if (text.isEmpty()) return;
            later(() -> {
                boolean sent = Quick.tell(c, "send_message", json("conversationId", id, "content", text.length() > 2000 ? text.substring(0, 2000) : text,
                        "tempId", "n" + System.currentTimeMillis()));
                Notes.replied(c, id, sent, text);
                if (sent) Quick.tell(c, "mark_message_seen", seen(c, id));
            });
        } else if (READ.equals(action)) {
            Notes.clear(c, id);
            later(() -> Quick.tell(c, "mark_message_seen", seen(c, id)));
        } else if (DECLINE.equals(action)) {
            decline(c, id);
        } else if (PushService.wanted(c)) {
            PushService.start(c); // started, updated, or the regular check
        }
    }

    static void decline(Context c, String callId) {
        Notes.stopRinging(c, null);
        new Thread(() -> Quick.tell(c, "call_decline", json("callId", callId))).start();
    }

    private void later(Runnable work) {
        PendingResult result = goAsync();
        new Thread(() -> {
            try {
                work.run();
            } finally {
                result.finish();
            }
        }).start();
    }

    private static JSONObject seen(Context c, String chat) {
        JSONObject o = json("conversationId", chat);
        try {
            if (!new JSONObject(WebPush.store(c).getString("prefs", "{}")).optBoolean("receipts", true)) o.put("quiet", true);
        } catch (JSONException ignored) {
            // Nothing saved yet.
        }
        return o;
    }

    private static JSONObject json(String... pairs) {
        JSONObject o = new JSONObject();
        try {
            for (int i = 0; i < pairs.length; i += 2) o.put(pairs[i], pairs[i + 1]);
        } catch (JSONException impossible) {
            throw new IllegalStateException(impossible);
        }
        return o;
    }
}
