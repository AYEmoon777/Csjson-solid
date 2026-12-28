package com.streamforge.cloudstream

import android.app.Activity
import android.content.Intent
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import kotlin.math.roundToInt

/**
 * Zero-WebView native Jetpack Compose + Material 3 offline ASR & audio-video sync control center.
 * Talks directly to SherpaLocalRecognizer, OpenAsrLocalRecognizer, and TinyAsrLocalRecognizer
 * without waking WebView reconciliation, and returns updated preferences cleanly to the caller.
 */
class NativeAsrControlActivity : ComponentActivity() {

    companion object {
        const val EXTRA_ENABLED = "enabled"
        const val EXTRA_MODEL = "model"
        const val EXTRA_PRECISION = "precision"
        const val EXTRA_OPENASR_QUANT = "openAsrQuant"
        const val EXTRA_SYNC_OFFSET_MS = "syncOffsetMs"
        const val EXTRA_GITHUB_REPO = "githubRepo"

        const val RESULT_ENABLED = "enabled"
        const val RESULT_OPEN_WEB_STYLE = "openWebStyle"
        const val RESULT_MODEL = "model"
        const val RESULT_PRECISION = "precision"
        const val RESULT_OPENASR_QUANT = "openAsrQuant"
        const val RESULT_SYNC_OFFSET_MS = "syncOffsetMs"
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val initialEnabled = intent.getBooleanExtra(EXTRA_ENABLED, false)
        val initialModel = LiveSubtitleEngine.normalizeLocalModel(
            intent.getStringExtra(EXTRA_MODEL) ?: LiveSubtitleEngine.LOCAL_MODEL_SENSEVOICE
        )
        val initialPrecision = intent.getStringExtra(EXTRA_PRECISION)
            ?.takeIf { it == SherpaLocalRecognizer.PRECISION_FP32 }
            ?: SherpaLocalRecognizer.PRECISION_INT8
        val initialQuant = OpenAsrLocalRecognizer.normalizeQuant(
            intent.getStringExtra(EXTRA_OPENASR_QUANT) ?: OpenAsrLocalRecognizer.QUANT_Q4_K
        )
        val initialOffsetMs = intent.getIntExtra(EXTRA_SYNC_OFFSET_MS, 0).coerceIn(-20000, 20000)
        val githubRepo = intent.getStringExtra(EXTRA_GITHUB_REPO) ?: ""

        setContent {
            StreamForgeM3Theme {
                NativeAsrControlScreen(
                    initialEnabled = initialEnabled,
                    initialModel = initialModel,
                    initialPrecision = initialPrecision,
                    initialQuant = initialQuant,
                    initialOffsetMs = initialOffsetMs,
                    githubRepo = githubRepo,
                    onApplyAndClose = { enabled, openWebStyle, model, precision, quant, offsetMs ->
                        val result = Intent().apply {
                            putExtra(RESULT_ENABLED, enabled)
                            putExtra(RESULT_OPEN_WEB_STYLE, openWebStyle)
                            putExtra(RESULT_MODEL, model)
                            putExtra(RESULT_PRECISION, precision)
                            putExtra(RESULT_OPENASR_QUANT, quant)
                            putExtra(RESULT_SYNC_OFFSET_MS, offsetMs)
                        }
                        setResult(Activity.RESULT_OK, result)
                        finish()
                    },
                )
            }
        }
    }
}

private data class NativeAsrSnapshot(
    val ramMb: Long,
    val primaryAbi: String,
    val sherpaAvailable: Boolean,
    val sherpaInt8Ready: Boolean,
    val sherpaFp32Ready: Boolean,
    val sherpaInt8Mb: Long,
    val sherpaFp32Mb: Long,
    val animeInt8Ready: Boolean,
    val animeFp32Ready: Boolean,
    val animeInt8Mb: Long,
    val animeFp32Mb: Long,
    val sherpaDownloading: Boolean,
    val sherpaProgress: Int,
    val sherpaStatus: String,
    val sherpaProvider: String,
    val sherpaThreads: Int,
    val sherpaInferMs: Int,
    val openAsrAvailable: Boolean,
    val openAsrLoadError: String,
    val openAsrQ4Ready: Boolean,
    val openAsrQ8Ready: Boolean,
    val openAsrFp16Ready: Boolean,
    val openAsrQ4Mb: Long,
    val openAsrQ8Mb: Long,
    val openAsrFp16Mb: Long,
    val openAsrDownloading: Boolean,
    val openAsrProgress: Int,
    val openAsrStatus: String,
    val openAsrArch: String,
    val openAsrThreads: Int,
    val openAsrInferMs: Int,
    val tinyAvailable: Boolean,
    val tinyReady: Boolean,
    val tinyMb: Long,
    val tinyDownloading: Boolean,
    val tinyProgress: Int,
    val tinyStatus: String,
    val tinyArch: String,
    val tinyThreads: Int,
    val tinyInferMs: Long,
    val kirinkiAvailable: Boolean,
    val kirinkiLoadError: String,
    val kirinkiReady: Boolean,
    val kirinkiMb: Long,
    val kirinkiDownloading: Boolean,
    val kirinkiProgress: Int,
    val kirinkiStatus: String,
    val kirinkiArch: String,
    val kirinkiThreads: Int,
    val kirinkiInferMs: Long,
)

private fun safeReadNativeAsrSnapshot(ctx: android.content.Context): NativeAsrSnapshot {
    return try {
        readNativeAsrSnapshot(ctx)
    } catch (_: Throwable) {
        NativeAsrSnapshot(
            ramMb = 0L,
            primaryAbi = "unknown",
            sherpaAvailable = false,
            sherpaInt8Ready = false,
            sherpaFp32Ready = false,
            sherpaInt8Mb = 0L,
            sherpaFp32Mb = 0L,
            animeInt8Ready = false,
            animeFp32Ready = false,
            animeInt8Mb = 0L,
            animeFp32Mb = 0L,
            sherpaDownloading = false,
            sherpaProgress = 0,
            sherpaStatus = "",
            sherpaProvider = "",
            sherpaThreads = 0,
            sherpaInferMs = 0,
            openAsrAvailable = false,
            openAsrLoadError = "",
            openAsrQ4Ready = false,
            openAsrQ8Ready = false,
            openAsrFp16Ready = false,
            openAsrQ4Mb = 0L,
            openAsrQ8Mb = 0L,
            openAsrFp16Mb = 0L,
            openAsrDownloading = false,
            openAsrProgress = 0,
            openAsrStatus = "",
            openAsrArch = "",
            openAsrThreads = 0,
            openAsrInferMs = 0,
            tinyAvailable = false,
            tinyReady = false,
            tinyMb = 0L,
            tinyDownloading = false,
            tinyProgress = 0,
            tinyStatus = "",
            tinyArch = "",
            tinyThreads = 0,
            tinyInferMs = 0L,
            kirinkiAvailable = false,
            kirinkiLoadError = "",
            kirinkiReady = false,
            kirinkiMb = 0L,
            kirinkiDownloading = false,
            kirinkiProgress = 0,
            kirinkiStatus = "",
            kirinkiArch = "",
            kirinkiThreads = 0,
            kirinkiInferMs = 0L,
        )
    }
}

private fun readNativeAsrSnapshot(ctx: android.content.Context): NativeAsrSnapshot {
    val mb = 1024L * 1024L
    val abis = Build.SUPPORTED_ABIS
    val primaryAbi = if (abis != null && abis.isNotEmpty()) abis[0] else "unknown"
    return NativeAsrSnapshot(
        ramMb = try { SherpaLocalRecognizer.getDeviceTotalRamMb(ctx) } catch (_: Throwable) { 0L },
        primaryAbi = primaryAbi,
        sherpaAvailable = try { SherpaLocalRecognizer.isLibraryAvailable() } catch (_: Throwable) { false },
        sherpaInt8Ready = try { SherpaLocalRecognizer.isModelDownloaded(
            ctx,
            SherpaLocalRecognizer.PRECISION_INT8,
            SherpaLocalRecognizer.VARIANT_OFFICIAL,
        ) } catch (_: Throwable) { false },
        sherpaFp32Ready = try { SherpaLocalRecognizer.isModelDownloaded(
            ctx,
            SherpaLocalRecognizer.PRECISION_FP32,
            SherpaLocalRecognizer.VARIANT_OFFICIAL,
        ) } catch (_: Throwable) { false },
        sherpaInt8Mb = try { SherpaLocalRecognizer.getDownloadedSizeBytes(
            ctx,
            SherpaLocalRecognizer.PRECISION_INT8,
            SherpaLocalRecognizer.VARIANT_OFFICIAL,
        ) / mb } catch (_: Throwable) { 0L },
        sherpaFp32Mb = try { SherpaLocalRecognizer.getDownloadedSizeBytes(
            ctx,
            SherpaLocalRecognizer.PRECISION_FP32,
            SherpaLocalRecognizer.VARIANT_OFFICIAL,
        ) / mb } catch (_: Throwable) { 0L },
        animeInt8Ready = try { SherpaLocalRecognizer.isModelDownloaded(
            ctx,
            SherpaLocalRecognizer.PRECISION_INT8,
            SherpaLocalRecognizer.VARIANT_ANIME_JA,
        ) } catch (_: Throwable) { false },
        animeFp32Ready = try { SherpaLocalRecognizer.isModelDownloaded(
            ctx,
            SherpaLocalRecognizer.PRECISION_FP32,
            SherpaLocalRecognizer.VARIANT_ANIME_JA,
        ) } catch (_: Throwable) { false },
        animeInt8Mb = try { SherpaLocalRecognizer.getDownloadedSizeBytes(
            ctx,
            SherpaLocalRecognizer.PRECISION_INT8,
            SherpaLocalRecognizer.VARIANT_ANIME_JA,
        ) / mb } catch (_: Throwable) { 0L },
        animeFp32Mb = try { SherpaLocalRecognizer.getDownloadedSizeBytes(
            ctx,
            SherpaLocalRecognizer.PRECISION_FP32,
            SherpaLocalRecognizer.VARIANT_ANIME_JA,
        ) / mb } catch (_: Throwable) { 0L },
        sherpaDownloading = try { SherpaLocalRecognizer.isDownloading() } catch (_: Throwable) { false },
        sherpaProgress = try { SherpaLocalRecognizer.getDownloadProgress() } catch (_: Throwable) { 0 },
        sherpaStatus = try { SherpaLocalRecognizer.getDownloadStatus() ?: "" } catch (_: Throwable) { "" },
        sherpaProvider = try { SherpaLocalRecognizer.getLastActiveProvider() ?: "" } catch (_: Throwable) { "" },
        sherpaThreads = try { SherpaLocalRecognizer.getLastActiveThreads() } catch (_: Throwable) { 0 },
        sherpaInferMs = try { SherpaLocalRecognizer.getLastInferMsStatic() } catch (_: Throwable) { 0 },
        openAsrAvailable = try { OpenAsrLocalRecognizer.isLibraryPackaged(ctx) } catch (_: Throwable) { false },
        openAsrLoadError = try { OpenAsrLocalRecognizer.getLibraryLoadError() ?: "" } catch (_: Throwable) { "" },
        openAsrQ4Ready = try { OpenAsrLocalRecognizer.isModelDownloaded(ctx, OpenAsrLocalRecognizer.QUANT_Q4_K) } catch (_: Throwable) { false },
        openAsrQ8Ready = try { OpenAsrLocalRecognizer.isModelDownloaded(ctx, OpenAsrLocalRecognizer.QUANT_Q8_0) } catch (_: Throwable) { false },
        openAsrFp16Ready = try { OpenAsrLocalRecognizer.isModelDownloaded(ctx, OpenAsrLocalRecognizer.QUANT_FP16) } catch (_: Throwable) { false },
        openAsrQ4Mb = try { OpenAsrLocalRecognizer.getDownloadedSizeBytes(ctx, OpenAsrLocalRecognizer.QUANT_Q4_K) / mb } catch (_: Throwable) { 0L },
        openAsrQ8Mb = try { OpenAsrLocalRecognizer.getDownloadedSizeBytes(ctx, OpenAsrLocalRecognizer.QUANT_Q8_0) / mb } catch (_: Throwable) { 0L },
        openAsrFp16Mb = try { OpenAsrLocalRecognizer.getDownloadedSizeBytes(ctx, OpenAsrLocalRecognizer.QUANT_FP16) / mb } catch (_: Throwable) { 0L },
        openAsrDownloading = try { OpenAsrLocalRecognizer.isDownloading() } catch (_: Throwable) { false },
        openAsrProgress = try { OpenAsrLocalRecognizer.getDownloadProgress() } catch (_: Throwable) { 0 },
        openAsrStatus = try { OpenAsrLocalRecognizer.getDownloadStatus() ?: "" } catch (_: Throwable) { "" },
        openAsrArch = try { OpenAsrLocalRecognizer.getLastRuntimeArch() ?: "" } catch (_: Throwable) { "" },
        openAsrThreads = try { OpenAsrLocalRecognizer.getLastActiveThreads() } catch (_: Throwable) { 0 },
        openAsrInferMs = try { OpenAsrLocalRecognizer.getLastInferMsStatic() } catch (_: Throwable) { 0 },
        tinyAvailable = try { TinyAsrLocalRecognizer.isLibraryPackaged(ctx) } catch (_: Throwable) { false },
        tinyReady = try { TinyAsrLocalRecognizer.isModelDownloaded(ctx) } catch (_: Throwable) { false },
        tinyMb = try { TinyAsrLocalRecognizer.getDownloadedSizeBytes(ctx) / mb } catch (_: Throwable) { 0L },
        tinyDownloading = try { TinyAsrLocalRecognizer.isDownloading() } catch (_: Throwable) { false },
        tinyProgress = try { TinyAsrLocalRecognizer.getDownloadProgress() } catch (_: Throwable) { 0 },
        tinyStatus = try { TinyAsrLocalRecognizer.getDownloadStatus() ?: "" } catch (_: Throwable) { "" },
        tinyArch = try { TinyAsrLocalRecognizer.getLastRuntimeArch() ?: "" } catch (_: Throwable) { "" },
        tinyThreads = try { TinyAsrLocalRecognizer.getLastActiveThreads() } catch (_: Throwable) { 0 },
        tinyInferMs = try { TinyAsrLocalRecognizer.getLastInferMsStatic() } catch (_: Throwable) { 0L },
        kirinkiAvailable = try { KirinkiLocalRecognizer.isLibraryPackaged(ctx) } catch (_: Throwable) { false },
        kirinkiLoadError = try { KirinkiLocalRecognizer.getLibraryLoadError() ?: "" } catch (_: Throwable) { "" },
        kirinkiReady = try { KirinkiLocalRecognizer.isModelDownloaded(ctx) } catch (_: Throwable) { false },
        kirinkiMb = try { KirinkiLocalRecognizer.getDownloadedSizeBytes(ctx) / mb } catch (_: Throwable) { 0L },
        kirinkiDownloading = try { KirinkiLocalRecognizer.isDownloading() } catch (_: Throwable) { false },
        kirinkiProgress = try { KirinkiLocalRecognizer.getDownloadProgress() } catch (_: Throwable) { 0 },
        kirinkiStatus = try { KirinkiLocalRecognizer.getDownloadStatus() ?: "" } catch (_: Throwable) { "" },
        kirinkiArch = try { KirinkiLocalRecognizer.getLastRuntimeArch() ?: "" } catch (_: Throwable) { "" },
        kirinkiThreads = try { KirinkiLocalRecognizer.getLastActiveThreads() } catch (_: Throwable) { 0 },
        kirinkiInferMs = try { KirinkiLocalRecognizer.getLastInferMsStatic() } catch (_: Throwable) { 0L },
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun NativeAsrControlScreen(
    initialEnabled: Boolean,
    initialModel: String,
    initialPrecision: String,
    initialQuant: String,
    initialOffsetMs: Int,
    githubRepo: String,
    onApplyAndClose: (enabled: Boolean, openWebStyle: Boolean, model: String, precision: String, quant: String, offsetMs: Int) -> Unit,
) {
    val context = LocalContext.current
    var translationEnabled by remember { mutableStateOf(initialEnabled) }
    var selectedModel by remember { mutableStateOf(initialModel) }
    var selectedPrecision by remember { mutableStateOf(initialPrecision) }
    var selectedQuant by remember { mutableStateOf(initialQuant) }
    var syncOffsetMs by remember { mutableIntStateOf(initialOffsetMs) }
    var snapshot by remember { mutableStateOf(safeReadNativeAsrSnapshot(context)) }
    var confirmDeleteKey by remember { mutableStateOf("") }

    LaunchedEffect(Unit) {
        while (true) {
            val next = withContext(Dispatchers.IO) { safeReadNativeAsrSnapshot(context) }
            snapshot = next
            val busy = next.sherpaDownloading || next.openAsrDownloading || next.tinyDownloading || next.kirinkiDownloading
            delay(if (busy) 550L else 1200L)
        }
    }

    val modelTabs = listOf(
        Triple(LiveSubtitleEngine.LOCAL_MODEL_SENSEVOICE, "原版 SV", snapshot.sherpaInt8Ready || snapshot.sherpaFp32Ready),
        Triple(LiveSubtitleEngine.LOCAL_MODEL_SENSEVOICE_ANIME_JA, "Anime-JA", snapshot.animeInt8Ready || snapshot.animeFp32Ready),
        Triple(LiveSubtitleEngine.LOCAL_MODEL_STREAMING_SENSEVOICE, "流式版", snapshot.sherpaInt8Ready || snapshot.sherpaFp32Ready),
        Triple(LiveSubtitleEngine.LOCAL_MODEL_OPENASR, "OpenASR", snapshot.openAsrAvailable && (snapshot.openAsrQ4Ready || snapshot.openAsrQ8Ready || snapshot.openAsrFp16Ready)),
        Triple(LiveSubtitleEngine.LOCAL_MODEL_TINYASR, "TinyASR", snapshot.tinyAvailable && snapshot.tinyReady),
        Triple(LiveSubtitleEngine.LOCAL_MODEL_KIRINKI_GLOBAL, "Kirinki", snapshot.kirinkiAvailable && snapshot.kirinkiReady),
    )

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            TopAppBar(
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.surface,
                    titleContentColor = MaterialTheme.colorScheme.onSurface,
                ),
                title = {
                    Column {
                        Text(
                            text = "实时翻译 · M3 原生中心",
                            style = MaterialTheme.typography.titleMedium,
                        )
                        Text(
                            text = "Jetpack Compose · 零 WebView 开销",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.primary,
                        )
                    }
                },
                actions = {
                    TextButton(
                        onClick = {
                            onApplyAndClose(translationEnabled, false, selectedModel, selectedPrecision, selectedQuant, syncOffsetMs)
                        },
                    ) {
                        Text("应用并返回", fontWeight = FontWeight.SemiBold)
                    }
                },
            )
        },
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 14.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // 0. Master Translation Switch & Subtitle Style Shortcut
            ElevatedCard(
                colors = CardDefaults.elevatedCardColors(
                    containerColor = MaterialTheme.colorScheme.surface,
                ),
                shape = RoundedCornerShape(16.dp),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = if (translationEnabled) "实时双语翻译已开启" else "实时双语翻译已关闭",
                            style = MaterialTheme.typography.titleSmall,
                            color = if (translationEnabled) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
                        )
                        Text(
                            text = "可随时开关，或进入字幕样式与字体设置",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Switch(
                        checked = translationEnabled,
                        onCheckedChange = { translationEnabled = it },
                    )
                }
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    FilledTonalButton(
                        onClick = {
                            onApplyAndClose(translationEnabled, true, selectedModel, selectedPrecision, selectedQuant, syncOffsetMs)
                        },
                        modifier = Modifier.weight(1f),
                    ) {
                        Text("字幕样式与字体")
                    }
                    Button(
                        onClick = {
                            onApplyAndClose(true, false, selectedModel, selectedPrecision, selectedQuant, syncOffsetMs)
                        },
                        modifier = Modifier.weight(1f),
                    ) {
                        Text(if (translationEnabled) "保存并返回" else "开启并返回")
                    }
                }
            }

            // 1. Active downloads progress banners (if any)
            if (snapshot.sherpaDownloading) {
                DownloadProgressCard(
                    title = snapshot.sherpaStatus.ifBlank { "正在下载 SenseVoice (${snapshot.sherpaProgress}%)" },
                    progress = snapshot.sherpaProgress,
                    accentColor = MaterialTheme.colorScheme.secondary,
                    onCancel = { SherpaLocalRecognizer.cancelDownload(context) },
                )
            }
            if (snapshot.openAsrDownloading) {
                DownloadProgressCard(
                    title = snapshot.openAsrStatus.ifBlank { "正在下载 OpenASR (${snapshot.openAsrProgress}%)" },
                    progress = snapshot.openAsrProgress,
                    accentColor = MaterialTheme.colorScheme.tertiary,
                    onCancel = { OpenAsrLocalRecognizer.cancelDownload(context) },
                )
            }
            if (snapshot.tinyDownloading) {
                DownloadProgressCard(
                    title = snapshot.tinyStatus.ifBlank { "正在下载 TinyASR (${snapshot.tinyProgress}%)" },
                    progress = snapshot.tinyProgress,
                    accentColor = MaterialTheme.colorScheme.primary,
                    onCancel = { TinyAsrLocalRecognizer.cancelDownload(context) },
                )
            }
            if (snapshot.kirinkiDownloading) {
                DownloadProgressCard(
                    title = snapshot.kirinkiStatus.ifBlank { "正在下载 Kirinki-Global (${snapshot.kirinkiProgress}%)" },
                    progress = snapshot.kirinkiProgress,
                    accentColor = MaterialTheme.colorScheme.secondary,
                    onCancel = { KirinkiLocalRecognizer.cancelDownload(context) },
                )
            }

            // 2. 6-Engine Selector Strip + Active Engine Detail Card
            ElevatedCard(
                colors = CardDefaults.elevatedCardColors(
                    containerColor = MaterialTheme.colorScheme.surface,
                ),
                shape = RoundedCornerShape(16.dp),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "本地离线模型与量化精度",
                            style = MaterialTheme.typography.titleSmall,
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                        Text(
                            text = "${snapshot.primaryAbi} · ${snapshot.ramMb}MB RAM",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        modelTabs.forEach { (id, label, ready) ->
                            val selected = selectedModel == id
                            FilterChip(
                                selected = selected,
                                onClick = {
                                    selectedModel = id
                                    confirmDeleteKey = ""
                                },
                                label = { Text(label, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                                leadingIcon = {
                                    Box(
                                        modifier = Modifier
                                            .size(7.dp)
                                            .clip(CircleShape)
                                            .background(
                                                when {
                                                    ready -> Color(0xFF34D399)
                                                    selected -> Color(0xFFFBBF24)
                                                    else -> Color(0xFF475569)
                                                }
                                            ),
                                    )
                                },
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = MaterialTheme.colorScheme.primaryContainer,
                                    selectedLabelColor = MaterialTheme.colorScheme.onPrimaryContainer,
                                ),
                            )
                        }
                    }

                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)

                    when (selectedModel) {
                        LiveSubtitleEngine.LOCAL_MODEL_OPENASR -> {
                            OpenAsrDetailSection(
                                snapshot = snapshot,
                                selectedQuant = selectedQuant,
                                confirmDeleteKey = confirmDeleteKey,
                                onSelectQuant = {
                                    selectedQuant = it
                                    confirmDeleteKey = ""
                                },
                                onDownload = { quant ->
                                    OpenAsrLocalRecognizer.startModelDownload(context, quant)
                                },
                                onDelete = { quant ->
                                    val key = "openasr-$quant"
                                    if (confirmDeleteKey == key) {
                                        OpenAsrLocalRecognizer.deleteModel(context, quant)
                                        FloatingPipService.notifySubtitleModelChangedStatic()
                                        confirmDeleteKey = ""
                                    } else {
                                        confirmDeleteKey = key
                                    }
                                },
                            )
                        }

                        LiveSubtitleEngine.LOCAL_MODEL_TINYASR -> {
                            TinyAsrDetailSection(
                                snapshot = snapshot,
                                confirmDeleteKey = confirmDeleteKey,
                                onDownload = { TinyAsrLocalRecognizer.startModelDownload(context) },
                                onDelete = {
                                    if (confirmDeleteKey == "tinyasr") {
                                        TinyAsrLocalRecognizer.deleteModel(context)
                                        FloatingPipService.notifySubtitleModelChangedStatic()
                                        confirmDeleteKey = ""
                                    } else {
                                        confirmDeleteKey = "tinyasr"
                                    }
                                },
                            )
                        }

                        LiveSubtitleEngine.LOCAL_MODEL_KIRINKI_GLOBAL -> {
                            KirinkiDetailSection(
                                snapshot = snapshot,
                                confirmDeleteKey = confirmDeleteKey,
                                onDownload = { KirinkiLocalRecognizer.startModelDownload(context) },
                                onDelete = {
                                    if (confirmDeleteKey == "kirinki") {
                                        KirinkiLocalRecognizer.deleteModel(context)
                                        FloatingPipService.notifySubtitleModelChangedStatic()
                                        confirmDeleteKey = ""
                                    } else {
                                        confirmDeleteKey = "kirinki"
                                    }
                                },
                            )
                        }

                        else -> {
                            val isAnime = selectedModel == LiveSubtitleEngine.LOCAL_MODEL_SENSEVOICE_ANIME_JA
                            val isStreaming = selectedModel == LiveSubtitleEngine.LOCAL_MODEL_STREAMING_SENSEVOICE
                            val variant = if (isAnime) {
                                SherpaLocalRecognizer.VARIANT_ANIME_JA
                            } else {
                                SherpaLocalRecognizer.VARIANT_OFFICIAL
                            }
                            SherpaDetailSection(
                                isAnime = isAnime,
                                isStreaming = isStreaming,
                                snapshot = snapshot,
                                selectedPrecision = selectedPrecision,
                                confirmDeleteKey = confirmDeleteKey,
                                onSelectPrecision = {
                                    selectedPrecision = it
                                    confirmDeleteKey = ""
                                },
                                onDownload = { precision ->
                                    SherpaLocalRecognizer.startModelDownload(
                                        context,
                                        precision,
                                        variant,
                                        "",
                                        githubRepo,
                                    )
                                },
                                onDelete = { precision ->
                                    val key = "sherpa-$variant-$precision"
                                    if (confirmDeleteKey == key) {
                                        SherpaLocalRecognizer.deleteModel(context, precision, variant)
                                        FloatingPipService.notifySubtitleModelChangedStatic()
                                        confirmDeleteKey = ""
                                    } else {
                                        confirmDeleteKey = key
                                    }
                                },
                            )
                        }
                    }
                }
            }

            // 3. Lip-Sync Offset Card
            ElevatedCard(
                colors = CardDefaults.elevatedCardColors(
                    containerColor = MaterialTheme.colorScheme.surface,
                ),
                shape = RoundedCornerShape(16.dp),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "实时唇音同步偏移",
                            style = MaterialTheme.typography.titleSmall,
                        )
                        Text(
                            text = formatOffsetLabel(syncOffsetMs),
                            style = MaterialTheme.typography.labelMedium,
                            fontFamily = FontFamily.Monospace,
                            color = MaterialTheme.colorScheme.secondary,
                        )
                    }

                    Slider(
                        value = syncOffsetMs.toFloat(),
                        onValueChange = { raw ->
                            val snapped = ((raw / 100f).roundToInt() * 100).coerceIn(-20000, 20000)
                            syncOffsetMs = snapped
                        },
                        valueRange = -20000f..20000f,
                        steps = 0,
                        colors = SliderDefaults.colors(
                            thumbColor = MaterialTheme.colorScheme.secondary,
                            activeTrackColor = MaterialTheme.colorScheme.secondary,
                        ),
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        OutlinedButton(
                            onClick = { syncOffsetMs = (syncOffsetMs - 200).coerceAtLeast(-20000) },
                            modifier = Modifier.weight(1f),
                        ) {
                            Text("-0.2s")
                        }
                        FilledTonalButton(
                            onClick = { syncOffsetMs = 0 },
                            enabled = syncOffsetMs != 0,
                            modifier = Modifier.weight(1f),
                        ) {
                            Text("归零")
                        }
                        OutlinedButton(
                            onClick = { syncOffsetMs = (syncOffsetMs + 200).coerceAtMost(20000) },
                            modifier = Modifier.weight(1f),
                        ) {
                            Text("+0.2s")
                        }
                    }
                }
            }

            // 4. Native Engine Readiness Summary Card
            ElevatedCard(
                colors = CardDefaults.elevatedCardColors(
                    containerColor = MaterialTheme.colorScheme.surface,
                ),
                shape = RoundedCornerShape(16.dp),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = "原生推理引擎状态",
                        style = MaterialTheme.typography.titleSmall,
                    )
                    RuntimeStatusRow(
                        name = "Sherpa-ONNX",
                        ready = snapshot.sherpaAvailable,
                        detail = if (snapshot.sherpaAvailable) {
                            buildString {
                                append("已内置")
                                if (snapshot.sherpaProvider.isNotBlank() && snapshot.sherpaThreads > 0) {
                                    append(" · ${snapshot.sherpaProvider.uppercase()}×${snapshot.sherpaThreads}")
                                }
                                if (snapshot.sherpaInferMs > 0) {
                                    append(" · ${snapshot.sherpaInferMs}ms")
                                }
                            }
                        } else {
                            "未内置"
                        },
                    )
                    RuntimeStatusRow(
                        name = "OpenASR Rust (arm64)",
                        ready = snapshot.openAsrAvailable,
                        detail = if (snapshot.openAsrAvailable) {
                            buildString {
                                append("已内置")
                                if (snapshot.openAsrArch.isNotBlank() && snapshot.openAsrThreads > 0) {
                                    append(" · ${snapshot.openAsrArch}×${snapshot.openAsrThreads}")
                                }
                                if (snapshot.openAsrInferMs > 0) {
                                    append(" · ${snapshot.openAsrInferMs}ms")
                                }
                            }
                        } else {
                            "未加载"
                        },
                    )
                    RuntimeStatusRow(
                        name = "TinyASR Rust (INT4)",
                        ready = snapshot.tinyAvailable,
                        detail = if (snapshot.tinyAvailable) {
                            buildString {
                                append("已内置")
                                if (snapshot.tinyArch.isNotBlank() && snapshot.tinyThreads > 0) {
                                    append(" · ${snapshot.tinyArch}×${snapshot.tinyThreads}")
                                }
                                if (snapshot.tinyInferMs > 0) {
                                    append(" · ${snapshot.tinyInferMs}ms")
                                }
                            }
                        } else {
                            "未内置"
                        },
                    )
                    RuntimeStatusRow(
                        name = "Kirinki-Global (arm64)",
                        ready = snapshot.kirinkiAvailable,
                        detail = if (snapshot.kirinkiAvailable) {
                            buildString {
                                append("已内置")
                                if (snapshot.kirinkiArch.isNotBlank() && snapshot.kirinkiThreads > 0) {
                                    append(" · ${snapshot.kirinkiArch}×${snapshot.kirinkiThreads}")
                                }
                                if (snapshot.kirinkiInferMs > 0) {
                                    append(" · ${snapshot.kirinkiInferMs}ms")
                                }
                            }
                        } else {
                            "未内置"
                        },
                    )
                }
            }

            Spacer(modifier = Modifier.height(12.dp))
        }
    }
}

@Composable
private fun DownloadProgressCard(
    title: String,
    progress: Int,
    accentColor: Color,
    onCancel: () -> Unit,
) {
    ElevatedCard(
        colors = CardDefaults.elevatedCardColors(
            containerColor = MaterialTheme.colorScheme.surfaceVariant,
        ),
        shape = RoundedCornerShape(14.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier.weight(1f),
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                TextButton(onClick = onCancel) {
                    Text("取消", color = MaterialTheme.colorScheme.error)
                }
            }
            LinearProgressIndicator(
                progress = { (progress.coerceIn(0, 100)) / 100f },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(6.dp)
                    .clip(RoundedCornerShape(4.dp)),
                color = accentColor,
                trackColor = MaterialTheme.colorScheme.outlineVariant,
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SherpaDetailSection(
    isAnime: Boolean,
    isStreaming: Boolean,
    snapshot: NativeAsrSnapshot,
    selectedPrecision: String,
    confirmDeleteKey: String,
    onSelectPrecision: (String) -> Unit,
    onDownload: (String) -> Unit,
    onDelete: (String) -> Unit,
) {
    val isFp32 = selectedPrecision == SherpaLocalRecognizer.PRECISION_FP32
    val ready = if (isAnime) {
        if (isFp32) snapshot.animeFp32Ready else snapshot.animeInt8Ready
    } else {
        if (isFp32) snapshot.sherpaFp32Ready else snapshot.sherpaInt8Ready
    }
    val sizeMb = if (isAnime) {
        if (isFp32) snapshot.animeFp32Mb else snapshot.animeInt8Mb
    } else {
        if (isFp32) snapshot.sherpaFp32Mb else snapshot.sherpaInt8Mb
    }
    val variant = if (isAnime) SherpaLocalRecognizer.VARIANT_ANIME_JA else SherpaLocalRecognizer.VARIANT_OFFICIAL
    val delKey = "sherpa-$variant-$selectedPrecision"

    Text(
        text = when {
            isAnime -> "Anime-JA 动漫声优微调版，自动联动抗 BGM 语音检测，高音/语速快场景更准。"
            isStreaming -> "滑窗重叠流式 SenseVoice（复用原版权重），出字最快、跟嘴最紧。"
            else -> "官方 SenseVoice 多语模型，MLAS INT8 / XNNPACK FP32 内存池零抖动，稳健首选。"
        },
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        listOf(
            SherpaLocalRecognizer.PRECISION_INT8 to "INT8 推荐 (228MB)",
            SherpaLocalRecognizer.PRECISION_FP32 to "FP32 高精 (894MB)",
        ).forEach { (id, label) ->
            FilterChip(
                selected = selectedPrecision == id,
                onClick = { onSelectPrecision(id) },
                label = { Text(label) },
                modifier = Modifier.weight(1f),
            )
        }
    }

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = if (ready) "已就绪 · ${sizeMb}MB" else "未下载",
            style = MaterialTheme.typography.bodySmall,
            color = if (ready) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
        )
        if (ready) {
            OutlinedButton(
                onClick = { onDelete(selectedPrecision) },
                colors = ButtonDefaults.outlinedButtonColors(
                    contentColor = if (confirmDeleteKey == delKey) {
                        MaterialTheme.colorScheme.error
                    } else {
                        MaterialTheme.colorScheme.onSurfaceVariant
                    },
                ),
            ) {
                Text(if (confirmDeleteKey == delKey) "确认删除" else "清理模型")
            }
        } else if (!snapshot.sherpaDownloading && snapshot.sherpaAvailable) {
            Button(onClick = { onDownload(selectedPrecision) }) {
                Text("下载 ${selectedPrecision.uppercase()}")
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun OpenAsrDetailSection(
    snapshot: NativeAsrSnapshot,
    selectedQuant: String,
    confirmDeleteKey: String,
    onSelectQuant: (String) -> Unit,
    onDownload: (String) -> Unit,
    onDelete: (String) -> Unit,
) {
    val ready = when (selectedQuant) {
        OpenAsrLocalRecognizer.QUANT_FP16 -> snapshot.openAsrFp16Ready
        OpenAsrLocalRecognizer.QUANT_Q8_0 -> snapshot.openAsrQ8Ready
        else -> snapshot.openAsrQ4Ready
    }
    val sizeMb = when (selectedQuant) {
        OpenAsrLocalRecognizer.QUANT_FP16 -> snapshot.openAsrFp16Mb
        OpenAsrLocalRecognizer.QUANT_Q8_0 -> snapshot.openAsrQ8Mb
        else -> snapshot.openAsrQ4Mb
    }
    val delKey = "openasr-$selectedQuant"

    Text(
        text = "OpenASR 原生量化包，支持 Q4_K (130MB) / Q8_0 (241MB) / FP16 (448MB) 三档体积与精度。",
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        listOf(
            OpenAsrLocalRecognizer.QUANT_Q4_K to "Q4_K 130M",
            OpenAsrLocalRecognizer.QUANT_Q8_0 to "Q8_0 241M",
            OpenAsrLocalRecognizer.QUANT_FP16 to "FP16 448M",
        ).forEach { (id, label) ->
            FilterChip(
                selected = selectedQuant == id,
                onClick = { onSelectQuant(id) },
                label = { Text(label, maxLines = 1) },
                modifier = Modifier.weight(1f),
            )
        }
    }

    Surface(
        color = if (snapshot.openAsrAvailable) {
            MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f)
        } else {
            MaterialTheme.colorScheme.tertiaryContainer.copy(alpha = 0.45f)
        },
        shape = RoundedCornerShape(10.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                text = if (snapshot.openAsrAvailable) {
                    "已内置 OpenASR arm64 原生推理库，下载任意量化包即可离线直连推理。"
                } else {
                    "当前设备/APK 未内置 OpenASR arm64 原生库，启用时将自动回退 SenseVoice ONNX。"
                },
                style = MaterialTheme.typography.bodySmall,
                color = if (snapshot.openAsrAvailable) {
                    MaterialTheme.colorScheme.onPrimaryContainer
                } else {
                    MaterialTheme.colorScheme.onTertiaryContainer
                },
            )
            if (!snapshot.openAsrAvailable && snapshot.openAsrLoadError.isNotBlank()) {
                Text(
                    text = "诊断: ${snapshot.openAsrLoadError}",
                    style = MaterialTheme.typography.labelSmall,
                    fontFamily = FontFamily.Monospace,
                    color = MaterialTheme.colorScheme.onTertiaryContainer.copy(alpha = 0.85f),
                )
            }
        }
    }

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = if (ready) {
                "${if (snapshot.openAsrAvailable) "已就绪" else "已缓存"} · ${sizeMb}MB"
            } else {
                "未下载"
            },
            style = MaterialTheme.typography.bodySmall,
            color = if (ready && snapshot.openAsrAvailable) {
                MaterialTheme.colorScheme.primary
            } else {
                MaterialTheme.colorScheme.onSurfaceVariant
            },
        )
        if (ready) {
            OutlinedButton(
                onClick = { onDelete(selectedQuant) },
                colors = ButtonDefaults.outlinedButtonColors(
                    contentColor = if (confirmDeleteKey == delKey) {
                        MaterialTheme.colorScheme.error
                    } else {
                        MaterialTheme.colorScheme.onSurfaceVariant
                    },
                ),
            ) {
                Text(if (confirmDeleteKey == delKey) "确认删除" else "清理模型")
            }
        } else if (!snapshot.openAsrDownloading) {
            Button(onClick = { onDownload(selectedQuant) }) {
                Text("下载 ${selectedQuant.uppercase()}")
            }
        }
    }
}

@Composable
private fun TinyAsrDetailSection(
    snapshot: NativeAsrSnapshot,
    confirmDeleteKey: String,
    onDownload: () -> Unit,
    onDelete: () -> Unit,
) {
    Text(
        text = "Telegram 开源超轻 INT4 模型（仅 39MB，约 45MB 内存占用），低内存极速推理。",
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = if (snapshot.tinyReady) {
                "${if (snapshot.tinyAvailable) "已就绪" else "已缓存"} · ${snapshot.tinyMb}MB"
            } else {
                "未下载"
            },
            style = MaterialTheme.typography.bodySmall,
            color = if (snapshot.tinyReady && snapshot.tinyAvailable) {
                MaterialTheme.colorScheme.primary
            } else {
                MaterialTheme.colorScheme.onSurfaceVariant
            },
        )
        if (snapshot.tinyReady) {
            OutlinedButton(
                onClick = onDelete,
                colors = ButtonDefaults.outlinedButtonColors(
                    contentColor = if (confirmDeleteKey == "tinyasr") {
                        MaterialTheme.colorScheme.error
                    } else {
                        MaterialTheme.colorScheme.onSurfaceVariant
                    },
                ),
            ) {
                Text(if (confirmDeleteKey == "tinyasr") "确认删除" else "清理模型")
            }
        } else if (!snapshot.tinyDownloading) {
            Button(onClick = onDownload) {
                Text("下载 INT4")
            }
        }
    }
}

@Composable
private fun KirinkiDetailSection(
    snapshot: NativeAsrSnapshot,
    confirmDeleteKey: String,
    onDownload: () -> Unit,
    onDelete: () -> Unit,
) {
    Text(
        text = "FeanorLabs Kirinki-Global 12语离线模型 (~133MB · Apache-2.0)，零外部依赖 C++20/NEON 推理，支持日/中/英/韩等12语识别与口语语气词清理。",
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )

    Surface(
        color = if (snapshot.kirinkiAvailable) {
            MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f)
        } else {
            MaterialTheme.colorScheme.tertiaryContainer.copy(alpha = 0.45f)
        },
        shape = RoundedCornerShape(10.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                text = if (snapshot.kirinkiAvailable) {
                    "已内置 Kirinki arm64 原生 C++20/NEON 推理库，下载权重后即可离线直连推理。"
                } else {
                    "当前安装包未内置 Kirinki arm64 原生库，启用时将自动回退 SenseVoice ONNX。"
                },
                style = MaterialTheme.typography.bodySmall,
                color = if (snapshot.kirinkiAvailable) {
                    MaterialTheme.colorScheme.onPrimaryContainer
                } else {
                    MaterialTheme.colorScheme.onTertiaryContainer
                },
            )
            if (!snapshot.kirinkiAvailable && snapshot.kirinkiLoadError.isNotBlank()) {
                Text(
                    text = "诊断: ${snapshot.kirinkiLoadError}",
                    style = MaterialTheme.typography.labelSmall,
                    fontFamily = FontFamily.Monospace,
                    color = MaterialTheme.colorScheme.onTertiaryContainer.copy(alpha = 0.85f),
                )
            }
        }
    }

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = if (snapshot.kirinkiReady) {
                "${if (snapshot.kirinkiAvailable) "已就绪" else "已缓存"} · ${snapshot.kirinkiMb}MB"
            } else {
                "未下载"
            },
            style = MaterialTheme.typography.bodySmall,
            color = if (snapshot.kirinkiReady && snapshot.kirinkiAvailable) {
                MaterialTheme.colorScheme.primary
            } else {
                MaterialTheme.colorScheme.onSurfaceVariant
            },
        )
        if (snapshot.kirinkiReady) {
            OutlinedButton(
                onClick = onDelete,
                colors = ButtonDefaults.outlinedButtonColors(
                    contentColor = if (confirmDeleteKey == "kirinki") {
                        MaterialTheme.colorScheme.error
                    } else {
                        MaterialTheme.colorScheme.onSurfaceVariant
                    },
                ),
            ) {
                Text(if (confirmDeleteKey == "kirinki") "确认删除" else "清理模型")
            }
        } else if (!snapshot.kirinkiDownloading) {
            Button(onClick = onDownload) {
                Text("下载 133MB")
            }
        }
    }
}

@Composable
private fun RuntimeStatusRow(
    name: String,
    ready: Boolean,
    detail: String,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(8.dp)
                    .clip(CircleShape)
                    .background(if (ready) Color(0xFF34D399) else Color(0xFFFBBF24)),
            )
            Text(
                text = name,
                style = MaterialTheme.typography.bodySmall,
                fontWeight = FontWeight.Medium,
            )
        }
        Text(
            text = detail,
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

private fun formatOffsetLabel(offsetMs: Int): String {
    if (offsetMs == 0) return "0.0s (默认)"
    val sec = String.format(java.util.Locale.US, "%.1f", offsetMs / 1000f)
    return if (offsetMs > 0) "+${sec}s (提前)" else "${sec}s (延后)"
}
