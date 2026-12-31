package com.uminion.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    // README 22.083 / 32.17 (Salem: "share into a room from the phone share menu"): text or a link shared to Uminion opens the site with
    // ?uhubshare=1&text=…; the uHub keeps it, and the next chat room opened gets it in its message box (the member picks the room and
    // presses Send). Only text is handed over (at most 2,000 characters); nothing is sent without the member pressing Send.
    private static final String SITE = "https://www.uminion.com/";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        openShared(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        openShared(intent);
    }

    private void openShared(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction()) || !"text/plain".equals(intent.getType())) return;
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (text == null || text.trim().isEmpty()) return;
        if (text.length() > 2000) text = text.substring(0, 2000);
        String address = SITE + "?source=app&uhubshare=1&text=" + Uri.encode(text);
        if (getBridge() != null && getBridge().getWebView() != null) getBridge().getWebView().post(() -> getBridge().getWebView().loadUrl(address));
    }
}
