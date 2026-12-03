package com.pianofundamentals.scoremiditest;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.widget.TextView;

/** A foreground launch gives OEMs a normal user-started process for the system MIDI bind. */
public final class SetupActivity extends Activity {
    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        TextView status = new TextView(this);
        status.setText("Score MIDI QA\n\nOpen the Trainer QA app and connect to Score MIDI QA.");
        status.setTextSize(22);
        status.setPadding(32, 48, 32, 32);
        setContentView(status);
        startService(new Intent(this, ScoreMidiService.class));
    }
}
