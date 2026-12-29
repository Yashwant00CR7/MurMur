package com.murmur.app;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * Tells the server one thing without opening the app: a typed reply, "read", or "declined".
 * The server takes these only over socket.io, so this speaks its plain HTTP form.
 */
final class Quick {
    private Quick() {}

    static boolean tell(Context c, String event, JSONObject data) {
        try {
            StringBuilder first = new StringBuilder();
            String at = join(c, first);
            if (at == null) return false;
            http(at, "42" + new JSONArray().put(event).put(data));
            // A message comes back once it is saved; the others have no answer
            for (int i = 0; event.equals("send_message") && !http(at, null).contains(data.getString("tempId")); i++) {
                if (i == 3) return false;
            }
            http(at, "1");
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /** Signs in; returns the address of the open line, or null when signed out. */
    private static String join(Context c, StringBuilder heard) throws Exception {
        String token = WebPush.store(c).getString("token", null);
        if (token == null) return null;
        String base = BuildConfig.API_ORIGIN + "/socket.io/?EIO=4&transport=polling";
        String hello = http(base, null); // 0{"sid":"…"}
        String at = base + "&sid=" + new JSONObject(hello.substring(1)).getString("sid");
        http(at, "40" + new JSONObject().put("token", token).put("v", 2));
        for (int i = 0; i < 5; i++) {
            String said = http(at, null);
            if (said.startsWith("44")) return null;
            heard.append(said).append('\u001e');
            if (said.contains("40{")) return at;
        }
        return null;
    }

    /**
     * While the phone rings: listens for the caller giving up, or somebody answering on another
     * device, because the server only says that to connected apps. True if that happened.
     */
    static boolean callOver(Context c, String callId) {
        String at = null;
        try {
            StringBuilder first = new StringBuilder();
            at = join(c, first);
            String said = first.toString();
            while (at != null && Notes.ringing()) {
                for (String packet : said.split("\u001e")) {
                    if (packet.equals("2")) http(at, "3"); // still there?
                    if (!packet.startsWith("42") || !packet.contains(callId)) continue;
                    if (packet.contains("[\"call_incoming\"")) {
                        String ack = packet.substring(2, packet.indexOf('['));
                        if (!ack.isEmpty()) http(at, "43" + ack + "[]"); // the caller now sees "Ringing"
                    } else if (packet.matches("(?s)42\\[\"(call_(cancelled|timeout|ended)|room_(answered|ended))\".*")) {
                        return true;
                    }
                }
                said = http(at, null);
            }
        } catch (Exception e) {
            // No connection: the ringing ends by itself.
        } finally {
            if (at != null) {
                try {
                    http(at, "1");
                } catch (IOException ignored) {
                    // Closed already.
                }
            }
        }
        return false;
    }

    private static String http(String url, String body) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        try {
            h.setConnectTimeout(20_000);
            h.setReadTimeout(30_000);
            h.setRequestProperty("Origin", BuildConfig.SITE_ORIGIN);
            if (body != null) {
                h.setDoOutput(true);
                h.setRequestProperty("Content-Type", "text/plain;charset=UTF-8");
                try (OutputStream out = h.getOutputStream()) {
                    out.write(body.getBytes(StandardCharsets.UTF_8));
                }
            }
            if (h.getResponseCode() != 200) throw new IOException("HTTP " + h.getResponseCode());
            ByteArrayOutputStream all = new ByteArrayOutputStream();
            try (InputStream in = h.getInputStream()) {
                byte[] part = new byte[8192];
                for (int n; (n = in.read(part)) > 0; ) all.write(part, 0, n);
            }
            return all.toString("UTF-8");
        } finally {
            h.disconnect();
        }
    }
}
