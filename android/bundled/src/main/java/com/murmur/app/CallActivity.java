package com.murmur.app;

import android.app.Activity;
import android.app.KeyguardManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.ImageButton;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.lang.ref.WeakReference;

/** Rings over the lock screen. Chats stay behind the lock: answering asks to unlock first. */
public class CallActivity extends Activity {
    private static WeakReference<CallActivity> shown = new WeakReference<>(null);

    static void close() {
        CallActivity a = shown.get();
        if (a != null) a.runOnUiThread(a::finish);
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        shown = new WeakReference<>(this);
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        String id = getIntent().getStringExtra("id");
        LinearLayout page = column();
        page.setBackground(new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[]{0xFF2B1E57, 0xFF14122B, 0xFF0A0913}));
        page.setPadding(dp(24), dp(120), dp(24), dp(72));
        page.addView(text(getIntent().getStringExtra("title"), 16, 0xB3FFFFFF, false));
        page.addView(text(getIntent().getStringExtra("name"), 34, Color.WHITE, true));
        View gap = new View(this);
        page.addView(gap, new LinearLayout.LayoutParams(1, 0, 1));
        LinearLayout row = new LinearLayout(this);
        row.setGravity(Gravity.CENTER);
        row.addView(button("Decline", 0xFFF43F5E, 135, v -> {
            Receiver.decline(getApplicationContext(), id);
            finish();
        }), new LinearLayout.LayoutParams(0, -2, 1));
        row.addView(button("Answer", 0xFF10B981, 0, v -> answer(id)), new LinearLayout.LayoutParams(0, -2, 1));
        page.addView(row, new LinearLayout.LayoutParams(-1, -2));
        setContentView(page);
        page.postDelayed(this::finish, Math.max(0, getIntent().getLongExtra("until", 0) - System.currentTimeMillis()));
    }

    private void answer(String id) {
        KeyguardManager guard = getSystemService(KeyguardManager.class);
        if (Build.VERSION.SDK_INT >= 26 && guard.isKeyguardLocked()) {
            guard.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
                @Override
                public void onDismissSucceeded() {
                    go(id);
                }
            });
        } else {
            go(id);
        }
    }

    private void go(String id) {
        try {
            Notes.answer(this, id).send();
        } catch (android.app.PendingIntent.CanceledException e) {
            startActivity(new android.content.Intent(this, MainActivity.class));
        }
        finish();
    }

    private int dp(int n) {
        return Math.round(n * getResources().getDisplayMetrics().density);
    }

    private LinearLayout column() {
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.VERTICAL);
        l.setGravity(Gravity.CENTER_HORIZONTAL);
        return l;
    }

    private TextView text(String s, int size, int colour, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(size);
        t.setTextColor(colour);
        t.setGravity(Gravity.CENTER);
        t.setPadding(0, dp(8), 0, 0);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }

    private View button(String label, int colour, int turn, View.OnClickListener tap) {
        LinearLayout l = column();
        ImageButton b = new ImageButton(this);
        GradientDrawable circle = new GradientDrawable();
        circle.setShape(GradientDrawable.OVAL);
        circle.setColor(colour);
        b.setBackground(circle);
        b.setImageResource(R.drawable.ic_phone);
        b.setRotation(turn);
        b.setContentDescription(label);
        b.setOnClickListener(tap);
        l.addView(b, new LinearLayout.LayoutParams(dp(76), dp(76)));
        l.addView(text(label, 14, 0xCCFFFFFF, false));
        return l;
    }
}
