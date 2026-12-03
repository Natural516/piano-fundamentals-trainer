package com.pianofundamentals.scoremiditest;

import android.media.midi.MidiDeviceService;
import android.media.midi.MidiDeviceStatus;
import android.media.midi.MidiReceiver;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.SystemClock;
import android.util.Log;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileReader;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/** Reads only from this debug companion's private data directory. No external control component. */
public final class ScoreMidiService extends MidiDeviceService {
    private static final String TAG = "ScoreMidiQA";
    private static final long MAX_DURATION_MS = 30 * 60 * 1000L;
    private HandlerThread worker;
    private Handler handler;
    private List<Event> events = new ArrayList<>();
    private boolean connected;
    private int cursor;
    private long started;

    private static final class Event {
        final long offset;
        final byte[] bytes;
        Event(long offset, byte[] bytes) { this.offset = offset; this.bytes = bytes; }
    }

    @Override public void onCreate() {
        super.onCreate();
        worker = new HandlerThread("score-midi-clock");
        worker.start();
        handler = new Handler(worker.getLooper());
    }

    @Override public MidiReceiver[] onGetInputPortReceivers() {
        return new MidiReceiver[0];
    }

    @Override public void onDeviceStatusChanged(MidiDeviceStatus status) {
        boolean open = status.getOutputPortOpenCount(0) > 0;
        handler.post(() -> {
            if (connected == open) return;
            connected = open;
            if (open) update();
            else {
                handler.removeCallbacksAndMessages(null);
                events.clear();
            }
        });
    }

    private void send(byte[] bytes) throws IOException {
        getOutputPortReceivers()[0].send(bytes, 0, bytes.length, System.nanoTime());
    }

    private void resetKeys() throws IOException {
        for (int channel = 0; channel < 16; channel++) {
            send(new byte[] {(byte)(0xb0 + channel), 64, 0, (byte)(0xb0 + channel), 123, 0});
        }
    }

    private List<Event> read(File file) throws IOException {
        if (file.length() > 2_000_000) throw new IOException("Playback plan too large");
        List<Event> plan = new ArrayList<>();
        try (BufferedReader reader = new BufferedReader(new FileReader(file))) {
            long previous = 0;
            for (String row; (row = reader.readLine()) != null;) {
                String[] columns = row.trim().split(" +");
                if (columns.length != 4 || plan.size() >= 50_000) throw new IOException("Invalid playback row");
                long offset = Long.parseLong(columns[0]);
                int status = Integer.parseInt(columns[1], 16);
                int first = Integer.parseInt(columns[2], 16);
                int second = Integer.parseInt(columns[3], 16);
                if (offset < previous || offset > MAX_DURATION_MS || status < 0x80 || status > 0xbf ||
                    (status & 0xf0) == 0xa0 || first < 0 || first > 127 || second < 0 || second > 127) {
                    throw new IOException("Invalid playback event");
                }
                plan.add(new Event(offset, new byte[] {(byte)status, (byte)first, (byte)second}));
                previous = offset;
            }
        }
        return plan;
    }

    private void update() {
        if (!connected) return;
        File next = new File(getFilesDir(), "take.ready");
        try {
            if (next.isFile()) {
                try {
                    List<Event> loaded = read(next);
                    resetKeys();
                    events = loaded;
                    cursor = 0;
                    started = SystemClock.uptimeMillis();
                    Log.i(TAG, "started " + events.size());
                } finally {
                    if (!next.delete()) throw new IOException("Cannot consume playback plan");
                }
            }
            long elapsed = SystemClock.uptimeMillis() - started;
            while (cursor < events.size() && events.get(cursor).offset <= elapsed) {
                send(events.get(cursor++).bytes);
                if (cursor == events.size()) {
                    resetKeys();
                    Log.i(TAG, "completed " + cursor);
                }
            }
        } catch (IOException | RuntimeException error) {
            events.clear();
            Log.e(TAG, "Playback stopped", error);
            try { resetKeys(); } catch (IOException ignored) { }
        }
        long remaining = cursor < events.size() ? events.get(cursor).offset - (SystemClock.uptimeMillis() - started) : 30;
        handler.postDelayed(this::update, Math.max(1, Math.min(30, remaining)));
    }

    @Override public void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        worker.quitSafely();
        super.onDestroy();
    }
}
