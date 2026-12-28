package com.streamforge.cloudstream;

import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import java.util.UUID;

/**
 * Persistent synchronous crash & fatal error logger for Android.
 *
 * Captures:
 * - Uncaught Java/Kotlin/Chromium-JNI exceptions via Thread.setDefaultUncaughtExceptionHandler
 * - Caught critical runtime errors (WebView render crashes, Media3 fatal errors, plugin faults)
 * - Mirrored Web/JS fatal errors sent from the JS crash logger
 *
 * Writes synchronously to internal app files so logs survive immediate process death ("应用已停止").
 */
public final class CrashLogManager {
    private static final String LOG_FILE_NAME = "sf_crash_logs_v1.json";
    private static final String PREFS_NAME = "sf_crash_meta_v1";
    private static final String KEY_UNREAD_COUNT = "unread_count";
    private static final String KEY_LAST_EXIT_TS = "last_exit_ts_v1";
    private static final String KEY_LAST_BREADCRUMB = "last_breadcrumb_v1";
    private static final String KEY_LAST_BREADCRUMB_TS = "last_breadcrumb_ts_v1";
    private static final int MAX_ENTRIES = 40;
    private static final int MAX_STACK_CHARS = 12000;
    private static final int MAX_MSG_CHARS = 1000;
    private static final int MAX_EXIT_TRACE_BYTES = 8 * 1024;

    private static final Object LOCK = new Object();
    private static volatile boolean sInstalled = false;
    private static volatile Context sAppContext = null;
    private static volatile Thread.UncaughtExceptionHandler sPreviousHandler = null;
    private static volatile String sLastBreadcrumb = "";
    private static volatile long sLastExitCheckAtMs = 0L;

    private CrashLogManager() {}

    public static void install(Context context) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext();
        if (appCtx == null) return;
        sAppContext = appCtx;
        synchronized (LOCK) {
            if (sInstalled) return;
            sInstalled = true;
            sPreviousHandler = Thread.getDefaultUncaughtExceptionHandler();
            Thread.setDefaultUncaughtExceptionHandler(new Thread.UncaughtExceptionHandler() {
                @Override
                public void uncaughtException(Thread thread, Throwable throwable) {
                    try {
                        recordThrowable(
                                appCtx,
                                "native_crash",
                                "fatal",
                                throwable != null ? throwable.getClass().getName() : "UncaughtException",
                                throwable,
                                thread != null ? thread.getName() : "unknown"
                        );
                    } catch (Throwable ignored) {
                        // Never mask the original crash
                    }
                    Thread.UncaughtExceptionHandler prev = sPreviousHandler;
                    if (prev != null && prev != this) {
                        prev.uncaughtException(thread, throwable);
                    } else {
                        android.os.Process.killProcess(android.os.Process.myPid());
                        System.exit(10);
                    }
                }
            });
        }
        recordHistoricalProcessExits(appCtx, true);
    }

    public static void recordLifecycleBreadcrumb(Context context, String state) {
        recordLifecycleBreadcrumb(context, state, false);
    }

    public static void recordLifecycleBreadcrumb(Context context, String state, boolean syncFlush) {
        Context ctx = context != null ? context.getApplicationContext() : sAppContext;
        if (ctx == null || state == null) return;
        String clean = truncate(sanitizeSecrets(state.trim()), 240);
        if (clean.isEmpty() || clean.equals(sLastBreadcrumb)) return;
        sLastBreadcrumb = clean;
        try {
            SharedPreferences.Editor editor = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .edit()
                    .putString(KEY_LAST_BREADCRUMB, clean)
                    .putLong(KEY_LAST_BREADCRUMB_TS, System.currentTimeMillis());
            if (syncFlush) {
                editor.commit();
            } else {
                editor.apply();
            }
        } catch (Throwable ignored) {
        }
    }

    public static void recordHistoricalProcessExits(Context context) {
        recordHistoricalProcessExits(context, false);
    }

    private static void recordHistoricalProcessExits(Context context, boolean force) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return;
        Context ctx = context != null ? context.getApplicationContext() : sAppContext;
        if (ctx == null) return;
        long now = System.currentTimeMillis();
        if (!force && (now - sLastExitCheckAtMs) < 15_000L) return;
        sLastExitCheckAtMs = now;
        synchronized (LOCK) {
            try {
                ActivityManager am = (ActivityManager) ctx.getSystemService(Context.ACTIVITY_SERVICE);
                if (am == null) return;
                List<ApplicationExitInfo> reasons = am.getHistoricalProcessExitReasons(ctx.getPackageName(), 0, 8);
                if (reasons == null || reasons.isEmpty()) return;

                SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                long lastSeenTs = prefs.getLong(KEY_LAST_EXIT_TS, 0L);
                String lastBreadcrumb = prefs.getString(KEY_LAST_BREADCRUMB, "");
                long lastBreadcrumbTs = prefs.getLong(KEY_LAST_BREADCRUMB_TS, 0L);
                long maxTs = lastSeenTs;
                boolean addedAny = false;

                // Process oldest -> newest so newest appears on top
                for (int i = reasons.size() - 1; i >= 0; i--) {
                    ApplicationExitInfo info = reasons.get(i);
                    if (info == null) continue;
                    long ts = info.getTimestamp();
                    if (ts <= lastSeenTs) continue;
                    if (ts > maxTs) maxTs = ts;

                    int reason = info.getReason();
                    if (reason == ApplicationExitInfo.REASON_EXIT_SELF && info.getStatus() == 0) {
                        continue;
                    }
                    // Skip routine app-update / package-state kills (API 34: 15=PACKAGE_STATE_CHANGE, 16=PACKAGE_UPDATED)
                    if (reason == 15 || reason == 16) {
                        continue;
                    }
                    String desc = info.getDescription();
                    String procName = info.getProcessName();
                    // Skip benign Chromium WebView isolated renderer child reclamation ("isolated not needed")
                    if (reason == ApplicationExitInfo.REASON_OTHER && info.getStatus() == 0) {
                        String lowerDesc = desc != null ? desc.toLowerCase(Locale.ROOT) : "";
                        String lowerProc = procName != null ? procName.toLowerCase(Locale.ROOT) : "";
                        if (lowerDesc.contains("isolated not needed")
                                || lowerProc.contains(":sandboxed_process")
                                || lowerProc.contains("webview_service")) {
                            continue;
                        }
                    }

                    String reasonZh = formatExitReasonZh(reason);
                    String importanceZh = formatImportanceZh(info.getImportance());
                    long pssMb = Math.round(info.getPss() / 1024.0);
                    long rssMb = Math.round(info.getRss() / 1024.0);
                    boolean abnormal = isAbnormalExitReason(reason);

                    StringBuilder msg = new StringBuilder();
                    msg.append(reasonZh);
                    if (pssMb > 0 || rssMb > 0) {
                        msg.append(" · 内存 PSS ").append(pssMb).append("MB / RSS ").append(rssMb).append("MB");
                    }
                    if (!importanceZh.isEmpty()) {
                        msg.append(" · 进程状态: ").append(importanceZh);
                    }
                    if (desc != null && !desc.trim().isEmpty()) {
                        msg.append(" · ").append(desc.trim());
                    }

                    StringBuilder details = new StringBuilder();
                    details.append("exitReason=").append(reason).append(" (").append(reasonZh).append(")\n");
                    details.append("status=").append(info.getStatus()).append(" · importance=").append(info.getImportance()).append(" (").append(importanceZh).append(")\n");
                    if (procName != null && !procName.trim().isEmpty()) {
                        details.append("process=").append(procName.trim()).append("\n");
                    }
                    details.append("pssKB=").append(info.getPss()).append(" · rssKB=").append(info.getRss()).append(" · pid=").append(info.getPid()).append("\n");
                    if (!lastBreadcrumb.isEmpty() && lastBreadcrumbTs > 0L && Math.abs(ts - lastBreadcrumbTs) <= 6L * 3600_000L) {
                        details.append("lastState=").append(lastBreadcrumb).append(" (@").append(formatIsoMs(lastBreadcrumbTs)).append(")\n");
                    }
                    String trace = readExitTraceSafe(info);
                    if (!trace.isEmpty()) {
                        details.append("\n").append(trace);
                    }

                    recordEntryAtUnsafe(
                            ctx,
                            "process_exit",
                            abnormal ? "fatal" : "error",
                            reasonZh,
                            msg.toString(),
                            details.toString(),
                            "system-exit",
                            ts,
                            abnormal
                    );
                    addedAny = true;
                }

                if (maxTs > lastSeenTs || addedAny) {
                    prefs.edit().putLong(KEY_LAST_EXIT_TS, maxTs).commit();
                }
            } catch (Throwable ignored) {
                // Never break startup if OEM ROM restricts exit info
            }
        }
    }

    private static String readExitTraceSafe(ApplicationExitInfo info) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R || info == null) return "";
        InputStream in = null;
        try {
            in = info.getTraceInputStream();
            if (in == null) return "";
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[1024];
            int total = 0;
            int n;
            while (total < MAX_EXIT_TRACE_BYTES && (n = in.read(buf, 0, Math.min(buf.length, MAX_EXIT_TRACE_BYTES - total))) >= 0) {
                if (n == 0) continue;
                bos.write(buf, 0, n);
                total += n;
            }
            return bos.toString(StandardCharsets.UTF_8.name()).trim();
        } catch (Throwable ignored) {
            return "";
        } finally {
            if (in != null) {
                try {
                    in.close();
                } catch (Throwable ignored) {
                }
            }
        }
    }

    private static boolean isAbnormalExitReason(int reason) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return false;
        return reason == ApplicationExitInfo.REASON_LOW_MEMORY
                || reason == ApplicationExitInfo.REASON_CRASH_NATIVE
                || reason == ApplicationExitInfo.REASON_CRASH
                || reason == ApplicationExitInfo.REASON_ANR
                || reason == ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE
                || reason == ApplicationExitInfo.REASON_INITIALIZATION_FAILURE
                || reason == ApplicationExitInfo.REASON_UNKNOWN;
    }

    private static String formatExitReasonZh(int reason) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return "系统退出";
        switch (reason) {
            case ApplicationExitInfo.REASON_LOW_MEMORY:
                return "系统内存不足清理 (LMK)";
            case ApplicationExitInfo.REASON_CRASH_NATIVE:
                return "原生底层崩溃 (SIGSEGV/JNI)";
            case ApplicationExitInfo.REASON_CRASH:
                return "Java 异常闪退";
            case ApplicationExitInfo.REASON_ANR:
                return "应用无响应 (ANR)";
            case ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE:
                return "后台资源占用超限被杀";
            case ApplicationExitInfo.REASON_USER_REQUESTED:
                return "划卡/用户手动关闭";
            case ApplicationExitInfo.REASON_USER_STOPPED:
                return "系统强停/用户停止";
            case ApplicationExitInfo.REASON_SIGNALED:
                return "收到系统终止信号 (SIGKILL/SIGTERM)";
            case ApplicationExitInfo.REASON_PERMISSION_CHANGE:
                return "权限变更导致重启";
            case ApplicationExitInfo.REASON_INITIALIZATION_FAILURE:
                return "启动初始化失败";
            case ApplicationExitInfo.REASON_DEPENDENCY_DIED:
                return "依赖进程退出";
            case ApplicationExitInfo.REASON_OTHER:
                return "系统其他原因清理";
            default:
                return "未知系统退出 (code=" + reason + ")";
        }
    }

    private static String formatImportanceZh(int importance) {
        switch (importance) {
            case ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND:
                return "前台运行";
            case ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND_SERVICE:
                return "前台服务(悬浮播放)";
            case ActivityManager.RunningAppProcessInfo.IMPORTANCE_VISIBLE:
                return "可见窗口";
            case ActivityManager.RunningAppProcessInfo.IMPORTANCE_PERCEPTIBLE:
                return "可感知后台";
            case ActivityManager.RunningAppProcessInfo.IMPORTANCE_SERVICE:
                return "普通后台服务";
            case ActivityManager.RunningAppProcessInfo.IMPORTANCE_CACHED:
                return "后台缓存进程";
            default:
                return "importance=" + importance;
        }
    }

    public static String getAppVersion(Context context) {
        if (context == null) return "";
        try {
            PackageManager pm = context.getPackageManager();
            PackageInfo pi = pm.getPackageInfo(context.getPackageName(), 0);
            String name = pi.versionName != null ? pi.versionName : "";
            long code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? pi.getLongVersionCode()
                    : pi.versionCode;
            return name.isEmpty() ? String.valueOf(code) : (name + " (" + code + ")");
        } catch (Throwable ignored) {
            return "";
        }
    }

    public static void recordThrowable(
            Context context,
            String source,
            String level,
            String title,
            Throwable throwable,
            String threadName
    ) {
        Context ctx = context != null ? context.getApplicationContext() : sAppContext;
        if (ctx == null) return;
        String message = "";
        String stack = "";
        if (throwable != null) {
            message = throwable.getMessage() != null ? throwable.getMessage() : throwable.toString();
            try {
                StringWriter sw = new StringWriter();
                PrintWriter pw = new PrintWriter(sw);
                throwable.printStackTrace(pw);
                pw.flush();
                stack = sw.toString();
            } catch (Throwable ignored) {
                stack = throwable.toString();
            }
        }
        String safeTitle = (title != null && !title.trim().isEmpty())
                ? title.trim()
                : (throwable != null ? throwable.getClass().getSimpleName() : "UnknownError");
        recordEntry(ctx, source, level, safeTitle, message, stack, threadName);
    }

    public static void recordEntry(
            Context context,
            String source,
            String level,
            String title,
            String message,
            String stack,
            String threadName
    ) {
        Context ctx = context != null ? context.getApplicationContext() : sAppContext;
        if (ctx == null) return;
        synchronized (LOCK) {
            recordEntryAtUnsafe(
                    ctx,
                    source,
                    level,
                    title,
                    message,
                    stack,
                    threadName,
                    System.currentTimeMillis(),
                    "fatal".equalsIgnoreCase(level)
                            || "native_crash".equalsIgnoreCase(source)
                            || "webview_crash".equalsIgnoreCase(source)
            );
        }
    }

    private static void recordEntryAtUnsafe(
            Context ctx,
            String source,
            String level,
            String title,
            String message,
            String stack,
            String threadName,
            long timestampMs,
            boolean bumpUnread
    ) {
        try {
            JSONArray existing = readArrayUnsafe(ctx);
            JSONObject entry = new JSONObject();
            entry.put("id", "an-" + timestampMs + "-" + UUID.randomUUID().toString().substring(0, 6));
            entry.put("timestamp", formatIsoMs(timestampMs));
            entry.put("timestampMs", timestampMs);
            entry.put("source", source != null && !source.isEmpty() ? source : "native_crash");
            entry.put("level", level != null && !level.isEmpty() ? level : "fatal");
            entry.put("title", truncate(sanitizeSecrets(title), 160));
            entry.put("message", truncate(sanitizeSecrets(message), MAX_MSG_CHARS));
            entry.put("stack", truncate(sanitizeSecrets(stack), MAX_STACK_CHARS));
            entry.put("thread", threadName != null ? threadName : Thread.currentThread().getName());
            entry.put("device", buildDeviceSummary());
            entry.put("appVersion", getAppVersion(ctx));

            JSONArray next = new JSONArray();
            next.put(entry);
            int limit = Math.min(existing.length(), MAX_ENTRIES - 1);
            for (int i = 0; i < limit; i++) {
                JSONObject item = existing.optJSONObject(i);
                if (item != null) next.put(item);
            }

            writeArrayUnsafe(ctx, next);
            if (bumpUnread) {
                SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                int cur = prefs.getInt(KEY_UNREAD_COUNT, 0);
                prefs.edit().putInt(KEY_UNREAD_COUNT, Math.min(99, cur + 1)).commit();
            }
        } catch (Throwable ignored) {
            // Swallow to avoid secondary crash loops
        }
    }

    public static JSONArray getLogs(Context context) {
        Context ctx = context != null ? context.getApplicationContext() : sAppContext;
        if (ctx == null) return new JSONArray();
        recordHistoricalProcessExits(ctx, false);
        synchronized (LOCK) {
            return readArrayUnsafe(ctx);
        }
    }

    public static int getUnreadCount(Context context) {
        Context ctx = context != null ? context.getApplicationContext() : sAppContext;
        if (ctx == null) return 0;
        try {
            return ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).getInt(KEY_UNREAD_COUNT, 0);
        } catch (Throwable ignored) {
            return 0;
        }
    }

    public static void markRead(Context context) {
        Context ctx = context != null ? context.getApplicationContext() : sAppContext;
        if (ctx == null) return;
        try {
            ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .edit()
                    .putInt(KEY_UNREAD_COUNT, 0)
                    .apply();
        } catch (Throwable ignored) {
        }
    }

    public static void clearLogs(Context context) {
        Context ctx = context != null ? context.getApplicationContext() : sAppContext;
        if (ctx == null) return;
        synchronized (LOCK) {
            try {
                File file = new File(ctx.getFilesDir(), LOG_FILE_NAME);
                if (file.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    file.delete();
                }
                ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                        .edit()
                        .putInt(KEY_UNREAD_COUNT, 0)
                        .commit();
            } catch (Throwable ignored) {
            }
        }
    }

    public static String buildDeviceSummary() {
        String manufacturer = Build.MANUFACTURER != null ? Build.MANUFACTURER : "";
        String model = Build.MODEL != null ? Build.MODEL : "";
        String rel = Build.VERSION.RELEASE != null ? Build.VERSION.RELEASE : "";
        return (manufacturer + " " + model).trim() + " · Android " + rel + " (API " + Build.VERSION.SDK_INT + ")";
    }

    private static JSONArray readArrayUnsafe(Context ctx) {
        File file = new File(ctx.getFilesDir(), LOG_FILE_NAME);
        if (!file.isFile() || file.length() == 0) return new JSONArray();
        FileInputStream fis = null;
        try {
            fis = new FileInputStream(file);
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int n;
            while ((n = fis.read(buf)) >= 0) {
                bos.write(buf, 0, n);
            }
            String json = bos.toString(StandardCharsets.UTF_8.name());
            return new JSONArray(json);
        } catch (Throwable ignored) {
            return new JSONArray();
        } finally {
            if (fis != null) {
                try {
                    fis.close();
                } catch (Throwable ignored) {}
            }
        }
    }

    private static void writeArrayUnsafe(Context ctx, JSONArray arr) {
        File target = new File(ctx.getFilesDir(), LOG_FILE_NAME);
        File tmp = new File(ctx.getFilesDir(), LOG_FILE_NAME + ".tmp");
        FileOutputStream fos = null;
        try {
            byte[] data = arr.toString().getBytes(StandardCharsets.UTF_8);
            fos = new FileOutputStream(tmp, false);
            fos.write(data);
            fos.flush();
            try {
                fos.getFD().sync();
            } catch (Throwable ignored) {}
            fos.close();
            fos = null;
            if (!tmp.renameTo(target)) {
                // Fallback direct write
                FileOutputStream direct = new FileOutputStream(target, false);
                direct.write(data);
                direct.flush();
                try {
                    direct.getFD().sync();
                } catch (Throwable ignored) {}
                direct.close();
                //noinspection ResultOfMethodCallIgnored
                tmp.delete();
            }
        } catch (Throwable ignored) {
            //noinspection ResultOfMethodCallIgnored
            tmp.delete();
        } finally {
            if (fos != null) {
                try {
                    fos.close();
                } catch (Throwable ignored) {}
            }
        }
    }

    private static String sanitizeSecrets(String raw) {
        if (raw == null || raw.isEmpty()) return "";
        String out = raw;
        out = out.replaceAll("(?i)(authorization\\s*[:=]\\s*bearer\\s+)[a-z0-9._\\-]+", "$1[REDACTED]");
        out = out.replaceAll("(?i)(cookie\\s*[:=]\\s*)[^\\r\\n]+", "$1[REDACTED]");
        out = out.replaceAll("(?i)(token|password|secret|api[_-]?key)=([^&\\s\"']+)", "$1=[REDACTED]");
        return out;
    }

    private static String truncate(String s, int maxLen) {
        if (s == null) return "";
        if (s.length() <= maxLen) return s;
        return s.substring(0, maxLen) + "\n...[truncated]";
    }

    private static String formatIsoMs(long timestampMs) {
        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        sdf.setTimeZone(TimeZone.getTimeZone("UTC"));
        return sdf.format(new Date(timestampMs));
    }
}
