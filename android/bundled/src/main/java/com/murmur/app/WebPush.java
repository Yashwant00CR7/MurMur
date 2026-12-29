package com.murmur.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;

import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.AlgorithmParameters;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.SecureRandom;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPublicKeySpec;
import java.security.spec.PKCS8EncodedKeySpec;
import java.util.Arrays;

import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * This phone's push address and keys. The server seals every notification for these keys
 * (RFC 8291, the same as for browsers), so ntfy.sh, which passes them on, can't read them.
 */
final class WebPush {
    static final String HOST = "https://ntfy.sh/";
    private static final int URL = Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP;

    private WebPush() {}

    static SharedPreferences store(Context c) {
        return c.getSharedPreferences("push", Context.MODE_PRIVATE);
    }

    static String topic(Context c) throws Exception {
        make(c);
        return store(c).getString("topic", null);
    }

    static String publicKey(Context c) throws Exception {
        make(c);
        return store(c).getString("public", null);
    }

    static String secret(Context c) throws Exception {
        make(c);
        return store(c).getString("auth", null);
    }

    static void forget(Context c) {
        store(c).edit().clear().apply();
    }

    private static synchronized void make(Context c) throws Exception {
        SharedPreferences s = store(c);
        if (s.contains("topic")) return;
        KeyPairGenerator g = KeyPairGenerator.getInstance("EC");
        g.initialize(new ECGenParameterSpec("secp256r1"));
        KeyPair pair = g.generateKeyPair();
        SecureRandom random = new SecureRandom();
        byte[] auth = new byte[16];
        random.nextBytes(auth);
        // ntfy knows a push address by "up" and 12 more letters or digits
        String letters = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
        StringBuilder topic = new StringBuilder("up");
        for (int i = 0; i < 12; i++) topic.append(letters.charAt(random.nextInt(letters.length())));
        s.edit()
                .putString("private", Base64.encodeToString(pair.getPrivate().getEncoded(), URL))
                .putString("public", Base64.encodeToString(raw((ECPublicKey) pair.getPublic()), URL))
                .putString("auth", Base64.encodeToString(auth, URL))
                .putString("topic", topic.toString())
                .commit();
    }

    static String open(Context c, byte[] body) throws Exception {
        SharedPreferences s = store(c);
        byte[] mine = Base64.decode(s.getString("public", ""), URL);
        byte[] auth = Base64.decode(s.getString("auth", ""), URL);
        PrivateKey key = KeyFactory.getInstance("EC")
                .generatePrivate(new PKCS8EncodedKeySpec(Base64.decode(s.getString("private", ""), URL)));

        // salt (16) · record size (4) · key length (1) · the sender's key · the sealed text
        byte[] salt = Arrays.copyOf(body, 16);
        int keyEnd = 21 + (body[20] & 0xff);
        byte[] theirs = Arrays.copyOfRange(body, 21, keyEnd);

        AlgorithmParameters curve = AlgorithmParameters.getInstance("EC");
        curve.init(new ECGenParameterSpec("secp256r1"));
        ECPoint point = new ECPoint(new BigInteger(1, Arrays.copyOfRange(theirs, 1, 33)),
                new BigInteger(1, Arrays.copyOfRange(theirs, 33, 65)));
        KeyAgreement agree = KeyAgreement.getInstance("ECDH");
        agree.init(key);
        agree.doPhase(KeyFactory.getInstance("EC").generatePublic(
                new ECPublicKeySpec(point, curve.getParameterSpec(ECParameterSpec.class))), true);

        byte[] one = {1};
        byte[] seed = hmac(hmac(auth, agree.generateSecret()), text("WebPush: info\0"), mine, theirs, one);
        byte[] base = hmac(salt, seed);
        byte[] cek = Arrays.copyOf(hmac(base, text("Content-Encoding: aes128gcm\0"), one), 16);
        byte[] nonce = Arrays.copyOf(hmac(base, text("Content-Encoding: nonce\0"), one), 12);

        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(cek, "AES"), new GCMParameterSpec(128, nonce));
        byte[] plain = cipher.doFinal(body, keyEnd, body.length - keyEnd);
        int end = plain.length;
        while (end > 0 && plain[end - 1] == 0) end--; // padding, then a 2 that marks the end
        return new String(plain, 0, Math.max(0, end - 1), StandardCharsets.UTF_8);
    }

    private static byte[] text(String s) {
        return s.getBytes(StandardCharsets.US_ASCII);
    }

    private static byte[] hmac(byte[] key, byte[]... parts) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(key, "HmacSHA256"));
        for (byte[] p : parts) mac.update(p);
        return mac.doFinal();
    }

    private static byte[] raw(ECPublicKey key) {
        ByteArrayOutputStream out = new ByteArrayOutputStream(65);
        out.write(4);
        for (BigInteger n : new BigInteger[]{key.getW().getAffineX(), key.getW().getAffineY()}) {
            byte[] b = n.toByteArray();
            for (int i = b.length; i < 32; i++) out.write(0);
            out.write(b, Math.max(0, b.length - 32), Math.min(32, b.length));
        }
        return out.toByteArray();
    }
}
