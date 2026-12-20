package com.ballgames.physics;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ClipData;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.UnknownHostException;
import java.util.concurrent.atomic.AtomicInteger;
import javax.net.ssl.SSLException;

/** Full-screen WebView that runs the game bundled in assets/www. */
public class MainActivity extends Activity implements ValueCallback<String> {
    private static final int REQ_STORAGE = 7;
    private static final int REQ_MIC = 8;
    private static final int REQ_FILE = 9;
    private WebView web;
    /** "Your sounds" (settings): the page's wish to record from the microphone, waiting for Android's answer. */
    private PermissionRequest micRequest;
    /** "Your sounds": the page's file chooser (uploading a sound), waiting for the picked file. */
    private ValueCallback<Uri[]> fileCallback;
    /** (v4.6.1; v4.8.2) The download of a newer APK: direct HTTPS first, DownloadManager fallback. */
    private long updateId = -1;
    private final AtomicInteger updGen = new AtomicInteger(0);
    private volatile String updMode = "";
    private volatile String updState = "none";
    private volatile long updDone = 0;
    private volatile long updTotal = 0;
    private volatile int updReason = 0;
    private volatile String updErr = "";
    private volatile File updFile = null;
    private volatile HttpURLConnection updConn = null;
    private static final String APK_MIME = "application/vnd.android.package-archive";
    private static final String APK_AUTHORITY = "com.ballgames.physics.apk";
    /** Only the game's own releases are downloaded / opened. */
    private static final String RELEASES = "https://github.com/hungpt06013/ballgames-physics/releases/";

    /** Serves downloaded update APKs from app-private Downloads / cache updates dir to Android's installer. */
    public static class ApkProvider extends ContentProvider {
        private File resolveApk(Uri uri) {
            if (getContext() == null || uri == null) return null;
            String name = uri.getLastPathSegment();
            if (name == null || !name.endsWith(".apk") || name.indexOf('/') >= 0 || name.indexOf('\\') >= 0) return null;
            File[] roots = new File[] {
                getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS),
                new File(getContext().getCacheDir(), "updates")
            };
            for (int i = 0; i < roots.length; i++) {
                File dir = roots[i];
                if (dir == null) continue;
                try {
                    File base = dir.getCanonicalFile();
                    File f = new File(base, name).getCanonicalFile();
                    if (f.getPath().startsWith(base.getPath() + File.separator) && f.exists()) return f;
                } catch (IOException ignored) {}
            }
            return null;
        }

        @Override
        public boolean onCreate() {
            return true;
        }

        @Override
        public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
            File f = resolveApk(uri);
            if (f == null || !f.exists()) return null;
            String[] cols = projection != null ? projection : new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE };
            MatrixCursor mc = new MatrixCursor(cols, 1);
            Object[] row = new Object[cols.length];
            for (int i = 0; i < cols.length; i++) {
                if (OpenableColumns.DISPLAY_NAME.equals(cols[i])) row[i] = f.getName();
                else if (OpenableColumns.SIZE.equals(cols[i])) row[i] = f.length();
            }
            mc.addRow(row);
            return mc;
        }

        @Override
        public String getType(Uri uri) {
            return APK_MIME;
        }

        @Override
        public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
            File f = resolveApk(uri);
            if (f == null || !f.exists()) throw new FileNotFoundException("APK not found");
            return ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY);
        }

        @Override
        public Uri insert(Uri uri, ContentValues values) {
            return null;
        }

        @Override
        public int delete(Uri uri, String selection, String[] selectionArgs) {
            return 0;
        }

        @Override
        public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) {
            return 0;
        }
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_FULLSCREEN);
        if (Build.VERSION.SDK_INT >= 28) {
            getWindow().getAttributes().layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }

        web = new WebView(this);
        web.setBackgroundColor(0xFFB9ECFB);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportZoom(false);
        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new Chrome());
        web.addJavascriptInterface(new Bridge(), "BGNative");
        setContentView(web);
        hideSystemUi();
        web.loadUrl("file:///android_asset/www/index.html");
    }

    @SuppressWarnings("deprecation")
    private void hideSystemUi() {
        web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    // Leaving the app / turning the screen off: the game pauses the match and puts its sound to sleep (the
    // background music stops); coming back wakes the sound (the match stays paused until "resume" is tapped).
    @Override
    protected void onPause() {
        super.onPause();
        web.evaluateJavascript("window.__appPause && window.__appPause()", null);
        web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        web.evaluateJavascript("window.__appResume && window.__appResume()", null);
        hideSystemUi();
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        // let the game handle back (pause / close panels); exit only from the main menu
        web.evaluateJavascript("(window.__back && window.__back()) ? 1 : 0", this);
    }

    /** Result of the back-button query above. */
    @Override
    public void onReceiveValue(String value) {
        if (!"1".equals(value)) finish();
    }

    /** Answer to the storage permission asked before saving a highlight video (Android 6 to 9), or to the
     *  microphone asked before recording one of "your sounds". */
    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        boolean ok = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
        if (code == REQ_MIC) {
            answerMic(ok);
            return;
        }
        if (code != REQ_STORAGE) return;
        web.evaluateJavascript("window.__perm && window.__perm(" + ok + ")", null);
    }

    private void answerMic(boolean ok) {
        PermissionRequest r = micRequest;
        micRequest = null;
        if (r == null) return;
        if (ok) r.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
        else r.deny();
    }

    /** The file picked for "your sounds" (or none: the chooser was closed). */
    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code != REQ_FILE) {
            super.onActivityResult(code, result, data);
            return;
        }
        ValueCallback<Uri[]> cb = fileCallback;
        fileCallback = null;
        if (cb != null) cb.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
    }

    /** The page's own sounds (settings, "Your sounds"): recorded from the microphone or picked from the files. */
    private class Chrome extends WebChromeClient {
        @Override
        public void onPermissionRequest(final PermissionRequest request) {
            boolean audio = false;
            for (String r : request.getResources()) {
                if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) audio = true;
            }
            if (!audio) {
                request.deny();
                return;
            }
            if (micRequest != null) micRequest.deny();
            micRequest = request;
            if (Build.VERSION.SDK_INT < 23
                    || checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                answerMic(true);
            } else {
                requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, REQ_MIC);
            }
        }

        @Override
        public void onPermissionRequestCanceled(PermissionRequest request) {
            if (micRequest == request) micRequest = null;
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (fileCallback != null) fileCallback.onReceiveValue(null);
            fileCallback = callback;
            try {
                Intent pick = params.createIntent();
                pick.addCategory(Intent.CATEGORY_OPENABLE);
                startActivityForResult(pick, REQ_FILE);
            } catch (Exception e) {
                fileCallback = null;
                callback.onReceiveValue(null);
                return false;
            }
            return true;
        }
    }

    private static byte[] readAll(File f) throws IOException {
        InputStream in = new FileInputStream(f);
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream((int) f.length());
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return out.toByteArray();
        } finally {
            in.close();
        }
    }

    /**
     * Called from the game (window.BGNative): match highlights kept as files inside the app,
     * highlight videos saved where the gallery finds them (Movies/Ballgames), and (v4.6.1) updates of the app.
     */
    public class Bridge {
        /** The version of this APK ("4.6.1"): the game compares it with the newest release. */
        @JavascriptInterface
        public String appVersion() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (Exception e) {
                return "";
            }
        }

        /** Opens one of the game's release pages / APKs in the browser (when the app cannot download it itself). */
        @JavascriptInterface
        public boolean openUrl(String url) {
            if (url == null || !url.startsWith(RELEASES)) return false;
            try {
                Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(i);
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        private String classifyUpdateError(Exception e) {
            if (e instanceof SocketTimeoutException) return "timeout";
            if (e instanceof UnknownHostException) return "dns";
            if (e instanceof SSLException) return "ssl";
            String msg = e != null && e.getMessage() != null ? e.getMessage() : "";
            if (msg.startsWith("HTTP ")) return "http_" + msg.substring(5).trim();
            if ("Empty APK".equals(msg)) return "empty";
            if ("Bad APK".equals(msg)) return "bad_apk";
            if ("Rename failed".equals(msg)) return "rename";
            if ("No dir".equals(msg)) return "dir";
            return "io";
        }

        private File pickUpdateDir(boolean allowCache) {
            File ext = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            if (ext != null && (ext.exists() || ext.mkdirs())) return ext;
            if (allowCache) {
                File cache = new File(getCacheDir(), "updates");
                if (cache.exists() || cache.mkdirs()) return cache;
            }
            return null;
        }

        private long getHttpLength(HttpURLConnection conn) {
            if (Build.VERSION.SDK_INT >= 24) {
                long len = conn.getContentLengthLong();
                if (len > 0) return len;
            }
            int len = conn.getContentLength();
            if (len > 0) return len;
            String h = conn.getHeaderField("Content-Length");
            if (h != null) {
                try {
                    long p = Long.parseLong(h.trim());
                    if (p > 0) return p;
                } catch (NumberFormatException ignored) {}
            }
            return 0;
        }

        private boolean startDownloadManager(String url, String name, int gen, String fallbackErr) {
            if (gen != updGen.get()) return false;
            try {
                DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (dm == null || dir == null) {
                    if (gen == updGen.get()) {
                        updateId = -1;
                        updMode = "";
                        updState = "fail";
                        updErr = fallbackErr.length() > 0 ? fallbackErr : "dir";
                    }
                    return false;
                }
                if (updateId >= 0) {
                    try { dm.remove(updateId); } catch (Exception ignored) {}
                }
                File old = new File(dir, name);
                if (old.exists()) old.delete();
                DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url));
                r.setTitle("Ballgames Physics");
                r.setDescription("Bản cập nhật mới");
                r.setMimeType(APK_MIME);
                r.addRequestHeader("User-Agent", "BallgamesPhysics-Android");
                r.setAllowedOverMetered(true);
                r.setAllowedOverRoaming(true);
                r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                r.setDestinationInExternalFilesDir(MainActivity.this, Environment.DIRECTORY_DOWNLOADS, name);
                if (gen != updGen.get()) return false;
                long id = dm.enqueue(r);
                if (gen != updGen.get()) {
                    try { dm.remove(id); } catch (Exception ignored) {}
                    return false;
                }
                updateId = id;
                updFile = null;
                updMode = "dm";
                updState = "wait";
                updDone = 0;
                updTotal = 0;
                updReason = 0;
                updErr = fallbackErr;
                return true;
            } catch (Exception e) {
                if (gen == updGen.get()) {
                    updateId = -1;
                    updMode = "";
                    updState = "fail";
                    updErr = fallbackErr.length() > 0 ? fallbackErr : "dm_fail";
                }
                return false;
            }
        }

        private void downloadDirect(final String url, final String name, final int gen) {
            if (gen != updGen.get()) return;
            File dir = pickUpdateDir(Build.VERSION.SDK_INT >= 24);
            if (dir == null) {
                startDownloadManager(url, name, gen, "dir");
                return;
            }
            final File dest = new File(dir, name);
            final File part = new File(dir, name + "." + gen + ".part");
            if (part.exists()) part.delete();
            boolean renamed = false;
            InputStream in = null;
            OutputStream out = null;
            HttpURLConnection conn = null;
            try {
                String cur = url;
                int code = 0;
                for (int hops = 0; hops < 8; hops++) {
                    if (gen != updGen.get()) return;
                    if (!cur.startsWith("https://")) throw new IOException("Non-HTTPS redirect");
                    conn = (HttpURLConnection) new URL(cur).openConnection();
                    if (gen != updGen.get()) {
                        conn.disconnect();
                        conn = null;
                        return;
                    }
                    updConn = conn;
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(20000);
                    conn.setRequestProperty("User-Agent", "BallgamesPhysics-Android");
                    conn.setRequestProperty("Accept", "application/octet-stream");
                    conn.setRequestProperty("Accept-Encoding", "identity");
                    code = conn.getResponseCode();
                    if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                        String loc = conn.getHeaderField("Location");
                        conn.disconnect();
                        conn = null;
                        if (updConn != null && gen == updGen.get()) updConn = null;
                        if (loc == null || loc.length() == 0) throw new IOException("Empty redirect");
                        cur = new URL(new URL(cur), loc).toString();
                        continue;
                    }
                    break;
                }
                if (gen != updGen.get()) return;
                if (code < 200 || code >= 300 || conn == null) {
                    throw new IOException("HTTP " + code);
                }
                long len = getHttpLength(conn);
                if (gen == updGen.get()) {
                    if (len > 0) updTotal = len;
                    updState = "run";
                }
                in = conn.getInputStream();
                out = new FileOutputStream(part);
                byte[] buf = new byte[32768];
                byte[] head = new byte[2];
                int headLen = 0;
                int n;
                long got = 0;
                while ((n = in.read(buf)) != -1) {
                    if (gen != updGen.get()) return;
                    if (headLen < 2) {
                        int take = Math.min(2 - headLen, n);
                        System.arraycopy(buf, 0, head, headLen, take);
                        headLen += take;
                        if (headLen == 2 && (head[0] != 0x50 || head[1] != 0x4B)) {
                            throw new IOException("Bad APK");
                        }
                    }
                    out.write(buf, 0, n);
                    got += n;
                    if (gen == updGen.get()) updDone = got;
                }
                out.flush();
                out.close();
                out = null;
                in.close();
                in = null;
                if (gen != updGen.get()) return;
                if (got <= 0) throw new IOException("Empty APK");
                if (headLen < 2 || head[0] != 0x50 || head[1] != 0x4B) throw new IOException("Bad APK");
                if (dest.exists()) dest.delete();
                if (!part.renameTo(dest)) throw new IOException("Rename failed");
                renamed = true;
                if (Build.VERSION.SDK_INT < 24) {
                    try { dest.setReadable(true, false); } catch (Exception ignored) {}
                }
                if (gen == updGen.get()) {
                    updFile = dest;
                    updDone = got;
                    if (updTotal <= 0) updTotal = got;
                    updErr = "";
                    updState = "ok";
                }
            } catch (Exception e) {
                if (gen != updGen.get()) return;
                String err = classifyUpdateError(e);
                updFile = null;
                // Fallback to the system DownloadManager if direct HTTP fails.
                if (!startDownloadManager(url, name, gen, err)) {
                    if (gen == updGen.get()) {
                        updMode = "";
                        updState = "fail";
                        updErr = err;
                    }
                }
            } finally {
                try { if (out != null) out.close(); } catch (IOException ignored) {}
                try { if (in != null) in.close(); } catch (IOException ignored) {}
                if (conn != null) {
                    conn.disconnect();
                    if (updConn == conn) updConn = null;
                }
                if (!renamed && part.exists()) part.delete();
            }
        }

        /**
         * Downloads a newer APK of the game directly over HTTPS (fast, reliable, avoids OEM DownloadManager hangs),
         * falling back to the system DownloadManager if direct download fails.
         */
        @JavascriptInterface
        public boolean updateStart(final String url, String name) {
            if (url == null || !url.startsWith(RELEASES)) return false;
            updateCancel();
            final int gen = updGen.incrementAndGet();
            final String safeName = name.replaceAll("[^A-Za-z0-9_.-]", "_");
            updMode = "http";
            updState = "wait";
            updDone = 0;
            updTotal = 0;
            updReason = 0;
            updErr = "";
            updFile = null;
            try {
                new Thread(new Runnable() {
                    @Override
                    public void run() {
                        downloadDirect(url, safeName, gen);
                    }
                }, "bg-update-" + gen).start();
                return true;
            } catch (Exception e) {
                return startDownloadManager(url, safeName, gen, "thread");
            }
        }

        /** Cancels the current update download (HTTP or DownloadManager). */
        @JavascriptInterface
        public void updateCancel() {
            updGen.incrementAndGet();
            final HttpURLConnection c = updConn;
            updConn = null;
            if (c != null) {
                new Thread(new Runnable() {
                    @Override
                    public void run() {
                        try { c.disconnect(); } catch (Exception ignored) {}
                    }
                }).start();
            }
            if (updateId >= 0) {
                try {
                    DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                    if (dm != null) dm.remove(updateId);
                } catch (Exception ignored) {}
                updateId = -1;
            }
            updMode = "";
            updState = "none";
            updDone = 0;
            updTotal = 0;
            updReason = 0;
            updErr = "";
            updFile = null;
        }

        /** The download: "<wait|run|pause|ok|fail|none>:<bytes>:<of>[:<reason>[:<mode|err>]]" (of: 0 while unknown). */
        @JavascriptInterface
        public String updateStatus() {
            if ("http".equals(updMode)) {
                return updState + ":" + Math.max(0, updDone) + ":" + Math.max(0, updTotal)
                        + ":" + updReason + ":" + (updErr.length() > 0 ? updErr : "http");
            }
            if ("fail".equals(updState) && !"dm".equals(updMode)) {
                return "fail:0:0:" + updReason + ":" + (updErr.length() > 0 ? updErr : "err");
            }
            if (updateId < 0) return "none";
            Cursor c = null;
            try {
                DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                if (dm == null) return "fail:0:0:0:dm_null";
                c = dm.query(new DownloadManager.Query().setFilterById(updateId));
                if (c == null || !c.moveToFirst()) return "fail:0:0:0:dm_missing";
                int stIdx = c.getColumnIndex(DownloadManager.COLUMN_STATUS);
                int doneIdx = c.getColumnIndex(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR);
                int totalIdx = c.getColumnIndex(DownloadManager.COLUMN_TOTAL_SIZE_BYTES);
                int reasonIdx = c.getColumnIndex(DownloadManager.COLUMN_REASON);
                int st = stIdx >= 0 ? c.getInt(stIdx) : DownloadManager.STATUS_FAILED;
                long done = doneIdx >= 0 ? c.getLong(doneIdx) : 0;
                long total = totalIdx >= 0 ? c.getLong(totalIdx) : 0;
                int reason = reasonIdx >= 0 ? c.getInt(reasonIdx) : 0;
                String s;
                if (st == DownloadManager.STATUS_SUCCESSFUL) s = "ok";
                else if (st == DownloadManager.STATUS_FAILED) s = "fail";
                else if (st == DownloadManager.STATUS_PAUSED) s = "pause";
                else if (st == DownloadManager.STATUS_PENDING) s = "wait";
                else s = "run";
                return s + ":" + Math.max(0, done) + ":" + Math.max(0, total) + ":" + reason
                        + ":" + (updErr.length() > 0 ? updErr : "dm");
            } catch (Exception e) {
                return "fail:0:0:0:dm_err";
            } finally {
                if (c != null) c.close();
            }
        }

        /**
         * Hands the downloaded APK to Android's installer, which puts it over the game (same key: everything kept).
         * Android 8+ asks once to allow installing from this app.
         */
        @JavascriptInterface
        public boolean updateInstall() {
            try {
                Uri u = null;
                if ("http".equals(updMode) && updFile != null && updFile.exists()) {
                    if (Build.VERSION.SDK_INT >= 24) {
                        u = Uri.parse("content://" + APK_AUTHORITY + "/" + Uri.encode(updFile.getName()));
                    } else {
                        try { updFile.setReadable(true, false); } catch (Exception ignored) {}
                        u = Uri.fromFile(updFile);
                    }
                } else {
                    if (updateId < 0) return false;
                    DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                    if (dm == null) return false;
                    if (Build.VERSION.SDK_INT >= 24) {
                        u = dm.getUriForDownloadedFile(updateId);
                    } else {
                        // (Android 5-6: the installer takes a file)
                        Cursor c = dm.query(new DownloadManager.Query().setFilterById(updateId));
                        try {
                            if (c != null && c.moveToFirst()) {
                                int li = c.getColumnIndex(DownloadManager.COLUMN_LOCAL_URI);
                                String local = li >= 0 ? c.getString(li) : null;
                                if (local != null) u = Uri.parse(local);
                            }
                        } finally {
                            if (c != null) c.close();
                        }
                    }
                }
                if (u == null) return false;
                final Intent i = new Intent(Intent.ACTION_VIEW);
                i.setDataAndType(u, APK_MIME);
                if (Build.VERSION.SDK_INT >= 16) {
                    i.setClipData(ClipData.newRawUri("apk", u));
                }
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        try {
                            startActivity(i);
                        } catch (Exception e) {
                            String reason = "";
                            if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
                                reason = "perm";
                                try {
                                    Intent perm = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                            Uri.parse("package:" + getPackageName()));
                                    perm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                                    startActivity(perm);
                                } catch (Exception ignored) {}
                            }
                            web.evaluateJavascript("window.__updateFailed && window.__updateFailed('" + reason + "')", null);
                        }
                    }
                });
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        private OutputStream video;
        private Uri videoUri;
        private File videoFile;
        private String videoMime = "video/mp4";

        private File highlightFile(String id) {
            File dir = new File(getFilesDir(), "highlights");
            if (!dir.exists()) dir.mkdirs();
            return new File(dir, id.replaceAll("[^A-Za-z0-9_-]", "_") + ".bgh");
        }

        /** Stores one match's highlight; false when it could not be written (e.g. the phone is full). */
        @JavascriptInterface
        public boolean hlPut(String id, String base64) {
            File f = highlightFile(id), tmp = new File(f.getPath() + ".tmp");
            try {
                byte[] data = Base64.decode(base64, Base64.DEFAULT);
                OutputStream out = new FileOutputStream(tmp);
                try {
                    out.write(data);
                } finally {
                    out.close();
                }
                if (f.exists()) f.delete();
                return tmp.renameTo(f);
            } catch (Exception e) {
                tmp.delete();
                return false;
            }
        }

        @JavascriptInterface
        public String hlGet(String id) {
            File f = highlightFile(id);
            if (!f.exists()) return null;
            try {
                return Base64.encodeToString(readAll(f), Base64.NO_WRAP);
            } catch (Exception e) {
                return null;
            }
        }

        @JavascriptInterface
        public void hlDel(String id) {
            highlightFile(id).delete();
        }

        @JavascriptInterface
        public boolean needsStoragePermission() {
            return Build.VERSION.SDK_INT >= 23 && Build.VERSION.SDK_INT < 29
                    && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED;
        }

        @JavascriptInterface
        public void requestStoragePermission() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (Build.VERSION.SDK_INT >= 23) {
                        requestPermissions(new String[] { Manifest.permission.WRITE_EXTERNAL_STORAGE }, REQ_STORAGE);
                    } else {
                        web.evaluateJavascript("window.__perm && window.__perm(true)", null);
                    }
                }
            });
        }

        /**
         * Starts a video file of the given type (video/mp4 or video/webm); returns where it goes (shown to the player)
         * or "" on failure.
         * Android 10+: Movies/Ballgames through the media store, no permission needed. Older: the same
         * folder with the storage permission, otherwise the app's own Movies folder.
         */
        @JavascriptInterface
        public String videoBegin(String name, boolean publicDir, String mime) {
            videoAbort();
            name = name.replaceAll("[^A-Za-z0-9_.-]", "_");
            try {
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues cv = new ContentValues();
                    cv.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                    cv.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                    cv.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/Ballgames");
                    cv.put(MediaStore.MediaColumns.IS_PENDING, 1);
                    videoUri = getContentResolver().insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, cv);
                    if (videoUri == null) return "";
                    video = getContentResolver().openOutputStream(videoUri);
                    return video == null ? "" : "Movies/Ballgames/" + name;
                }
                File dir;
                String label;
                if (publicDir) {
                    dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES), "Ballgames");
                    label = "Movies/Ballgames/";
                } else {
                    dir = getExternalFilesDir(Environment.DIRECTORY_MOVIES);
                    label = "Android/data/" + getPackageName() + "/files/Movies/";
                }
                if (dir == null) return "";
                if (!dir.exists()) dir.mkdirs();
                videoFile = new File(dir, name);
                video = new FileOutputStream(videoFile);
                videoMime = mime;
                return label + name;
            } catch (Exception e) {
                videoAbort();
                return "";
            }
        }

        @JavascriptInterface
        public boolean videoChunk(String base64) {
            if (video == null) return false;
            try {
                video.write(Base64.decode(base64, Base64.DEFAULT));
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean videoEnd() {
            if (video == null) return false;
            try {
                video.close();
                video = null;
                if (videoUri != null) {
                    ContentValues cv = new ContentValues();
                    cv.put(MediaStore.MediaColumns.IS_PENDING, 0);
                    getContentResolver().update(videoUri, cv, null, null);
                    videoUri = null;
                } else if (videoFile != null) {
                    MediaScannerConnection.scanFile(MainActivity.this, new String[] { videoFile.getAbsolutePath() },
                            new String[] { videoMime }, null);
                    videoFile = null;
                }
                return true;
            } catch (Exception e) {
                videoAbort();
                return false;
            }
        }

        @JavascriptInterface
        public void videoAbort() {
            try {
                if (video != null) video.close();
            } catch (IOException e) {
                // closing a broken stream: nothing more to do
            }
            video = null;
            if (videoUri != null) {
                try {
                    getContentResolver().delete(videoUri, null, null);
                } catch (Exception e) {
                    // already gone
                }
                videoUri = null;
            }
            if (videoFile != null) {
                videoFile.delete();
                videoFile = null;
            }
        }

        /**
         * Saves a UTF-8 text file (e.g. device save code) into Download/Ballgames so it shows up
         * in Files / Downloads / Recent. Returns the saved path, or "" on failure.
         */
        @JavascriptInterface
        public String saveTextFile(String name, String text) {
            if (name == null || text == null) return "";
            name = name.replaceAll("[^A-Za-z0-9_.-]", "_");
            byte[] data;
            try {
                data = text.getBytes("UTF-8");
            } catch (Exception e) {
                data = text.getBytes();
            }
            try {
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues cv = new ContentValues();
                    cv.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                    cv.put(MediaStore.MediaColumns.MIME_TYPE, "text/plain");
                    cv.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Ballgames");
                    cv.put(MediaStore.MediaColumns.IS_PENDING, 1);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                    if (uri == null) return "";
                    try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                        if (out == null) { getContentResolver().delete(uri, null, null); return ""; }
                        out.write(data);
                    }
                    ContentValues done = new ContentValues();
                    done.put(MediaStore.MediaColumns.IS_PENDING, 0);
                    getContentResolver().update(uri, done, null, null);
                    return "Download/Ballgames/" + name;
                }
                File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "Ballgames");
                String label = "Download/Ballgames/";
                if (!dir.exists() && !dir.mkdirs()) {
                    dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    label = "Android/data/" + getPackageName() + "/files/Download/";
                }
                if (dir == null) return "";
                if (!dir.exists()) dir.mkdirs();
                File f = new File(dir, name);
                try (FileOutputStream out = new FileOutputStream(f)) {
                    out.write(data);
                }
                MediaScannerConnection.scanFile(MainActivity.this, new String[] { f.getAbsolutePath() },
                        new String[] { "text/plain" }, null);
                return label + name;
            } catch (Exception e) {
                return "";
            }
        }
    }
}
