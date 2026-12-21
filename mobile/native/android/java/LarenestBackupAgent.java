package com.larenest.app;

import android.app.backup.BackupAgent;
import android.app.backup.BackupDataInput;
import android.app.backup.BackupDataOutput;
import android.app.backup.FullBackupDataOutput;
import android.content.Context;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import java.io.IOException;

// Android's automatic backup of this app's data (phone-only dashboards, sign-in cookie, pinned certificates).
// Copying to your Google account's cloud backup is OFF unless you turn it on in Settings → This phone.
// Moving to a new phone with a cable or Wi-Fi transfer (device-to-device) still brings the app's data along.
public class LarenestBackupAgent extends BackupAgent {
    private static final String PREFS = "larenest_backup";

    static boolean cloudOn(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("cloud", false); }
    static void setCloud(Context c, boolean on) { c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("cloud", on).apply(); }

    @Override
    public void onFullBackup(FullBackupDataOutput data) throws IOException {
        boolean d2d = Build.VERSION.SDK_INT >= 28 && (data.getTransportFlags() & FLAG_DEVICE_TO_DEVICE_TRANSFER) != 0;
        if (d2d || cloudOn(this)) super.onFullBackup(data); // otherwise back up nothing (an empty backup replaces any older one)
    }

    // key/value backup isn't used (fullBackupOnly), but BackupAgent requires these
    @Override
    public void onBackup(ParcelFileDescriptor oldState, BackupDataOutput data, ParcelFileDescriptor newState) {}
    @Override
    public void onRestore(BackupDataInput data, int appVersionCode, ParcelFileDescriptor newState) {}
}
