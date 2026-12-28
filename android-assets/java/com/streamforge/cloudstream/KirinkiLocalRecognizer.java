package com.streamforge.cloudstream;

import android.content.Context;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * FeanorLabs Kirinki-Global (https://huggingface.co/FeanorLabs/Kirinki-Global)
 * 12-language quantized offline speech recognizer powered by the zero-dependency
 * C++20/ARM64-NEON Kirinki runtime (`libkirinki_jni.so`).
 *
 * Verified portable bundle (`portable/manifest.json`):
 * - Archive: `kirinki-global-v1.zip` (133,233,274 bytes, ~133 MB)
 * - Entry:   `kirinki-global-v1.kbin` (138,551,104 bytes, kbin-v1 LUT2/LUT3/FP16)
 * - License: Apache-2.0
 * - Features: 12 languages with auto-detect (en/es/fr/de/it/pt/pl/zh/ja/ko/ar/vi),
 *             single-pass disfluency/filler cleanup (`KIRINKI_MODE_CLEAN`).
 *
 * Safe on Android 11+: `isLibraryPackaged(Context)` inspects nativeLibraryDir without
 * calling `dlopen`/`System.loadLibrary`, avoiding ART crashes during status polling.
 */
public final class KirinkiLocalRecognizer {
    public interface DownloadListener {
        void onDownloadStateChanged(boolean downloading, int progress, boolean downloaded, String statusMessage);
    }

    private static final String MODEL_SUBDIR = "subtitle-models/kirinki-global";
    private static final String MODEL_FILE_NAME = "kirinki-global-v1.kbin";
    private static final String ZIP_FILE_NAME = "kirinki-global-v1.zip";

    private static final long MIN_ZIP_BYTES = 100L * 1024L * 1024L;
    private static final long MIN_MODEL_RAW_BYTES = 100L * 1024L * 1024L;
    private static final long ESTIMATED_ZIP_BYTES = 133_233_274L;

    private static final String[] MODEL_ZIP_URLS = new String[]{
            "https://hf-mirror.com/FeanorLabs/Kirinki-Global/resolve/main/portable/kirinki-global-v1.zip",
            "https://huggingface.co/FeanorLabs/Kirinki-Global/resolve/main/portable/kirinki-global-v1.zip"
    };

    private static final AtomicBoolean sDownloading = new AtomicBoolean(false);
    private static final AtomicBoolean sCancelRequested = new AtomicBoolean(false);
    private static volatile int sDownloadProgress = 0;
    private static volatile String sDownloadStatus = "";
    private static volatile Thread sDownloadThread = null;
    private static final CopyOnWriteArrayList<DownloadListener> sListeners = new CopyOnWriteArrayList<>();
    private static final Object LIBRARY_LOCK = new Object();
    private static volatile Boolean sLibraryAvailableCache = null;
    private static volatile String sLibraryLoadError = "";

    private static volatile String sLastRuntimeArch = "";
    private static volatile int sLastActiveThreads = 0;
    private static volatile long sLastInferMs = 0L;
    private static volatile float sLastAvgRtf = 0f;

    private final Object nativeLock = new Object();
    private long nativeHandle = 0L;
    private volatile String activeLanguage = "auto";
    private volatile boolean activeCleanMode = true;
    private volatile String activeArch = "";
    private volatile int activeThreads = 0;
    private volatile float avgRtf = 0f;
    private volatile String lastInitError = "";

    // Native JNI bridge entry points implemented by libkirinki_jni.so
    private static native long nativeCreate(String kbinPath, String language, int threads, boolean cleanMode);
    private static native String nativeTranscribePcm16(long handle, float[] pcm16k, String language, boolean cleanMode);
    private static native String nativeGetRuntimeInfo(long handle);
    private static native void nativeRelease(long handle);

    public static void addDownloadListener(DownloadListener listener) {
        if (listener != null && !sListeners.contains(listener)) {
            sListeners.add(listener);
        }
    }

    public static void removeDownloadListener(DownloadListener listener) {
        if (listener != null) {
            sListeners.remove(listener);
        }
    }

    private static void notifyDownloadListeners(Context ctx, String statusMessage) {
        sDownloadStatus = statusMessage != null ? statusMessage : "";
        boolean dl = sDownloading.get();
        int prog = sDownloadProgress;
        boolean ready = ctx != null && isModelDownloaded(ctx);
        for (DownloadListener l : sListeners) {
            try {
                l.onDownloadStateChanged(dl, prog, ready, sDownloadStatus);
            } catch (Exception ignored) {
            }
        }
    }

    public static boolean isLibraryAvailable() {
        Boolean cached = sLibraryAvailableCache;
        if (cached != null) return cached;
        synchronized (LIBRARY_LOCK) {
            cached = sLibraryAvailableCache;
            if (cached != null) return cached;
            boolean ok;
            try {
                try {
                    System.loadLibrary("c++_shared");
                } catch (Throwable ignored) {
                }
                System.loadLibrary("kirinki_jni");
                ok = true;
                sLibraryLoadError = "";
            } catch (Throwable t) {
                ok = false;
                String msg = t.getMessage();
                sLibraryLoadError = (msg != null && !msg.trim().isEmpty())
                        ? msg.trim()
                        : t.getClass().getSimpleName();
            }
            sLibraryAvailableCache = ok;
            return ok;
        }
    }

    public static String getLibraryLoadError() {
        return sLibraryLoadError != null ? sLibraryLoadError : "";
    }

    public static boolean isLibraryPackaged(Context context) {
        Boolean cached = sLibraryAvailableCache;
        if (cached != null) return cached;
        if (context == null) return false;
        try {
            String nativeDir = context.getApplicationInfo().nativeLibraryDir;
            if (nativeDir == null || nativeDir.isEmpty()) return false;
            return new File(nativeDir, "libkirinki_jni.so").isFile();
        } catch (Throwable ignored) {
            return false;
        }
    }

    public static File getModelDir(Context context) {
        return new File(context.getApplicationContext().getFilesDir(), MODEL_SUBDIR);
    }

    public static File getModelFile(Context context) {
        return new File(getModelDir(context), MODEL_FILE_NAME);
    }

    public static boolean isModelDownloaded(Context context) {
        if (context == null) return false;
        File model = getModelFile(context);
        return model.isFile() && model.length() >= MIN_MODEL_RAW_BYTES;
    }

    public static long getDownloadedSizeBytes(Context context) {
        if (context == null) return 0L;
        File model = getModelFile(context);
        return model.isFile() ? model.length() : 0L;
    }

    public static boolean isDownloading() {
        return sDownloading.get();
    }

    public static int getDownloadProgress() {
        return sDownloadProgress;
    }

    public static String getDownloadStatus() {
        return sDownloadStatus != null ? sDownloadStatus : "";
    }

    public static void cancelDownload(Context context) {
        sCancelRequested.set(true);
        Thread t = sDownloadThread;
        if (t != null) {
            t.interrupt();
        }
        notifyDownloadListeners(context, "已取消 Kirinki-Global 下载");
    }

    public static boolean deleteModel(Context context) {
        if (context == null) return false;
        cancelDownload(context);
        File dir = getModelDir(context);
        boolean ok = true;
        if (dir.isDirectory()) {
            File[] files = dir.listFiles();
            if (files != null) {
                for (File f : files) {
                    if (!f.delete()) {
                        ok = false;
                    }
                }
            }
        }
        sDownloadProgress = 0;
        notifyDownloadListeners(context, "已清理 Kirinki-Global 本地模型");
        return ok;
    }

    public static boolean startModelDownload(final Context context) {
        if (context == null) return false;
        final Context appCtx = context.getApplicationContext();
        if (isModelDownloaded(appCtx)) {
            sDownloadProgress = 100;
            notifyDownloadListeners(appCtx, "Kirinki-Global 12语模型已就绪");
            return true;
        }
        if (!sDownloading.compareAndSet(false, true)) {
            return true;
        }
        sCancelRequested.set(false);
        sDownloadProgress = 0;
        notifyDownloadListeners(appCtx, "正在连接 Kirinki-Global 镜像源...");

        Thread t = new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    File dir = getModelDir(appCtx);
                    if (!dir.exists() && !dir.mkdirs()) {
                        throw new IOException("无法创建 Kirinki-Global 模型目录");
                    }

                    File modelFile = getModelFile(appCtx);
                    if (!modelFile.isFile() || modelFile.length() < MIN_MODEL_RAW_BYTES) {
                        File zipFile = new File(dir, ZIP_FILE_NAME);
                        notifyDownloadListeners(appCtx, "正在下载 Kirinki-Global (~133MB)...");
                        downloadWithMirrors(MODEL_ZIP_URLS, zipFile, MIN_ZIP_BYTES, ESTIMATED_ZIP_BYTES, 0, 88, "Kirinki-Global", appCtx);
                        if (sCancelRequested.get()) {
                            //noinspection ResultOfMethodCallIgnored
                            zipFile.delete();
                            notifyDownloadListeners(appCtx, "已取消下载");
                            return;
                        }
                        sDownloadProgress = 91;
                        notifyDownloadListeners(appCtx, "正在解压 Kirinki-Global 权重包...");
                        extractKbinFromZipAtomic(zipFile, modelFile, MIN_MODEL_RAW_BYTES);
                    }

                    sDownloadProgress = 100;
                    sDownloading.set(false);
                    notifyDownloadListeners(
                            appCtx,
                            isLibraryPackaged(appCtx)
                                    ? "Kirinki-Global 12语模型已就绪"
                                    : "Kirinki-Global 权重已下载（需新版 APK 含 libkirinki_jni.so 后启用）"
                    );
                } catch (Exception e) {
                    sDownloading.set(false);
                    String msg = sCancelRequested.get()
                            ? "已取消下载"
                            : ("Kirinki-Global 下载失败：" + (e.getMessage() != null ? e.getMessage() : "网络异常"));
                    notifyDownloadListeners(appCtx, msg);
                } finally {
                    sDownloading.set(false);
                    sDownloadThread = null;
                }
            }
        }, "sf-kirinki-model-dl");
        t.setDaemon(true);
        t.setPriority(Thread.NORM_PRIORITY - 1);
        sDownloadThread = t;
        t.start();
        return true;
    }

    private static void extractKbinFromZipAtomic(File zipFile, File destFile, long minRawBytes) throws IOException {
        File tmpOut = new File(destFile.getParentFile(), destFile.getName() + ".tmp");
        boolean extracted = false;
        ZipInputStream zis = null;
        try {
            zis = new ZipInputStream(new BufferedInputStream(new FileInputStream(zipFile), 65536));
            ZipEntry entry;
            byte[] buf = new byte[65536];
            while ((entry = zis.getNextEntry()) != null) {
                if (entry.isDirectory()) {
                    zis.closeEntry();
                    continue;
                }
                String name = entry.getName();
                if (name == null || name.contains("..")) {
                    zis.closeEntry();
                    continue;
                }
                String lower = name.toLowerCase(Locale.US);
                if (lower.endsWith(MODEL_FILE_NAME) || lower.endsWith(".kbin")) {
                    OutputStream out = null;
                    try {
                        out = new BufferedOutputStream(new FileOutputStream(tmpOut, false), 65536);
                        int n;
                        while ((n = zis.read(buf)) != -1) {
                            if (sCancelRequested.get() || Thread.currentThread().isInterrupted()) {
                                throw new IOException("已取消");
                            }
                            out.write(buf, 0, n);
                        }
                        out.flush();
                        extracted = true;
                    } finally {
                        if (out != null) {
                            try {
                                out.close();
                            } catch (Exception ignored) {
                            }
                        }
                    }
                    zis.closeEntry();
                    break;
                }
                zis.closeEntry();
            }
        } finally {
            if (zis != null) {
                try {
                    zis.close();
                } catch (Exception ignored) {
                }
            }
        }

        if (!extracted) {
            //noinspection ResultOfMethodCallIgnored
            tmpOut.delete();
            throw new IOException("压缩包中未找到 kirinki-global-v1.kbin");
        }
        if (tmpOut.length() < minRawBytes) {
            //noinspection ResultOfMethodCallIgnored
            tmpOut.delete();
            throw new IOException("解压后的模型文件不完整");
        }
        if (destFile.exists() && !destFile.delete()) {
            //noinspection ResultOfMethodCallIgnored
            tmpOut.delete();
            throw new IOException("无法覆盖旧模型文件");
        }
        if (!tmpOut.renameTo(destFile)) {
            throw new IOException("保存解压模型失败");
        }
        //noinspection ResultOfMethodCallIgnored
        zipFile.delete();
    }

    private static void downloadWithMirrors(
            String[] urls,
            File destFile,
            long minValidBytes,
            long estimatedBytes,
            int basePercent,
            int spanPercent,
            String label,
            Context appCtx
    ) throws IOException {
        IOException lastErr = null;
        File tmpFile = new File(destFile.getParentFile(), destFile.getName() + ".tmp");
        for (int i = 0; i < urls.length; i++) {
            if (sCancelRequested.get()) {
                throw new IOException("已取消");
            }
            if (i > 0) {
                notifyDownloadListeners(appCtx, "正在切换 " + label + " 备用镜像源...");
            }
            try {
                downloadSingleFile(urls[i], tmpFile, minValidBytes, estimatedBytes, basePercent, spanPercent, label, appCtx);
                if (destFile.exists() && !destFile.delete()) {
                    throw new IOException("无法覆盖临时文件");
                }
                if (!tmpFile.renameTo(destFile)) {
                    throw new IOException("保存下载文件失败");
                }
                return;
            } catch (IOException ex) {
                lastErr = ex;
                if (sCancelRequested.get()) {
                    //noinspection ResultOfMethodCallIgnored
                    tmpFile.delete();
                    throw ex;
                }
            }
        }
        if (lastErr != null) throw lastErr;
        throw new IOException("所有镜像源下载失败");
    }

    private static void downloadSingleFile(
            String initialUrl,
            File tmpFile,
            long minValidBytes,
            long estimatedBytes,
            int basePercent,
            int spanPercent,
            String label,
            Context appCtx
    ) throws IOException {
        long existingBytes = tmpFile.isFile() ? tmpFile.length() : 0L;
        HttpURLConnection conn = openWithRedirects(initialUrl, existingBytes);
        try {
            int code = conn.getResponseCode();
            boolean resuming = (code == HttpURLConnection.HTTP_PARTIAL && existingBytes > 0L);
            if (code == 416) {
                conn.disconnect();
                //noinspection ResultOfMethodCallIgnored
                tmpFile.delete();
                existingBytes = 0L;
                conn = openWithRedirects(initialUrl, 0L);
                code = conn.getResponseCode();
                resuming = false;
            }
            if (code < 200 || code >= 300) {
                throw new IOException("HTTP " + code);
            }

            long contentLen = getContentLengthLongCompat(conn);
            long totalBytes = (resuming && contentLen > 0L)
                    ? existingBytes + contentLen
                    : (contentLen > 0L ? contentLen : estimatedBytes);

            long downloaded = resuming ? existingBytes : 0L;
            InputStream in = new BufferedInputStream(conn.getInputStream(), 32768);
            BufferedOutputStream out = new BufferedOutputStream(new FileOutputStream(tmpFile, resuming), 32768);
            try {
                byte[] buf = new byte[32768];
                int n;
                long lastReportMs = 0L;
                int lastReportedPct = -1;
                while ((n = in.read(buf)) != -1) {
                    if (sCancelRequested.get() || Thread.currentThread().isInterrupted()) {
                        throw new IOException("已取消");
                    }
                    out.write(buf, 0, n);
                    downloaded += n;
                    long now = System.currentTimeMillis();
                    int pct = basePercent + (int) Math.min(spanPercent, Math.round((downloaded * (double) spanPercent) / Math.max(1L, totalBytes)));
                    if (pct != lastReportedPct && (now - lastReportMs >= 260L || pct == basePercent + spanPercent)) {
                        lastReportMs = now;
                        lastReportedPct = pct;
                        sDownloadProgress = Math.max(0, Math.min(90, pct));
                        double doneMb = downloaded / (1024.0 * 1024.0);
                        double totMb = totalBytes / (1024.0 * 1024.0);
                        notifyDownloadListeners(
                                appCtx,
                                String.format(Locale.US, "下载 %s %d%% (%.1f/%.1f MB)", label, sDownloadProgress, doneMb, totMb)
                        );
                    }
                }
                out.flush();
            } finally {
                try {
                    out.close();
                } catch (Exception ignored) {
                }
                try {
                    in.close();
                } catch (Exception ignored) {
                }
            }

            if (tmpFile.length() < minValidBytes) {
                //noinspection ResultOfMethodCallIgnored
                tmpFile.delete();
                throw new IOException("下载文件不完整");
            }
        } finally {
            conn.disconnect();
        }
    }

    private static HttpURLConnection openWithRedirects(String initialUrl, long rangeOffset) throws IOException {
        String current = initialUrl;
        for (int hops = 0; hops < 6; hops++) {
            URL u = new URL(current);
            HttpURLConnection conn = ProxyRouter.openConnection(u, true);
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(12000);
            conn.setReadTimeout(30000);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36");
            conn.setRequestProperty("Accept", "*/*");
            if (rangeOffset > 0L) {
                conn.setRequestProperty("Range", "bytes=" + rangeOffset + "-");
            }
            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_PERM
                    || code == HttpURLConnection.HTTP_MOVED_TEMP
                    || code == HttpURLConnection.HTTP_SEE_OTHER
                    || code == 307
                    || code == 308) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null || loc.trim().isEmpty()) {
                    throw new IOException("重定向缺少目标地址");
                }
                current = new URL(u, loc.trim()).toString();
                continue;
            }
            return conn;
        }
        throw new IOException("重定向次数过多");
    }

    private static long getContentLengthLongCompat(HttpURLConnection conn) {
        try {
            String raw = conn.getHeaderField("Content-Length");
            if (raw != null && !raw.trim().isEmpty()) {
                return Long.parseLong(raw.trim());
            }
        } catch (Exception ignored) {
        }
        return conn.getContentLength();
    }

    public static String normalizeLanguage(String raw) {
        if (raw == null || raw.trim().isEmpty()) return "auto";
        String lower = raw.trim().toLowerCase(Locale.US);
        if ("yue".equals(lower)) return "zh";
        switch (lower) {
            case "auto":
            case "en":
            case "es":
            case "fr":
            case "de":
            case "it":
            case "pt":
            case "pl":
            case "zh":
            case "ja":
            case "ko":
            case "ar":
            case "vi":
                return lower;
            default:
                return "auto";
        }
    }

    public static String getLastRuntimeArch() {
        return sLastRuntimeArch != null ? sLastRuntimeArch : "";
    }

    public static int getLastActiveThreads() {
        return sLastActiveThreads;
    }

    public static long getLastInferMsStatic() {
        return sLastInferMs;
    }

    public static float getLastAvgRtfStatic() {
        return sLastAvgRtf;
    }

    public void setLanguage(String language) {
        String norm = normalizeLanguage(language);
        synchronized (nativeLock) {
            activeLanguage = norm;
        }
    }

    public void setCleanMode(boolean cleanMode) {
        synchronized (nativeLock) {
            activeCleanMode = cleanMode;
        }
    }

    public String getActiveArch() {
        return activeArch != null ? activeArch : "";
    }

    public int getActiveThreads() {
        return activeThreads;
    }

    public float getAvgRtf() {
        return avgRtf;
    }

    public String getLastInitError() {
        return lastInitError != null ? lastInitError : "";
    }

    public boolean isInitialized() {
        synchronized (nativeLock) {
            return nativeHandle != 0L;
        }
    }

    public boolean initIfReady(Context context, String language, int threads) {
        String normLang = normalizeLanguage(language);
        synchronized (nativeLock) {
            activeLanguage = normLang;
            if (nativeHandle != 0L) {
                return true;
            }
            lastInitError = "";
            if (!isModelDownloaded(context)) {
                lastInitError = "尚未下载 Kirinki-Global 12语模型 (~133MB)";
                return false;
            }
            if (!isLibraryAvailable()) {
                lastInitError = "当前安装包未打包 Kirinki 原生库 (libkirinki_jni.so)";
                return false;
            }
            try {
                int safeThreads = Math.max(0, Math.min(8, threads));
                long h = nativeCreate(
                        getModelFile(context).getAbsolutePath(),
                        normLang,
                        safeThreads,
                        activeCleanMode
                );
                if (h == 0L) {
                    lastInitError = "Kirinki-Global 模型初始化失败";
                    return false;
                }
                nativeHandle = h;
                parseAndStoreRuntimeInfo(h);
                return true;
            } catch (Throwable t) {
                lastInitError = t.getMessage() != null ? t.getMessage() : t.getClass().getSimpleName();
                nativeHandle = 0L;
                return false;
            }
        }
    }

    private void parseAndStoreRuntimeInfo(long handle) {
        try {
            String raw = nativeGetRuntimeInfo(handle);
            if (raw == null || raw.isEmpty()) return;
            String[] parts = raw.split("\\|");
            if (parts.length >= 1 && !parts[0].isEmpty()) {
                activeArch = parts[0];
                sLastRuntimeArch = parts[0];
            }
            if (parts.length >= 2) {
                try {
                    int t = Integer.parseInt(parts[1]);
                    if (t > 0) {
                        activeThreads = t;
                        sLastActiveThreads = t;
                    }
                } catch (NumberFormatException ignored) {
                }
            }
        } catch (Throwable ignored) {
        }
    }

    public String transcribe16kPcm16(byte[] pcm16Le, String language) {
        if (pcm16Le == null || pcm16Le.length < 3200) return "";
        int sampleCount = pcm16Le.length / 2;
        float[] samples = new float[sampleCount];
        for (int i = 0; i < sampleCount; i++) {
            int lo = pcm16Le[i * 2] & 0xFF;
            int hi = pcm16Le[i * 2 + 1];
            short s = (short) ((hi << 8) | lo);
            samples[i] = s / 32768.0f;
        }
        String normLang = (language != null && !language.isEmpty())
                ? normalizeLanguage(language)
                : activeLanguage;

        synchronized (nativeLock) {
            if (nativeHandle == 0L) return "";
            long t0 = System.nanoTime();
            try {
                String raw = nativeTranscribePcm16(nativeHandle, samples, normLang, activeCleanMode);
                long inferMs = Math.max(1L, (System.nanoTime() - t0) / 1_000_000L);
                float audioMs = Math.max(200f, (sampleCount * 1000f) / 16000f);
                float rtf = inferMs / audioMs;
                avgRtf = avgRtf <= 0f ? rtf : (avgRtf * 0.65f + rtf * 0.35f);
                sLastInferMs = inferMs;
                sLastAvgRtf = avgRtf;
                return SherpaLocalRecognizer.stripSubtitlePunctuation(raw != null ? raw.trim() : "");
            } catch (Throwable ignored) {
                return "";
            }
        }
    }

    public void release() {
        synchronized (nativeLock) {
            long h = nativeHandle;
            nativeHandle = 0L;
            if (h != 0L && isLibraryAvailable()) {
                try {
                    nativeRelease(h);
                } catch (Throwable ignored) {
                }
            }
        }
    }
}
