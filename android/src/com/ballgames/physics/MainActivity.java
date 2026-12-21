package com.ballgames.physics;

import android.Manifest;
import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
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
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.URL;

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
    /** Only the game's own releases page / APK link is opened in the browser (no REQUEST_INSTALL_PACKAGES). */
    private static final String RELEASES = "https://github.com/hungpt06013/ballgames-physics/releases/";
    /** TURN relay config endpoint (called natively on Android to bypass file:// CORS). */
    private static final String TURN_URL = "https://bgp-turn.hungpt0604.workers.dev/";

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

        /** Opens one of the game's release pages / APKs in the system browser (avoids REQUEST_INSTALL_PACKAGES). */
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

        /** Fetches TURN ICE servers natively (no WebView file:// CORS block) and returns JSON via window.__turnCb. */
        @JavascriptInterface
        public void fetchTurn(final String cbId) {
            final String safeId = cbId == null ? "" : cbId.replaceAll("[^A-Za-z0-9_-]", "");
            new Thread(new Runnable() {
                @Override
                public void run() {
                    String json = "";
                    HttpURLConnection conn = null;
                    InputStream in = null;
                    try {
                        conn = (HttpURLConnection) new URL(TURN_URL).openConnection();
                        conn.setConnectTimeout(4500);
                        conn.setReadTimeout(4500);
                        conn.setRequestProperty("Accept", "application/json");
                        if (conn.getResponseCode() == 200) {
                            in = conn.getInputStream();
                            ByteArrayOutputStream out = new ByteArrayOutputStream();
                            byte[] buf = new byte[4096];
                            int n;
                            while ((n = in.read(buf)) > 0 && out.size() < 65536) out.write(buf, 0, n);
                            json = out.toString("UTF-8");
                        }
                    } catch (Exception ignored) {
                        json = "";
                    } finally {
                        try { if (in != null) in.close(); } catch (IOException ignored) {}
                        if (conn != null) conn.disconnect();
                    }
                    final String b64 = Base64.encodeToString(json.getBytes(), Base64.NO_WRAP);
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            if (web != null) {
                                web.evaluateJavascript("window.__turnCb && window.__turnCb('" + safeId + "','" + b64 + "')", null);
                            }
                        }
                    });
                }
            }, "bg-turn").start();
        }

        private OutputStream video;
        private Uri videoUri;
        private File videoFile;
        private String videoMime = "video/mp4";
        private OutputStream hlOut;
        private File hlTarget;
        private File hlTmp;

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
        public boolean hlPutBegin(String id) {
            hlPutAbort();
            try {
                File f = highlightFile(id);
                File tmp = new File(f.getPath() + ".tmp");
                if (tmp.exists()) tmp.delete();
                hlTarget = f;
                hlTmp = tmp;
                hlOut = new FileOutputStream(tmp);
                return true;
            } catch (Exception e) {
                hlPutAbort();
                return false;
            }
        }

        @JavascriptInterface
        public boolean hlPutChunk(String base64) {
            if (hlOut == null || base64 == null) return false;
            try {
                hlOut.write(Base64.decode(base64, Base64.DEFAULT));
                return true;
            } catch (Exception e) {
                hlPutAbort();
                return false;
            }
        }

        @JavascriptInterface
        public boolean hlPutEnd() {
            if (hlOut == null || hlTarget == null || hlTmp == null) {
                hlPutAbort();
                return false;
            }
            try {
                hlOut.flush();
                hlOut.close();
                hlOut = null;
                if (hlTarget.exists()) hlTarget.delete();
                boolean ok = hlTmp.renameTo(hlTarget);
                if (!ok) hlTmp.delete();
                hlTarget = null;
                hlTmp = null;
                return ok;
            } catch (Exception e) {
                hlPutAbort();
                return false;
            }
        }

        @JavascriptInterface
        public void hlPutAbort() {
            try {
                if (hlOut != null) hlOut.close();
            } catch (IOException ignored) {}
            hlOut = null;
            if (hlTmp != null) {
                hlTmp.delete();
                hlTmp = null;
            }
            hlTarget = null;
        }

        @JavascriptInterface
        public int hlGetSize(String id) {
            File f = highlightFile(id);
            if (!f.exists()) return -1;
            long len = f.length();
            return len > Integer.MAX_VALUE ? -1 : (int) len;
        }

        @JavascriptInterface
        public String hlGetChunk(String id, int offset, int maxLen) {
            File f = highlightFile(id);
            if (!f.exists() || offset < 0 || maxLen <= 0) return "";
            RandomAccessFile raf = null;
            try {
                raf = new RandomAccessFile(f, "r");
                long fileLen = raf.length();
                if (offset >= fileLen) return "";
                int toRead = (int) Math.min((long) maxLen, fileLen - offset);
                byte[] buf = new byte[toRead];
                raf.seek(offset);
                raf.readFully(buf);
                return Base64.encodeToString(buf, Base64.NO_WRAP);
            } catch (Exception e) {
                return "";
            } finally {
                try { if (raf != null) raf.close(); } catch (IOException ignored) {}
            }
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
