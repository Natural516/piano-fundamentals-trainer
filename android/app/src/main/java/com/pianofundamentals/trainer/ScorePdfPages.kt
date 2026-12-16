package com.pianofundamentals.trainer

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import android.util.AtomicFile
import com.getcapacitor.JSObject
import org.json.JSONArray
import java.io.File
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sqrt

internal const val PDF_BYTE_LIMIT = 128L * 1024 * 1024

// Bounds are in uncropped paper coordinates. Include isolated marks (fingerings,
// dynamics, page numbers) and leave a safety margin. An uncertain page stays whole.
internal fun scorePaperBounds(width: Int, height: Int, row: (Int, IntArray) -> Unit): IntArray {
    val whole = intArrayOf(0, 0, width, height)
    var left = width
    var top = height
    var right = 0
    var bottom = 0
    val pixels = IntArray(width)
    for (y in 0 until height) {
        row(y, pixels)
        for (x in pixels.indices) {
            val pixel = pixels[x]
            if ((pixel and 255) >= 236 && (pixel shr 8 and 255) >= 236 && (pixel shr 16 and 255) >= 236) continue
            left = min(left, x)
            top = min(top, y)
            right = max(right, x + 1)
            bottom = max(bottom, y + 1)
        }
    }
    if (right - left < width * .40 || bottom - top < height * .18) return whole
    val pad = max(4, min(width, height) / 45)
    return intArrayOf(
        (left - pad).coerceIn(0, width / 5), (top - pad).coerceIn(0, height / 5),
        (right + pad).coerceIn(width - width / 5, width), (bottom + pad).coerceIn(height - height / 5, height)
    )
}

internal fun writeScoreJson(file: File, data: JSObject) {
    val atomic = AtomicFile(file)
    val stream = atomic.startWrite()
    try {
        stream.write(data.toString().toByteArray(Charsets.UTF_8))
        atomic.finishWrite(stream)
    } catch (error: Exception) {
        atomic.failWrite(stream)
        throw error
    }
}

/** Only accepts app-owned files. Document paths never come from the WebView. */
internal class ScorePdfPages(private val cache: File) {
    private fun <T> read(file: File, block: (PdfRenderer) -> T): T {
        try {
            val fd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
            val renderer = try { PdfRenderer(fd) } catch (error: Exception) {
                fd.close()
                throw error
            }
            return renderer.use {
                if (it.pageCount !in 1..3000) throw ScoreLibraryError("pdfPages")
                block(it)
            }
        } catch (e: ScoreLibraryError) {
            throw e
        } catch (e: SecurityException) {
            throw ScoreLibraryError("lockedPdf")
        } catch (e: Exception) {
            throw ScoreLibraryError("badPdf")
        }
    }

    fun inspect(file: File): Int = read(file) { doc ->
        doc.openPage(0).use { if (it.width <= 0 || it.height <= 0) throw ScoreLibraryError("badPdf") }
        doc.pageCount
    }

    fun evict(id: String) {
        cache.listFiles()?.filter { it.name.startsWith("$id-") }?.forEach { it.delete() }
    }

    fun render(dir: File, index: Int, size: String): JSObject {
        if (size !in setOf("cover", "page", "detail")) throw ScoreLibraryError("badPdf")
        cache.mkdirs()
        val key = "${dir.name}-$index-$size"
        val image = File(cache, "$key.jpg")
        val meta = File(cache, "$key.json")
        if (image.isFile && meta.isFile) {
            val cached = runCatching { JSObject(meta.readText()) }.getOrNull()
            if (cached != null) {
                image.setLastModified(System.currentTimeMillis())
                return cached
            }
        }
        val result = read(File(dir, "original")) { doc ->
            if (index !in 0 until doc.pageCount) throw ScoreLibraryError("badPdf")
            doc.openPage(index).use { page ->
                val w = page.width.toDouble()
                val h = page.height.toDouble()
                if (w <= 0 || h <= 0 || w / h !in .10..10.0) throw ScoreLibraryError("badPdf")
                val edge = when (size) { "cover" -> 540; "detail" -> 3400; else -> 2160 }
                val scale = min(edge / max(w, h), sqrt(7_500_000.0 / (w * h)))
                val width = (w * scale).roundToInt()
                val height = (h * scale).roundToInt()
                val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
                try {
                    bitmap.eraseColor(Color.WHITE)
                    page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                    val crop = scorePaperBounds(width, height) { y, line ->
                        bitmap.getPixels(line, 0, width, 0, y, width, 1)
                    }
                    val temp = File(cache, "$key.tmp")
                    try {
                        temp.outputStream().buffered().use {
                            if (!bitmap.compress(Bitmap.CompressFormat.JPEG, 96, it)) throw ScoreLibraryError("storage")
                        }
                        if (!temp.renameTo(image)) throw ScoreLibraryError("storage")
                    } finally {
                        temp.delete()
                    }
                    JSObject().apply {
                        put("path", image.absolutePath)
                        put("width", width)
                        put("height", height)
                        put("bounds", JSONArray(crop.toList()))
                    }
                } finally {
                    bitmap.recycle()
                }
            }
        }
        writeScoreJson(meta, result)
        var bytes = 0L
        cache.listFiles()?.filter { it.extension == "jpg" }?.sortedByDescending { it.lastModified() }?.forEach {
            bytes += it.length()
            if (bytes > 64L * 1024 * 1024 && it != image) {
                it.delete()
                File(cache, it.nameWithoutExtension + ".json").delete()
            }
        }
        return result
    }
}
