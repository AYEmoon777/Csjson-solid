#define _GNU_SOURCE

#include <jni.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <android/log.h>

#include "kirinki.h"

#define LOG_TAG "KirinkiJNI"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGW(...) __android_log_print(ANDROID_LOG_WARN, LOG_TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

typedef struct {
    kirinki_global_t *model;
    kirinki_language_t default_lang;
    int threads;
    char isa_name[64];
    char version[32];
} KirinkiHandle;

/*
 * Safe standard RFC-3629 UTF-8 -> UTF-16 JNI String conversion (avoids Android
 * ART Modified-UTF-8 aborts on 4-byte supplementary codepoints).
 */
static jstring utf8_to_jstring(JNIEnv *env, const char *s, size_t len) {
    if (!s || len == 0) {
        jchar empty = 0;
        return (*env)->NewString(env, &empty, 0);
    }
    jchar *u16 = (jchar *)malloc((len + 1) * sizeof(jchar));
    if (!u16) {
        return (*env)->NewStringUTF(env, "");
    }
    size_t i = 0;
    jsize out_len = 0;
    const unsigned char *p = (const unsigned char *)s;
    while (i < len) {
        unsigned char c = p[i];
        uint32_t cp = 0xFFFD;
        if (c < 0x80) {
            cp = c;
            i += 1;
        } else if ((c & 0xE0) == 0xC0 && i + 1 < len && (p[i + 1] & 0xC0) == 0x80) {
            uint32_t v = ((uint32_t)(c & 0x1F) << 6) | (uint32_t)(p[i + 1] & 0x3F);
            cp = (v >= 0x80) ? v : 0xFFFD;
            i += 2;
        } else if ((c & 0xF0) == 0xE0 && i + 2 < len
                   && (p[i + 1] & 0xC0) == 0x80 && (p[i + 2] & 0xC0) == 0x80) {
            uint32_t v = ((uint32_t)(c & 0x0F) << 12)
                         | ((uint32_t)(p[i + 1] & 0x3F) << 6)
                         | (uint32_t)(p[i + 2] & 0x3F);
            cp = (v >= 0x800 && !(v >= 0xD800 && v <= 0xDFFF)) ? v : 0xFFFD;
            i += 3;
        } else if ((c & 0xF8) == 0xF0 && i + 3 < len
                   && (p[i + 1] & 0xC0) == 0x80
                   && (p[i + 2] & 0xC0) == 0x80
                   && (p[i + 3] & 0xC0) == 0x80) {
            uint32_t v = ((uint32_t)(c & 0x07) << 18)
                         | ((uint32_t)(p[i + 1] & 0x3F) << 12)
                         | ((uint32_t)(p[i + 2] & 0x3F) << 6)
                         | (uint32_t)(p[i + 3] & 0x3F);
            cp = (v >= 0x10000 && v <= 0x10FFFF) ? v : 0xFFFD;
            i += 4;
        } else {
            i += 1;
        }
        if (cp <= 0xFFFF) {
            u16[out_len++] = (jchar)cp;
        } else if (cp <= 0x10FFFF) {
            cp -= 0x10000;
            u16[out_len++] = (jchar)(0xD800 | (cp >> 10));
            u16[out_len++] = (jchar)(0xDC00 | (cp & 0x3FF));
        } else {
            u16[out_len++] = (jchar)0xFFFD;
        }
    }
    jstring res = (*env)->NewString(env, u16, out_len);
    free(u16);
    return res;
}

static void throw_runtime_exception(JNIEnv *env, const char *msg) {
    if (!env) return;
    if ((*env)->ExceptionCheck(env)) return;
    jclass ex_cls = (*env)->FindClass(env, "java/lang/RuntimeException");
    if (ex_cls) {
        (*env)->ThrowNew(env, ex_cls, (msg && msg[0]) ? msg : "Kirinki native error");
        (*env)->DeleteLocalRef(env, ex_cls);
    }
}

static const char *fallback_arch_tag(void) {
#if defined(__aarch64__)
    return "ARM64-NEON";
#elif defined(__arm__)
    return "ARMv7-NEON";
#elif defined(__x86_64__)
    return "x86_64";
#else
    return "CPU";
#endif
}

static kirinki_language_t map_language_code(const char *raw) {
    if (!raw || !raw[0]) return KIRINKI_LANG_AUTO;
    if (strcmp(raw, "auto") == 0 || strcmp(raw, "AUTO") == 0) {
        return KIRINKI_LANG_AUTO;
    }
    if (strcmp(raw, "yue") == 0 || strcmp(raw, "YUE") == 0) {
        /* Kirinki-Global core12 uses Mandarin token for Chinese variants */
        return KIRINKI_LANG_ZH;
    }
    kirinki_language_t parsed = kirinki_language_from_code(raw);
    if (parsed == KIRINKI_LANG_INVALID) {
        return KIRINKI_LANG_AUTO;
    }
    return parsed;
}

JNIEXPORT jlong JNICALL
Java_com_streamforge_cloudstream_KirinkiLocalRecognizer_nativeCreate(
        JNIEnv *env,
        jclass clazz,
        jstring jKbinPath,
        jstring jLanguage,
        jint jThreads,
        jboolean jCleanMode) {
    (void)clazz;
    (void)jCleanMode;

    if (!jKbinPath) {
        throw_runtime_exception(env, "Kirinki kbinPath is null");
        return 0;
    }

    const char *kbin_path = (*env)->GetStringUTFChars(env, jKbinPath, NULL);
    if (!kbin_path) {
        throw_runtime_exception(env, "Failed to read Kirinki kbinPath string");
        return 0;
    }

    kirinki_config_t cfg = kirinki_config_default();
    /* Use resident 5s window profile to keep dirty RSS minimal during floating playback */
    cfg.profile = KIRINKI_PROFILE_KEYBOARD_RESIDENT_5S;
    cfg.num_threads = (jThreads > 0 && jThreads <= 8) ? (int32_t)jThreads : 0;
    cfg.use_mmap = 1u;
    cfg.big_core_affinity = 1u;
    cfg.verify_checksum = 0u;

    kirinki_global_t *model = NULL;
    kirinki_status_t st = kirinki_global_open(kbin_path, &cfg, &model);
    (*env)->ReleaseStringUTFChars(env, jKbinPath, kbin_path);

    if (st != KIRINKI_OK || !model) {
        const char *detail = kirinki_last_error();
        const char *st_str = kirinki_status_string(st);
        char msg[320];
        if (detail && detail[0]) {
            snprintf(msg, sizeof(msg), "kirinki_global_open failed (%s): %s",
                     st_str ? st_str : "err", detail);
        } else {
            snprintf(msg, sizeof(msg), "kirinki_global_open failed (%s)",
                     st_str ? st_str : "err");
        }
        LOGE("%s", msg);
        throw_runtime_exception(env, msg);
        return 0;
    }

    KirinkiHandle *h = (KirinkiHandle *)calloc(1, sizeof(KirinkiHandle));
    if (!h) {
        kirinki_global_destroy(model);
        throw_runtime_exception(env, "Out of memory allocating KirinkiHandle");
        return 0;
    }

    h->model = model;
    h->default_lang = KIRINKI_LANG_AUTO;
    if (jLanguage) {
        const char *lang_c = (*env)->GetStringUTFChars(env, jLanguage, NULL);
        if (lang_c) {
            h->default_lang = map_language_code(lang_c);
            (*env)->ReleaseStringUTFChars(env, jLanguage, lang_c);
        }
    }

    kirinki_isa_info_t info;
    memset(&info, 0, sizeof(info));
    info.struct_size = (uint32_t)sizeof(info);
    if (kirinki_isa_info(&info) == KIRINKI_OK) {
        const char *isa = (info.isa_name && info.isa_name[0]) ? info.isa_name : fallback_arch_tag();
        snprintf(h->isa_name, sizeof(h->isa_name), "%s", isa);
        if (cfg.num_threads > 0) {
            h->threads = cfg.num_threads;
        } else if (info.cpu_cores_perf > 0) {
            h->threads = (int)(info.cpu_cores_perf > 4u ? 4u : info.cpu_cores_perf);
        } else if (info.cpu_cores_total >= 4u) {
            h->threads = 2;
        } else {
            h->threads = 1;
        }
    } else {
        snprintf(h->isa_name, sizeof(h->isa_name), "%s", fallback_arch_tag());
        h->threads = (cfg.num_threads > 0) ? cfg.num_threads : 2;
    }

    const char *ver = kirinki_version();
    snprintf(h->version, sizeof(h->version), "%s", (ver && ver[0]) ? ver : "1.0.0");

    LOGI("Loaded Kirinki-Global v%s isa=%s threads=%d defaultLang=%s",
         h->version,
         h->isa_name,
         h->threads,
         kirinki_language_code(h->default_lang) ? kirinki_language_code(h->default_lang) : "auto");

    return (jlong)(intptr_t)h;
}

JNIEXPORT jstring JNICALL
Java_com_streamforge_cloudstream_KirinkiLocalRecognizer_nativeTranscribePcm16(
        JNIEnv *env,
        jclass clazz,
        jlong handlePtr,
        jfloatArray jPcm16k,
        jstring jLanguage,
        jboolean jCleanMode) {
    (void)clazz;

    KirinkiHandle *h = (KirinkiHandle *)(intptr_t)handlePtr;
    if (!h || !h->model || !jPcm16k) {
        return (*env)->NewStringUTF(env, "");
    }

    jsize n_samples = (*env)->GetArrayLength(env, jPcm16k);
    if (n_samples <= 0) {
        return (*env)->NewStringUTF(env, "");
    }

    float *samples = (float *)malloc((size_t)n_samples * sizeof(float));
    if (!samples) {
        LOGE("OOM allocating %d float samples", (int)n_samples);
        return (*env)->NewStringUTF(env, "");
    }

    (*env)->GetFloatArrayRegion(env, jPcm16k, 0, n_samples, samples);
    if ((*env)->ExceptionCheck(env)) {
        free(samples);
        return NULL;
    }

    kirinki_global_options_t opts = kirinki_global_options_default();
    opts.language = h->default_lang;
    if (jLanguage) {
        const char *lang_c = (*env)->GetStringUTFChars(env, jLanguage, NULL);
        if (lang_c) {
            opts.language = map_language_code(lang_c);
            (*env)->ReleaseStringUTFChars(env, jLanguage, lang_c);
        }
    }
    opts.mode = jCleanMode ? KIRINKI_MODE_CLEAN : KIRINKI_MODE_VERBATIM;
    opts.return_token_ids = 0u;

    kirinki_result_t result;
    memset(&result, 0, sizeof(result));
    kirinki_status_t st = kirinki_global_transcribe_f32(
            h->model, samples, (size_t)n_samples, &opts, &result);
    free(samples);

    if (st != KIRINKI_OK) {
        const char *detail = kirinki_last_error();
        LOGW("kirinki_global_transcribe_f32 failed (%s): %s",
             kirinki_status_string(st) ? kirinki_status_string(st) : "err",
             (detail && detail[0]) ? detail : "");
        kirinki_result_free(&result);
        return (*env)->NewStringUTF(env, "");
    }

    jstring out = NULL;
    if (result.text && result.text[0]) {
        out = utf8_to_jstring(env, result.text, strlen(result.text));
    } else {
        out = utf8_to_jstring(env, "", 0);
    }

    kirinki_result_free(&result);
    return out;
}

JNIEXPORT jstring JNICALL
Java_com_streamforge_cloudstream_KirinkiLocalRecognizer_nativeGetRuntimeInfo(
        JNIEnv *env,
        jclass clazz,
        jlong handlePtr) {
    (void)clazz;
    KirinkiHandle *h = (KirinkiHandle *)(intptr_t)handlePtr;
    char buf[160];
    if (!h || !h->model) {
        const char *ver = kirinki_version();
        snprintf(buf, sizeof(buf), "%s|0|auto|v%s",
                 fallback_arch_tag(),
                 (ver && ver[0]) ? ver : "1.0.0");
    } else {
        const char *lang = kirinki_language_code(h->default_lang);
        snprintf(buf, sizeof(buf), "%s|%d|%s|v%s",
                 h->isa_name[0] ? h->isa_name : fallback_arch_tag(),
                 h->threads > 0 ? h->threads : 1,
                 lang ? lang : "auto",
                 h->version[0] ? h->version : "1.0.0");
    }
    return (*env)->NewStringUTF(env, buf);
}

JNIEXPORT void JNICALL
Java_com_streamforge_cloudstream_KirinkiLocalRecognizer_nativeRelease(
        JNIEnv *env,
        jclass clazz,
        jlong handlePtr) {
    (void)env;
    (void)clazz;
    KirinkiHandle *h = (KirinkiHandle *)(intptr_t)handlePtr;
    if (!h) return;
    if (h->model) {
        kirinki_global_destroy(h->model);
        h->model = NULL;
    }
    free(h);
}
