package com.streamforge.cloudstream;

import android.util.Log;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Lightweight loopback HTTP/1.1 streaming proxy (127.0.0.1 only) for progressive
 * video playback (MP4/WebM/MOV/download endpoints) and <canvas> frame slicing inside
 * Android WebView. Injects Referer/Origin/User-Agent/Cookie, follows redirects,
 * streams HTTP 206 Range responses without buffering whole files in RAM, routes
 * upstream requests through ProxyRouter (SOCKS5), accelerates large progressive
 * streams with a bounded 3-worker sliding Range window, and adds CORS headers so
 * cross-origin frame capture and Web Audio tapping work seamlessly.
 */
public final class LocalMediaProxy {
    private static final String TAG = "StreamForgeLocalProxy";
    private static final int MAX_ENTRIES = 64;
    private static final int MAX_REDIRECTS = 6;
    private static final int CONNECT_TIMEOUT_MS = 12000;
    private static final int READ_TIMEOUT_MS = 40000;
    private static final int STREAM_BUFFER_SIZE = 65536;
    private static final int MAX_REQUEST_HEADER_BYTES = 32768;
    private static final long PARALLEL_MIN_BYTES = 4L * 1024L * 1024L;
    private static final int PARALLEL_CHUNK_SIZE = 2 * 1024 * 1024;
    private static final int PARALLEL_WORKERS = 2;
    private static final int PARALLEL_WINDOW_SLOTS = 5;
    private static final int PARALLEL_CHUNK_MAX_RETRIES = 2;
    private static final Pattern RANGE_BYTES_PATTERN =
            Pattern.compile("(?i)bytes\\s*=\\s*(\\d+)-(\\d*)");
    private static final Pattern CONTENT_RANGE_PATTERN =
            Pattern.compile("(?i)^bytes\\s+(\\d+)-(\\d+)/(\\d+|\\*)");
    private static final Pattern CONTENT_RANGE_TOTAL_PATTERN =
            Pattern.compile("(?i)^bytes\\s+(?:\\*|\\d+-\\d+)/(\\d+)");

    private static final LocalMediaProxy INSTANCE = new LocalMediaProxy();

    private final Object serverLock = new Object();
    private final Object entriesLock = new Object();
    private final LinkedHashMap<String, ProxyEntry> entries = new LinkedHashMap<>();
    private final LinkedHashMap<String, String> keyToId = new LinkedHashMap<>();
    private final AtomicInteger nextId = new AtomicInteger(1);
    private final SecureRandom secureRandom = new SecureRandom();

    private volatile ServerSocket serverSocket;
    private volatile ExecutorService executor;
    private volatile Thread acceptThread;
    private volatile int listenPort = 0;
    private volatile String sessionToken = "";
    private volatile boolean running = false;

    private LocalMediaProxy() {}

    public static LocalMediaProxy getInstance() {
        return INSTANCE;
    }

    private static final class ProxyEntry {
        final String id;
        final String key;
        final String url;
        final String referer;
        final String origin;
        final String userAgent;
        final String cookie;
        final boolean useProxy;
        final String fileName;
        final String defaultContentType;
        volatile String detectedMime = "";
        volatile String detectedContainer = "";

        ProxyEntry(
                String id,
                String key,
                String url,
                String referer,
                String origin,
                String userAgent,
                String cookie,
                boolean useProxy,
                String fileName,
                String defaultContentType
        ) {
            this.id = id;
            this.key = key;
            this.url = url;
            this.referer = referer;
            this.origin = origin;
            this.userAgent = userAgent;
            this.cookie = cookie;
            this.useProxy = useProxy;
            this.fileName = fileName;
            this.defaultContentType = defaultContentType;
        }
    }

    private void ensureStarted() throws IOException {
        if (running && serverSocket != null && listenPort > 0) {
            return;
        }
        synchronized (serverLock) {
            if (running && serverSocket != null && listenPort > 0) {
                return;
            }
            byte[] tokenBytes = new byte[12];
            secureRandom.nextBytes(tokenBytes);
            StringBuilder sb = new StringBuilder(24);
            for (byte b : tokenBytes) {
                sb.append(String.format(Locale.ROOT, "%02x", b & 0xFF));
            }
            sessionToken = sb.toString();

            ServerSocket ss = new ServerSocket(0, 32, InetAddress.getByName("127.0.0.1"));
            serverSocket = ss;
            listenPort = ss.getLocalPort();
            executor = Executors.newCachedThreadPool();
            running = true;

            Thread t = new Thread(new Runnable() {
                @Override
                public void run() {
                    acceptLoop();
                }
            }, "sf-local-media-proxy");
            t.setDaemon(true);
            acceptThread = t;
            t.start();
        }
    }

    private void acceptLoop() {
        while (running) {
            ServerSocket ss = serverSocket;
            if (ss == null || ss.isClosed()) {
                break;
            }
            try {
                final Socket client = ss.accept();
                ExecutorService pool = executor;
                if (pool != null && !pool.isShutdown()) {
                    pool.submit(new Runnable() {
                        @Override
                        public void run() {
                            handleClient(client);
                        }
                    });
                } else {
                    safeClose(client);
                }
            } catch (IOException e) {
                if (!running) break;
            }
        }
    }

    /**
     * Registers a remote progressive video URL and returns its authenticated loopback proxy URL.
     */
    public String register(
            String rawUrl,
            String rawReferer,
            String rawOrigin,
            String rawUserAgent,
            String rawCookie,
            boolean useProxy,
            String rawFileName
    ) throws IOException {
        if (!isAllowedRemoteHttpUrl(rawUrl)) {
            throw new IOException("Only remote http/https stream URLs are allowed");
        }
        ensureStarted();

        String cleanUrl = rawUrl.trim();
        String referer = sanitizeHeaderValue(rawReferer);
        String origin = sanitizeHeaderValue(rawOrigin);
        String userAgent = sanitizeHeaderValue(rawUserAgent);
        String cookie = sanitizeHeaderValue(rawCookie);
        String fileName = sanitizeFileName(rawFileName, cleanUrl);
        String defaultContentType = guessVideoMimeFromFileName(fileName, cleanUrl);

        String dedupeKey = cleanUrl + "\n" + referer + "\n" + origin + "\n" + userAgent + "\n"
                + (useProxy ? "1" : "0") + "\n" + cookie.hashCode();

        String id;
        synchronized (entriesLock) {
            String existingId = keyToId.get(dedupeKey);
            if (existingId != null && entries.containsKey(existingId)) {
                ProxyEntry prev = entries.remove(existingId);
                entries.put(existingId, prev);
                id = existingId;
            } else {
                id = Integer.toHexString(nextId.getAndIncrement());
                ProxyEntry entry = new ProxyEntry(
                        id,
                        dedupeKey,
                        cleanUrl,
                        referer,
                        origin,
                        userAgent,
                        cookie,
                        useProxy,
                        fileName,
                        defaultContentType
                );
                entries.put(id, entry);
                keyToId.put(dedupeKey, id);
                while (entries.size() > MAX_ENTRIES) {
                    Iterator<Map.Entry<String, ProxyEntry>> it = entries.entrySet().iterator();
                    if (!it.hasNext()) break;
                    Map.Entry<String, ProxyEntry> eldest = it.next();
                    keyToId.remove(eldest.getValue().key);
                    it.remove();
                }
            }
        }

        return "http://127.0.0.1:" + listenPort + "/" + sessionToken + "/" + id + "/" + fileName;
    }

    private void handleClient(Socket client) {
        HttpURLConnection conn = null;
        InputStream upstreamIn = null;
        try {
            client.setSoTimeout(READ_TIMEOUT_MS);
            client.setTcpNoDelay(true);
            InputStream rawIn = new BufferedInputStream(client.getInputStream(), 8192);
            OutputStream out = new BufferedOutputStream(client.getOutputStream(), STREAM_BUFFER_SIZE);

            String headerBlock = readHttpHeaderBlock(rawIn);
            if (headerBlock == null || headerBlock.isEmpty()) {
                return;
            }
            String[] lines = headerBlock.split("\r\n");
            if (lines.length == 0) {
                return;
            }
            String[] reqParts = lines[0].split(" ");
            if (reqParts.length < 2) {
                sendSimpleError(out, 400, "Bad Request", "Malformed request line");
                return;
            }

            String method = reqParts[0].toUpperCase(Locale.ROOT);
            String path = reqParts[1];
            int qIdx = path.indexOf('?');
            if (qIdx >= 0) path = path.substring(0, qIdx);

            if ("OPTIONS".equals(method)) {
                sendCorsPreflight(out);
                return;
            }
            if (!"GET".equals(method) && !"HEAD".equals(method)) {
                sendSimpleError(out, 405, "Method Not Allowed", "Only GET/HEAD/OPTIONS supported");
                return;
            }

            // Parse /<token>/<id>/<filename>
            String[] segs = path.startsWith("/") ? path.substring(1).split("/", 4) : path.split("/", 4);
            if (segs.length < 2 || !constantTimeEquals(sessionToken, segs[0])) {
                sendSimpleError(out, 403, "Forbidden", "Invalid session token");
                return;
            }
            ProxyEntry entry;
            synchronized (entriesLock) {
                entry = entries.get(segs[1]);
            }
            if (entry == null) {
                sendSimpleError(out, 404, "Not Found", "Stream entry expired");
                return;
            }

            String rangeHeader = null;
            for (int i = 1; i < lines.length; i++) {
                String line = lines[i];
                int colon = line.indexOf(':');
                if (colon <= 0) continue;
                String name = line.substring(0, colon).trim().toLowerCase(Locale.ROOT);
                String val = sanitizeHeaderValue(line.substring(colon + 1));
                if ("range".equals(name) && !val.isEmpty()) {
                    rangeHeader = val;
                }
            }

            String currentUrl = entry.url;
            String initialHost = extractHostLower(entry.url);
            int statusCode = 0;
            String activeRange = rangeHeader;
            for (int boundedAttempt = 0; boundedAttempt < 2; boundedAttempt++) {
                currentUrl = entry.url;
                statusCode = 0;
                for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
                    if (!isAllowedRemoteHttpUrl(currentUrl)) {
                        sendSimpleError(out, 502, "Bad Gateway", "Blocked redirect target");
                        return;
                    }
                    URL target = new URL(currentUrl);
                    conn = ProxyRouter.openConnection(target, entry.useProxy);
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
                    conn.setReadTimeout(READ_TIMEOUT_MS);
                    conn.setUseCaches(false);
                    conn.setRequestMethod(method);

                    conn.setRequestProperty("Accept", "*/*");
                    conn.setRequestProperty("Accept-Encoding", "identity");
                    if (!entry.userAgent.isEmpty()) {
                        conn.setRequestProperty("User-Agent", entry.userAgent);
                    }
                    if (!entry.referer.isEmpty()) {
                        conn.setRequestProperty("Referer", entry.referer);
                    }
                    if (!entry.origin.isEmpty()) {
                        conn.setRequestProperty("Origin", entry.origin);
                    }
                    if (!entry.cookie.isEmpty() && shouldSendCookieToHost(initialHost, extractHostLower(currentUrl))) {
                        conn.setRequestProperty("Cookie", entry.cookie);
                    }
                    if (activeRange != null) {
                        conn.setRequestProperty("Range", activeRange);
                    }

                    statusCode = conn.getResponseCode();
                    if (statusCode == 301 || statusCode == 302 || statusCode == 303
                            || statusCode == 307 || statusCode == 308) {
                        String location = conn.getHeaderField("Location");
                        conn.disconnect();
                        conn = null;
                        if (location == null || location.trim().isEmpty()) {
                            sendSimpleError(out, 502, "Bad Gateway", "Redirect missing Location");
                            return;
                        }
                        currentUrl = new URL(target, location.trim()).toString();
                        continue;
                    }
                    break;
                }

                if (conn != null && statusCode == 416 && boundedAttempt == 0 && "GET".equals(method) && activeRange != null) {
                    Matcher rm = RANGE_BYTES_PATTERN.matcher(activeRange.trim());
                    if (rm.find()) {
                        try {
                            long reqStart = Long.parseLong(rm.group(1));
                            String reqEndStr = rm.group(2);
                            long totalLen = parseContentRangeTotal(conn.getHeaderField("Content-Range"));
                            boolean isOpenEndedOrMid = (reqEndStr == null || reqEndStr.isEmpty())
                                    && (totalLen <= 0L || reqStart < totalLen);
                            if (reqStart >= 0L && isOpenEndedOrMid) {
                                long spanEnd = (totalLen > 0L)
                                        ? Math.min(totalLen - 1L, reqStart + (long) PARALLEL_CHUNK_SIZE - 1L)
                                        : (reqStart + (long) PARALLEL_CHUNK_SIZE - 1L);
                                activeRange = "bytes=" + reqStart + "-" + spanEnd;
                                conn.disconnect();
                                conn = null;
                                continue;
                            }
                        } catch (NumberFormatException ignored) {}
                    }
                }
                break;
            }

            if (conn == null) {
                sendSimpleError(out, 502, "Bad Gateway", "Too many redirects");
                return;
            }

            String reason = conn.getResponseMessage();
            if (reason == null || reason.isEmpty()) {
                reason = statusCode == 206 ? "Partial Content" : statusCode == 200 ? "OK" : "Status";
            }
            reason = sanitizeHeaderValue(reason);

            String rawContentType = sanitizeHeaderValue(conn.getHeaderField("Content-Type"));
            String contentRange = sanitizeHeaderValue(conn.getHeaderField("Content-Range"));
            String acceptRanges = sanitizeHeaderValue(conn.getHeaderField("Accept-Ranges"));
            String contentLength = sanitizeHeaderValue(conn.getHeaderField("Content-Length"));
            long parsedContentLength = -1L;
            if (!contentLength.isEmpty()) {
                try {
                    parsedContentLength = Long.parseLong(contentLength);
                } catch (NumberFormatException ignored) {}
            }
            if (parsedContentLength < 0L) {
                long clLong = getContentLengthCompat(conn);
                if (clLong >= 0L) {
                    parsedContentLength = clLong;
                    contentLength = String.valueOf(clLong);
                }
            }

            byte[] sniffPeek = null;
            int sniffPeekLen = 0;
            boolean isStartOfStream = rangeHeader == null
                    || rangeHeader.toLowerCase(Locale.ROOT).startsWith("bytes=0-");
            boolean upstreamIsGeneric = isGenericBinaryMime(rawContentType);
            if (!"HEAD".equals(method) && statusCode >= 200 && statusCode < 300) {
                upstreamIn = conn.getInputStream();
                if (upstreamIn != null && isStartOfStream && (entry.detectedContainer.isEmpty() || upstreamIsGeneric)) {
                    byte[] peekBuf = new byte[512];
                    int totalRead = 0;
                    while (totalRead < peekBuf.length) {
                        int r = upstreamIn.read(peekBuf, totalRead, peekBuf.length - totalRead);
                        if (r <= 0) break;
                        totalRead += r;
                        if (totalRead >= 192) break;
                    }
                    if (totalRead > 0) {
                        sniffPeek = peekBuf;
                        sniffPeekLen = totalRead;
                        String[] detected = sniffMediaContainer(peekBuf, totalRead);
                        if (detected != null) {
                            entry.detectedContainer = detected[0];
                            entry.detectedMime = detected[1];
                        }
                    }
                }
            } else if (!"HEAD".equals(method) && statusCode >= 400) {
                upstreamIn = conn.getErrorStream();
            }

            String detectedContainer = entry.detectedContainer;
            if (detectedContainer.isEmpty()) {
                detectedContainer = inferContainerFromMime(rawContentType);
            }
            String contentType = !entry.detectedMime.isEmpty()
                    ? entry.detectedMime
                    : resolveEffectiveContentType(rawContentType, entry.defaultContentType);

            StringBuilder resp = new StringBuilder(512);
            resp.append("HTTP/1.1 ").append(statusCode).append(' ').append(reason).append("\r\n");
            resp.append("Content-Type: ").append(contentType).append("\r\n");
            if (!detectedContainer.isEmpty()) {
                resp.append("X-SF-Detected-Container: ").append(detectedContainer).append("\r\n");
            }
            if (!contentLength.isEmpty()) {
                resp.append("Content-Length: ").append(contentLength).append("\r\n");
            }
            if (!contentRange.isEmpty()) {
                resp.append("Content-Range: ").append(contentRange).append("\r\n");
            }
            resp.append("Accept-Ranges: ").append(acceptRanges.isEmpty() ? "bytes" : acceptRanges).append("\r\n");
            resp.append("Access-Control-Allow-Origin: *\r\n");
            resp.append("Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n");
            resp.append("Access-Control-Allow-Headers: Range, Origin, Accept, Content-Type\r\n");
            resp.append("Access-Control-Expose-Headers: Content-Range, Accept-Ranges, Content-Length, Content-Type, X-SF-Detected-Container\r\n");
            resp.append("Cache-Control: no-store\r\n");
            resp.append("Connection: close\r\n\r\n");

            out.write(resp.toString().getBytes(StandardCharsets.ISO_8859_1));
            if (sniffPeek != null && sniffPeekLen > 0) {
                out.write(sniffPeek, 0, sniffPeekLen);
            }
            out.flush();

            if ("HEAD".equals(method)) {
                return;
            }

            if (upstreamIn != null) {
                long[] span = resolveParallelByteSpan(statusCode, contentRange, acceptRanges, parsedContentLength);
                if (span != null) {
                    long streamStart = span[0] + sniffPeekLen;
                    long streamEnd = span[1];
                    long remaining = streamEnd - streamStart + 1L;
                    if (remaining >= PARALLEL_MIN_BYTES && executor != null && !executor.isShutdown()) {
                        streamProgressiveParallel(
                                entry.url,
                                currentUrl,
                                initialHost,
                                entry,
                                upstreamIn,
                                conn,
                                streamStart,
                                streamEnd,
                                out
                        );
                        upstreamIn = null;
                        conn = null;
                        return;
                    }
                }
                byte[] buf = new byte[STREAM_BUFFER_SIZE];
                int n;
                while ((n = upstreamIn.read(buf)) != -1) {
                    out.write(buf, 0, n);
                }
                out.flush();
            }
        } catch (IOException ignored) {
            // Client aborted mid-stream (normal during <video> seek or unmount)
        } catch (Throwable t) {
            Log.w(TAG, "Local media proxy error: " + t.getMessage());
        } finally {
            if (upstreamIn != null) {
                try {
                    upstreamIn.close();
                } catch (Exception ignored) {}
            }
            if (conn != null) {
                try {
                    conn.disconnect();
                } catch (Exception ignored) {}
            }
            safeClose(client);
        }
    }

    private static long getContentLengthCompat(HttpURLConnection conn) {
        String raw = conn.getHeaderField("Content-Length");
        if (raw != null && !raw.trim().isEmpty()) {
            try {
                return Long.parseLong(raw.trim());
            } catch (NumberFormatException ignored) {}
        }
        return conn.getContentLength();
    }

    private static long parseContentRangeTotal(String contentRange) {
        if (contentRange == null || contentRange.isEmpty()) return -1L;
        Matcher m = CONTENT_RANGE_TOTAL_PATTERN.matcher(contentRange.trim());
        if (m.find()) {
            try {
                return Long.parseLong(m.group(1));
            } catch (NumberFormatException ignored) {}
        }
        return -1L;
    }

    private static long[] resolveParallelByteSpan(
            int statusCode,
            String contentRange,
            String acceptRanges,
            long contentLength
    ) {
        if (statusCode == 206 && contentRange != null && !contentRange.isEmpty()) {
            Matcher m = CONTENT_RANGE_PATTERN.matcher(contentRange.trim());
            if (m.find()) {
                try {
                    long start = Long.parseLong(m.group(1));
                    long end = Long.parseLong(m.group(2));
                    if (end >= start && (end - start + 1L) >= PARALLEL_MIN_BYTES) {
                        return new long[]{start, end};
                    }
                } catch (NumberFormatException ignored) {}
            }
        }
        if (statusCode == 200
                && contentLength >= PARALLEL_MIN_BYTES
                && acceptRanges != null
                && acceptRanges.toLowerCase(Locale.ROOT).contains("bytes")) {
            return new long[]{0L, contentLength - 1L};
        }
        return null;
    }

    private void streamProgressiveParallel(
            final String initialUrl,
            final String finalUrl,
            final String initialHost,
            final ProxyEntry entry,
            final InputStream firstConnIn,
            final HttpURLConnection firstConn,
            final long streamStart,
            final long streamEnd,
            final OutputStream out
    ) throws IOException {
        final long totalBytes = streamEnd - streamStart + 1L;
        final long totalChunksLong = (totalBytes + PARALLEL_CHUNK_SIZE - 1L) / PARALLEL_CHUNK_SIZE;
        final int totalChunks = (int) Math.min(Integer.MAX_VALUE, totalChunksLong);
        final ConcurrentHashMap<Integer, byte[]> readyChunks = new ConcurrentHashMap<>();
        final Object windowLock = new Object();
        final AtomicBoolean cancelled = new AtomicBoolean(false);
        final AtomicLong writeCursorChunk = new AtomicLong(0L);
        final AtomicLong nextFetchChunk = new AtomicLong(1L);
        final AtomicReference<IOException> workerError = new AtomicReference<>(null);
        final AtomicReference<String> activeEdgeUrlRef = new AtomicReference<>(finalUrl);

        final Runnable workerTask = new Runnable() {
            @Override
            public void run() {
                while (!cancelled.get()) {
                    long cursorNow = writeCursorChunk.get();
                    long idxLong = nextFetchChunk.get();
                    if (idxLong >= totalChunks) {
                        return;
                    }
                    if (idxLong >= cursorNow + PARALLEL_WINDOW_SLOTS) {
                        synchronized (windowLock) {
                            while (!cancelled.get() && nextFetchChunk.get() >= writeCursorChunk.get() + PARALLEL_WINDOW_SLOTS) {
                                try {
                                    windowLock.wait(250);
                                } catch (InterruptedException ignored) {
                                    return;
                                }
                            }
                        }
                        continue;
                    }
                    if (!nextFetchChunk.compareAndSet(idxLong, idxLong + 1L)) {
                        continue;
                    }
                    int idx = (int) idxLong;
                    long chunkStart = streamStart + idxLong * (long) PARALLEL_CHUNK_SIZE;
                    long chunkEnd = Math.min(streamEnd, chunkStart + PARALLEL_CHUNK_SIZE - 1L);
                    int expectedLen = (int) (chunkEnd - chunkStart + 1L);
                    try {
                        byte[] data = fetchRangeChunkWithRetry(
                                initialUrl,
                                activeEdgeUrlRef,
                                initialHost,
                                entry,
                                chunkStart,
                                chunkEnd,
                                expectedLen,
                                cancelled
                        );
                        if (cancelled.get()) {
                            return;
                        }
                        readyChunks.put(idx, data);
                        synchronized (windowLock) {
                            windowLock.notifyAll();
                        }
                    } catch (IOException ex) {
                        workerError.compareAndSet(null, ex);
                        cancelled.set(true);
                        synchronized (windowLock) {
                            windowLock.notifyAll();
                        }
                        return;
                    }
                }
            }
        };

        ExecutorService pool = executor;
        if (totalChunks > 1 && pool != null && !pool.isShutdown()) {
            int workerCount = Math.min(PARALLEL_WORKERS, totalChunks - 1);
            for (int w = 0; w < workerCount; w++) {
                pool.submit(workerTask);
            }
        }

        // Stream chunk 0 directly from the already-opened upstream socket while workers prefetch chunks 1..4
        try {
            long firstChunkEnd = Math.min(streamEnd, streamStart + PARALLEL_CHUNK_SIZE - 1L);
            int firstTarget = (int) (firstChunkEnd - streamStart + 1L);
            byte[] buf = new byte[STREAM_BUFFER_SIZE];
            int firstDone = 0;
            try {
                while (firstDone < firstTarget && !cancelled.get()) {
                    int want = Math.min(buf.length, firstTarget - firstDone);
                    int n = firstConnIn.read(buf, 0, want);
                    if (n < 0) break;
                    if (n > 0) {
                        out.write(buf, 0, n);
                        firstDone += n;
                    }
                }
            } catch (IOException firstErr) {
                if (firstDone == 0 && cancelled.get()) {
                    throw firstErr;
                }
            } finally {
                try {
                    firstConnIn.close();
                } catch (Exception ignored) {}
                try {
                    firstConn.disconnect();
                } catch (Exception ignored) {}
            }

            if (!cancelled.get() && firstDone < firstTarget) {
                byte[] rem = fetchRangeChunkWithRetry(
                        initialUrl,
                        activeEdgeUrlRef,
                        initialHost,
                        entry,
                        streamStart + firstDone,
                        firstChunkEnd,
                        firstTarget - firstDone,
                        cancelled
                );
                out.write(rem);
            }
            out.flush();
            writeCursorChunk.set(1L);
            synchronized (windowLock) {
                windowLock.notifyAll();
            }

            for (int chunkIdx = 1; chunkIdx < totalChunks; chunkIdx++) {
                if (cancelled.get()) {
                    IOException err = workerError.get();
                    throw (err != null ? err : new IOException("Parallel stream cancelled"));
                }
                byte[] chunkData = readyChunks.remove(chunkIdx);
                while (chunkData == null) {
                    if (cancelled.get()) {
                        IOException err = workerError.get();
                        throw (err != null ? err : new IOException("Parallel stream cancelled"));
                    }
                    synchronized (windowLock) {
                        chunkData = readyChunks.remove(chunkIdx);
                        if (chunkData == null && !cancelled.get()) {
                            try {
                                windowLock.wait(250);
                            } catch (InterruptedException ie) {
                                throw new IOException("Interrupted waiting for chunk " + chunkIdx, ie);
                            }
                            chunkData = readyChunks.remove(chunkIdx);
                        }
                    }
                }
                out.write(chunkData);
                writeCursorChunk.set((long) chunkIdx + 1L);
                synchronized (windowLock) {
                    windowLock.notifyAll();
                }
            }
            out.flush();
        } finally {
            cancelled.set(true);
            synchronized (windowLock) {
                windowLock.notifyAll();
            }
            readyChunks.clear();
        }
    }

    private static byte[] fetchRangeChunkWithRetry(
            String initialUrl,
            AtomicReference<String> activeEdgeUrlRef,
            String initialHost,
            ProxyEntry entry,
            long startByte,
            long endByte,
            int expectedLen,
            AtomicBoolean cancelled
    ) throws IOException {
        IOException lastErr = null;
        for (int attempt = 0; attempt <= PARALLEL_CHUNK_MAX_RETRIES; attempt++) {
            if (cancelled.get()) {
                throw new IOException("Cancelled");
            }
            HttpURLConnection chunkConn = null;
            InputStream chunkIn = null;
            try {
                String edgeUrl = activeEdgeUrlRef.get();
                String targetUrl = (attempt > 0 && initialUrl != null && !initialUrl.isEmpty() && !initialUrl.equals(edgeUrl))
                        ? initialUrl
                        : edgeUrl;
                int code = 0;
                for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
                    if (!isAllowedRemoteHttpUrl(targetUrl)) {
                        throw new IOException("Blocked redirect target");
                    }
                    URL u = new URL(targetUrl);
                    chunkConn = ProxyRouter.openConnection(u, entry.useProxy);
                    chunkConn.setInstanceFollowRedirects(false);
                    chunkConn.setConnectTimeout(CONNECT_TIMEOUT_MS);
                    chunkConn.setReadTimeout(READ_TIMEOUT_MS);
                    chunkConn.setUseCaches(false);
                    chunkConn.setRequestMethod("GET");
                    chunkConn.setRequestProperty("Accept", "*/*");
                    chunkConn.setRequestProperty("Accept-Encoding", "identity");
                    if (!entry.userAgent.isEmpty()) {
                        chunkConn.setRequestProperty("User-Agent", entry.userAgent);
                    }
                    if (!entry.referer.isEmpty()) {
                        chunkConn.setRequestProperty("Referer", entry.referer);
                    }
                    if (!entry.origin.isEmpty()) {
                        chunkConn.setRequestProperty("Origin", entry.origin);
                    }
                    if (!entry.cookie.isEmpty() && shouldSendCookieToHost(initialHost, extractHostLower(targetUrl))) {
                        chunkConn.setRequestProperty("Cookie", entry.cookie);
                    }
                    chunkConn.setRequestProperty("Range", "bytes=" + startByte + "-" + endByte);

                    code = chunkConn.getResponseCode();
                    if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                        String loc = chunkConn.getHeaderField("Location");
                        chunkConn.disconnect();
                        chunkConn = null;
                        if (loc == null || loc.trim().isEmpty()) {
                            throw new IOException("Redirect missing Location");
                        }
                        targetUrl = new URL(u, loc.trim()).toString();
                        continue;
                    }
                    break;
                }
                if (chunkConn == null || code != 206) {
                    if (chunkConn != null && (code == 416 || code == 403 || code == 410)) {
                        long totalLen = code == 416 ? parseContentRangeTotal(chunkConn.getHeaderField("Content-Range")) : -1L;
                        boolean canReResolve = initialUrl != null && !initialUrl.isEmpty()
                                && (code != 416 || totalLen <= 0L || startByte < totalLen);
                        if (canReResolve && attempt < PARALLEL_CHUNK_MAX_RETRIES) {
                            activeEdgeUrlRef.set(initialUrl);
                        }
                    }
                    throw new IOException("Expected HTTP 206 for Range chunk, got " + code);
                }
                if (!targetUrl.isEmpty() && !targetUrl.equals(edgeUrl)) {
                    activeEdgeUrlRef.set(targetUrl);
                }
                chunkIn = chunkConn.getInputStream();
                byte[] outBuf = new byte[expectedLen];
                int readTotal = 0;
                while (readTotal < expectedLen) {
                    if (cancelled.get()) {
                        throw new IOException("Cancelled");
                    }
                    int r = chunkIn.read(outBuf, readTotal, expectedLen - readTotal);
                    if (r < 0) {
                        throw new IOException("Truncated Range chunk (" + readTotal + "/" + expectedLen + ")");
                    }
                    readTotal += r;
                }
                return outBuf;
            } catch (IOException ex) {
                lastErr = ex;
                if (cancelled.get() || attempt >= PARALLEL_CHUNK_MAX_RETRIES) {
                    break;
                }
                try {
                    Thread.sleep(150L * (attempt + 1));
                } catch (InterruptedException ie) {
                    throw ex;
                }
            } finally {
                if (chunkIn != null) {
                    try {
                        chunkIn.close();
                    } catch (Exception ignored) {}
                }
                if (chunkConn != null) {
                    try {
                        chunkConn.disconnect();
                    } catch (Exception ignored) {}
                }
            }
        }
        throw (lastErr != null ? lastErr : new IOException("Range chunk fetch failed"));
    }

    private static String readHttpHeaderBlock(InputStream in) throws IOException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream(1024);
        int matched = 0;
        int total = 0;
        while (total < MAX_REQUEST_HEADER_BYTES) {
            int b = in.read();
            if (b < 0) break;
            baos.write(b);
            total++;
            if (b == '\r' && (matched == 0 || matched == 2)) {
                matched++;
            } else if (b == '\n' && (matched == 1 || matched == 3)) {
                matched++;
                if (matched == 4) {
                    return new String(baos.toByteArray(), StandardCharsets.ISO_8859_1);
                }
            } else {
                matched = 0;
            }
        }
        return baos.size() > 0 ? new String(baos.toByteArray(), StandardCharsets.ISO_8859_1) : null;
    }

    private static void sendCorsPreflight(OutputStream out) throws IOException {
        String resp = "HTTP/1.1 204 No Content\r\n"
                + "Access-Control-Allow-Origin: *\r\n"
                + "Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n"
                + "Access-Control-Allow-Headers: Range, Origin, Accept, Content-Type\r\n"
                + "Access-Control-Expose-Headers: Content-Range, Accept-Ranges, Content-Length, Content-Type, X-SF-Detected-Container\r\n"
                + "Access-Control-Max-Age: 600\r\n"
                + "Connection: close\r\n\r\n";
        out.write(resp.getBytes(StandardCharsets.ISO_8859_1));
        out.flush();
    }

    private static void sendSimpleError(OutputStream out, int code, String reason, String body) {
        try {
            byte[] payload = (body != null ? body : "").getBytes(StandardCharsets.UTF_8);
            String resp = "HTTP/1.1 " + code + " " + sanitizeHeaderValue(reason) + "\r\n"
                    + "Content-Type: text/plain; charset=utf-8\r\n"
                    + "Content-Length: " + payload.length + "\r\n"
                    + "Access-Control-Allow-Origin: *\r\n"
                    + "Connection: close\r\n\r\n";
            out.write(resp.getBytes(StandardCharsets.ISO_8859_1));
            if (payload.length > 0) out.write(payload);
            out.flush();
        } catch (IOException ignored) {}
    }

    private static boolean isGenericBinaryMime(String upstreamType) {
        if (upstreamType == null || upstreamType.isEmpty()) return true;
        String low = upstreamType.toLowerCase(Locale.ROOT);
        return low.startsWith("application/octet-stream")
                || low.startsWith("binary/octet-stream")
                || low.startsWith("application/binary");
    }

    /**
     * Sniffs true media container magic bytes from the start of a stream (offset 0).
     * Returns { containerTag, mimeType } or null if unrecognized.
     */
    private static String[] sniffMediaContainer(byte[] buf, int len) {
        if (buf == null || len < 4) return null;
        // MPEG-TS: 188-byte packets starting with sync byte 0x47
        if (len >= 189 && (buf[0] & 0xFF) == 0x47 && (buf[188] & 0xFF) == 0x47) {
            return new String[]{"mpegts", "video/mp2t"};
        }
        // M2TS / Blu-ray BDAV: 192-byte packets (4-byte timestamp + 0x47 sync byte)
        if (len >= 197 && (buf[4] & 0xFF) == 0x47 && (buf[196] & 0xFF) == 0x47) {
            return new String[]{"mpegts", "video/mp2t"};
        }
        // ISO BMFF / MP4 / MOV
        if (len >= 8) {
            byte b4 = buf[4], b5 = buf[5], b6 = buf[6], b7 = buf[7];
            if ((b4 == 'f' && b5 == 't' && b6 == 'y' && b7 == 'p')
                    || (b4 == 'm' && b5 == 'o' && b6 == 'o' && b7 == 'v')
                    || (b4 == 'm' && b5 == 'o' && b6 == 'o' && b7 == 'f')
                    || (b4 == 's' && b5 == 't' && b6 == 'y' && b7 == 'p')
                    || (b4 == 'f' && b5 == 'r' && b6 == 'e' && b7 == 'e')
                    || (b4 == 'w' && b5 == 'i' && b6 == 'd' && b7 == 'e')) {
                return new String[]{"mp4", "video/mp4"};
            }
        }
        // EBML (Matroska / WebM)
        if ((buf[0] & 0xFF) == 0x1A && (buf[1] & 0xFF) == 0x45
                && (buf[2] & 0xFF) == 0xDF && (buf[3] & 0xFF) == 0xA3) {
            int scan = Math.min(len, 128);
            String ascii = new String(buf, 0, scan, StandardCharsets.ISO_8859_1).toLowerCase(Locale.ROOT);
            if (ascii.contains("webm")) {
                return new String[]{"webm", "video/webm"};
            }
            return new String[]{"mkv", "video/x-matroska"};
        }
        // FLV
        if (buf[0] == 'F' && buf[1] == 'L' && buf[2] == 'V' && (buf[3] & 0xFF) == 0x01) {
            return new String[]{"flv", "video/x-flv"};
        }
        // AVI
        if (len >= 12
                && buf[0] == 'R' && buf[1] == 'I' && buf[2] == 'F' && buf[3] == 'F'
                && buf[8] == 'A' && buf[9] == 'V' && buf[10] == 'I' && buf[11] == ' ') {
            return new String[]{"avi", "video/x-msvideo"};
        }
        // HLS manifest
        int off = 0;
        if (len >= 3 && (buf[0] & 0xFF) == 0xEF && (buf[1] & 0xFF) == 0xBB && (buf[2] & 0xFF) == 0xBF) {
            off = 3;
        }
        while (off < len && (buf[off] == ' ' || buf[off] == '\t' || buf[off] == '\r' || buf[off] == '\n')) {
            off++;
        }
        if (len - off >= 7
                && buf[off] == '#' && buf[off + 1] == 'E' && buf[off + 2] == 'X' && buf[off + 3] == 'T'
                && buf[off + 4] == 'M' && buf[off + 5] == '3' && buf[off + 6] == 'U') {
            return new String[]{"hls", "application/vnd.apple.mpegurl"};
        }
        return null;
    }

    private static String inferContainerFromMime(String mime) {
        if (mime == null || mime.isEmpty()) return "";
        String low = mime.toLowerCase(Locale.ROOT);
        if (low.contains("mp2t")) return "mpegts";
        if (low.contains("matroska")) return "mkv";
        if (low.contains("webm")) return "webm";
        if (low.contains("x-flv")) return "flv";
        if (low.contains("msvideo") || low.contains("avi")) return "avi";
        if (low.contains("mpegurl")) return "hls";
        if (low.contains("mp4") || low.contains("quicktime") || low.contains("m4v")) return "mp4";
        return "";
    }

    private static String resolveEffectiveContentType(String upstreamType, String fallbackVideoMime) {
        if (isGenericBinaryMime(upstreamType)) {
            return fallbackVideoMime;
        }
        return upstreamType;
    }

    private static String guessVideoMimeFromFileName(String fileName, String rawUrl) {
        String combined = ((fileName != null ? fileName : "") + " " + (rawUrl != null ? rawUrl : ""))
                .toLowerCase(Locale.ROOT);
        if (combined.contains(".webm")) return "video/webm";
        if (combined.contains(".mkv")) return "video/x-matroska";
        if (combined.contains(".mov")) return "video/quicktime";
        if (combined.contains(".m4v")) return "video/x-m4v";
        return "video/mp4";
    }

    private static String sanitizeFileName(String rawFileName, String rawUrl) {
        String candidate = rawFileName != null ? rawFileName.trim() : "";
        if (candidate.isEmpty() && rawUrl != null) {
            try {
                String path = new URL(rawUrl).getPath();
                if (path != null) {
                    int slash = path.lastIndexOf('/');
                    String tail = slash >= 0 ? path.substring(slash + 1) : path;
                    if (tail.matches("(?i).+\\.(mp4|m4v|webm|mov|mkv)$")) {
                        candidate = tail;
                    }
                }
            } catch (Exception ignored) {}
        }
        candidate = candidate.replaceAll("[^A-Za-z0-9._-]", "_");
        if (candidate.length() > 64) {
            candidate = candidate.substring(candidate.length() - 64);
        }
        if (candidate.isEmpty() || candidate.equals(".") || candidate.equals("..")) {
            return "video.mp4";
        }
        if (!candidate.toLowerCase(Locale.ROOT).matches(".*\\.(mp4|m4v|webm|mov|mkv)$")) {
            return "video.mp4";
        }
        return candidate;
    }

    private static String sanitizeHeaderValue(String raw) {
        if (raw == null) return "";
        return raw.replace('\r', ' ').replace('\n', ' ').trim();
    }

    private static String extractHostLower(String rawUrl) {
        if (rawUrl == null) return "";
        try {
            String host = new URL(rawUrl).getHost();
            return host != null ? host.toLowerCase(Locale.ROOT) : "";
        } catch (Exception ignored) {
            return "";
        }
    }

    private static boolean shouldSendCookieToHost(String initialHost, String targetHost) {
        if (initialHost.isEmpty() || targetHost.isEmpty()) return false;
        if (initialHost.equals(targetHost)) return true;
        String initRoot = extractRootDomain(initialHost);
        String targetRoot = extractRootDomain(targetHost);
        return !initRoot.isEmpty() && initRoot.equals(targetRoot);
    }

    private static String extractRootDomain(String host) {
        if (host.matches("^\\d+\\.\\d+\\.\\d+\\.\\d+$")) return host;
        String[] parts = host.split("\\.");
        if (parts.length < 2) return host;
        return parts[parts.length - 2] + "." + parts[parts.length - 1];
    }

    private static boolean isAllowedRemoteHttpUrl(String rawUrl) {
        if (rawUrl == null) return false;
        try {
            URL u = new URL(rawUrl.trim());
            String proto = u.getProtocol().toLowerCase(Locale.ROOT);
            if (!"http".equals(proto) && !"https".equals(proto)) return false;
            String host = u.getHost();
            if (host == null || host.isEmpty()) return false;
            String low = host.toLowerCase(Locale.ROOT);
            if ("127.0.0.1".equals(low)
                    || "localhost".equals(low)
                    || "::1".equals(low)
                    || "0.0.0.0".equals(low)
                    || low.startsWith("169.254.")
                    || "metadata.google.internal".equals(low)
                    || "metadata.goog".equals(low)) {
                return false;
            }
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private static boolean constantTimeEquals(String a, String b) {
        if (a == null || b == null || a.length() != b.length() || a.isEmpty()) return false;
        int diff = 0;
        for (int i = 0; i < a.length(); i++) {
            diff |= a.charAt(i) ^ b.charAt(i);
        }
        return diff == 0;
    }

    private static void safeClose(Socket s) {
        if (s != null) {
            try {
                s.close();
            } catch (Exception ignored) {}
        }
    }
}
