package com.deeplistener.pocket;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle savedState) {
        registerPlugin(PocketPlugin.class);
        super.onCreate(savedState);
    }
}
