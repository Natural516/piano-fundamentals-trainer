package com.pianofundamentals.trainer

import android.app.Activity
import android.content.Intent
import android.content.pm.ActivityInfo
import android.net.Uri
import android.provider.OpenableColumns
import android.util.AtomicFile
import android.util.Base64
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.InputStream
import java.io.OutputStream
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.Executors
import java.util.zip.ZipFile

internal const val SCORE_FILE_LIMIT = 12L * 1024 * 1024
private const val SCORE_BATCH_LIMIT = 24
private val scoreId = Regex("[0-9a-f]{64}")
private val fileFormats = setOf("mid", "midi", "xml", "musicxml", "mxl", "pdf")

internal class ScoreLibraryError(val code: String) : Exception(code)

internal fun copyScoreBounded(input: InputStream, output: OutputStream, limit: Long, digest: MessageDigest? = null): Long {
    val buffer = ByteArray(64 * 1024)
    var total = 0L
    while (true) {
        val count = input.read(buffer)
        if (count < 0) break
        total += count
        if (total > limit) throw ScoreLibraryError("tooLarge")
        digest?.update(buffer, 0, count)
        output.write(buffer, 0, count)
    }
    return total
}

internal fun safeScoreZipName(name: String): Boolean =
    name.length in 1..512 && !name.contains('\\') && !name.contains(':') &&
        name.none { it.code < 32 } &&
        name.trimEnd('/').split('/').all { it.isNotEmpty() && it != "." && it != ".." }

private fun extractMxl(archive: File, target: File) {
    ZipFile(archive).use { zip ->
        val entries = zip.entries()
        val names = mutableSetOf<String>()
        var total = 0L
        while (entries.hasMoreElements()) {
            val entry = entries.nextElement()
            if (!safeScoreZipName(entry.name) || !names.add(entry.name) || names.size > 128 ||
                entry.size !in 0..SCORE_FILE_LIMIT || entry.compressedSize < 0) throw ScoreLibraryError("badMxl")
            total += entry.size
            if (total > 24L * 1024 * 1024) throw ScoreLibraryError("tooLarge")
        }
        // Parse only the bounded container descriptor. External entities are not
        // resolved by Android's pull parser when process-docdecl is disabled.
        val container = zip.getEntry("META-INF/container.xml") ?: throw ScoreLibraryError("badMxl")
        if (container.size !in 1..65536) throw ScoreLibraryError("badMxl")
        val containerBytes = java.io.ByteArrayOutputStream()
        zip.getInputStream(container).use { copyScoreBounded(it, containerBytes, 65536) }
        val descriptor = containerBytes.toString("UTF-8")
        if (Regex("<!DOCTYPE|<!ENTITY", RegexOption.IGNORE_CASE).containsMatchIn(descriptor)) throw ScoreLibraryError("badMxl")
        val xml = android.util.Xml.newPullParser()
        xml.setFeature(org.xmlpull.v1.XmlPullParser.FEATURE_PROCESS_DOCDECL, false)
        xml.setInput(descriptor.reader())
        val roots = mutableListOf<String>()
        val elements = mutableListOf<String>()
        while (xml.eventType != org.xmlpull.v1.XmlPullParser.END_DOCUMENT) {
            if (xml.eventType == org.xmlpull.v1.XmlPullParser.START_TAG) {
                elements.add(xml.name)
                if (elements.size > 16) throw ScoreLibraryError("badMxl")
                if (elements == listOf("container", "rootfiles", "rootfile")) {
                    val type = xml.getAttributeValue(null, "media-type")
                    if (type == null || type == "application/vnd.recordare.musicxml+xml") {
                        roots.add(xml.getAttributeValue(null, "full-path") ?: throw ScoreLibraryError("badMxl"))
                    }
                }
            } else if (xml.eventType == org.xmlpull.v1.XmlPullParser.END_TAG) elements.removeAt(elements.lastIndex)
            xml.next()
        }
        val name = roots.firstOrNull() ?: throw ScoreLibraryError("badMxl")
        if (!safeScoreZipName(name) || name.startsWith("META-INF/")) throw ScoreLibraryError("badMxl")
        val music = zip.getEntry(name) ?: throw ScoreLibraryError("badMxl")
        if (music.isDirectory || music.size == 0L) throw ScoreLibraryError("badMxl")
        zip.getInputStream(music).use { source ->
            target.outputStream().use { if (copyScoreBounded(source, it, SCORE_FILE_LIMIT) != music.size) throw ScoreLibraryError("badMxl") }
        }
    }
}

@CapacitorPlugin(name = "ScoreLibrary")
class ScoreLibraryPlugin : Plugin() {
    private val worker = Executors.newSingleThreadExecutor()
    private val root get() = File(context.filesDir, "score-library-v1")
    private val pdf by lazy { ScorePdfPages(File(context.cacheDir, "score-pages-v1")) }
    private val collections get() = File(root, "collections.json")
    private val staging get() = File(root, ".imports")
    private val works get() = File(root, "works")
    private val tokens = mutableSetOf<String>()

    override fun load() {
        worker.execute {
            staging.deleteRecursively()
            staging.mkdirs()
            works.mkdirs()
        }
    }

    override fun handleOnDestroy() {
        worker.shutdown()
        super.handleOnDestroy()
    }

    // The manifest stays landscape. Only the score shelf and reader use the user's
    // rotation policy. No device settings or orientation permissions are needed.
    @PluginMethod
    fun setLibraryBrowsing(call: PluginCall) {
        val enabled = call.getBoolean("enabled")
        val host = activity
        if (enabled == null || host == null) {
            call.reject("orientation")
            return
        }
        host.runOnUiThread {
            if (host.isFinishing || host.isDestroyed) {
                call.reject("orientation")
                return@runOnUiThread
            }
            val requested = if (enabled) ActivityInfo.SCREEN_ORIENTATION_FULL_USER
                else ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
            try {
                if (host.requestedOrientation != requested) host.requestedOrientation = requested
                call.resolve()
            } catch (_: IllegalStateException) {
                call.reject("orientation")
            }
        }
    }

    @PluginMethod
    fun pick(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
        }
        startActivityForResult(call, intent, "picked")
    }

    @ActivityCallback
    fun picked(call: PluginCall, result: ActivityResult) {
        val uris = if (result.resultCode == Activity.RESULT_OK) selected(result.data) else emptyList()
        run(call) {
            if (uris.size > SCORE_BATCH_LIMIT) throw ScoreLibraryError("batchLimit")
            val items = JSArray()
            for (uri in uris) items.put(stage(uri))
            JSObject().apply { put("items", items) }
        }
    }

    private fun selected(intent: Intent?): List<Uri> {
        val clip = intent?.clipData
        return if (clip == null) listOfNotNull(intent?.data)
        else (0 until minOf(clip.itemCount, SCORE_BATCH_LIMIT + 1)).map { clip.getItemAt(it).uri }.distinct()
    }

    private fun stage(uri: Uri): JSObject {
        val token = UUID.randomUUID().toString()
        val dir = File(staging, token)
        var name = ""
        return try {
            name = context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
                ?.use { if (it.moveToFirst()) it.getString(0) else null } ?: ""
            name = name.substringAfterLast('/').substringAfterLast('\\').take(200)
            val format = name.substringAfterLast('.', "").lowercase().ifEmpty {
                if (context.contentResolver.getType(uri) == "application/pdf") "pdf" else ""
            }
            if (format !in fileFormats) throw ScoreLibraryError("format")
            if (tokens.size >= SCORE_BATCH_LIMIT) throw ScoreLibraryError("batchLimit")
            if (!dir.mkdirs()) throw ScoreLibraryError("storage")
            val digest = MessageDigest.getInstance("SHA-256")
            val original = File(dir, "original")
            context.contentResolver.openInputStream(uri)?.use { stream ->
                original.outputStream().use { destination ->
                    if (copyScoreBounded(stream, destination, if (format == "pdf") PDF_BYTE_LIMIT else SCORE_FILE_LIMIT, digest) == 0L)
                        throw ScoreLibraryError(if (format == "pdf") "badPdf" else "emptyScore")
                }
            } ?: throw ScoreLibraryError("storage")
            val id = digest.digest().joinToString("") { "%02x".format(it.toInt() and 255) }
            if (File(works, id).exists()) {
                dir.deleteRecursively()
                return JSObject().apply { put("filename", name); put("existingId", id); put("error", "duplicate") }
            }
            if (format == "mxl") {
                try { extractMxl(original, File(dir, "music.xml")) }
                catch (error: ScoreLibraryError) { throw error }
                catch (error: Exception) { throw ScoreLibraryError("badMxl") }
            }
            val entry = JSONObject().put("id", id).put("format", format).put("filename", name)
            if (format == "pdf") entry.put("pages", pdf.inspect(original))
            File(dir, "meta.json").writeText(entry.toString())
            tokens.add(token)
            JSObject().apply { put("token", token); put("id", id); put("format", format); put("filename", name) }
        } catch (error: Exception) {
            dir.deleteRecursively()
            JSObject().apply { put("filename", name); put("error", (error as? ScoreLibraryError)?.code ?: "storage") }
        }
    }

    private fun readMetadata(dir: File): JSObject =
        JSObject(AtomicFile(File(dir, "meta.json")).readFully().toString(Charsets.UTF_8))

    private fun work(call: PluginCall): File {
        val id = call.getString("id") ?: ""
        if (!scoreId.matches(id)) throw ScoreLibraryError("storage")
        val dir = File(works, id)
        if (!dir.isDirectory) throw ScoreLibraryError("missingScore")
        return dir
    }

    private fun readShelves(): JSONArray = if (collections.exists())
        JSObject(AtomicFile(collections).readFully().toString(Charsets.UTF_8)).getJSONArray("shelves")
        else JSONArray()

    @PluginMethod
    fun list(call: PluginCall) = run(call) {
        val result = JSArray()
        works.listFiles()?.filter { it.isDirectory && scoreId.matches(it.name) }?.forEach { result.put(readMetadata(it)) }
        JSObject().apply {
            put("items", result)
            put("shelves", readShelves())
        }
    }

    @PluginMethod
    fun organize(call: PluginCall) = run(call) {
        val shelves = call.getArray("shelves") ?: throw ScoreLibraryError("storage")
        if (shelves.length() > 500 || shelves.toString().length > 2_000_000) throw ScoreLibraryError("storage")
        for (i in 0 until shelves.length()) {
            val shelf = shelves.getJSONObject(i)
            if (shelf.getString("name").trim().length !in 1..48) throw ScoreLibraryError("storage")
            val ids = shelf.getJSONArray("ids")
            for (j in 0 until ids.length()) {
                if (!scoreId.matches(ids.getString(j))) throw ScoreLibraryError("storage")
            }
        }
        writeScoreJson(collections, JSObject().apply { put("shelves", shelves) })
        JSObject()
    }

    private fun pdfLocation(call: PluginCall): Pair<File, Int> {
        val dir = work(call)
        val entry = readMetadata(dir)
        val index = call.getInt("page") ?: -1
        if (entry.getString("format") != "pdf" || index !in 0 until entry.optInt("pages", 0))
            throw ScoreLibraryError("badPdf")
        return dir to index
    }

    @PluginMethod
    fun pdfPage(call: PluginCall) = run(call) {
        val (dir, index) = pdfLocation(call)
        pdf.render(dir, index, call.getString("size") ?: "page")
    }

    // Pencil marks live alongside the imported copy. Export always reads the original.
    @PluginMethod
    fun pdfInk(call: PluginCall) = run(call) {
        val (dir, index) = pdfLocation(call)
        val file = File(dir, "ink-$index.json")
        val strokes = call.getArray("strokes")
        if (strokes != null) {
            if (strokes.toString().length > 2_000_000) throw ScoreLibraryError("inkLimit")
            writeScoreJson(file, JSObject().apply { put("strokes", strokes) })
            JSObject()
        } else if (file.exists()) JSObject(AtomicFile(file).readFully().toString(Charsets.UTF_8))
        else JSObject().apply { put("strokes", JSArray()) }
    }

    @PluginMethod
    fun read(call: PluginCall) = run(call) {
        val token = call.getString("token")
        val dir = if (token != null && tokens.contains(token)) File(staging, token) else work(call)
        val format = readMetadata(dir).getString("format")
        if (format == "pdf") throw ScoreLibraryError("badPdf")
        val filename = if (format == "mxl") "music.xml" else "original"
        val file = File(dir, filename)
        if (file.length() !in 1..SCORE_FILE_LIMIT) throw ScoreLibraryError("storage")
        JSObject().put("data", Base64.encodeToString(file.readBytes(), Base64.NO_WRAP))
    }

    @PluginMethod
    fun finish(call: PluginCall) = run(call) {
        val token = call.getString("token")
        if (token == null || !tokens.remove(token)) throw ScoreLibraryError("storage")
        val dir = File(staging, token)
        try {
            val entry = readMetadata(dir)
            val data = call.getObject("data")
            if (data != null) {
                val destination = File(works, entry.getString("id")!!)
                if (destination.exists()) throw ScoreLibraryError("duplicate")
                fillMetadata(entry, data, true)
                writeMetadata(dir, entry)
                if (!dir.renameTo(destination)) throw ScoreLibraryError("storage")
            }
            entry
        } finally {
            if (dir.exists()) dir.deleteRecursively()
        }
    }

    private fun fillMetadata(entry: JSObject, data: JSObject, imported: Boolean) {
        data.getString("title")?.let { entry.put("title", it.trim().take(200)) }
        if (imported) {
            entry.put("composer", data.getString("composer")?.trim()?.take(200) ?: "")
            entry.put("seconds", data.optDouble("seconds", 0.0).coerceIn(0.0, 86400.0))
            entry.put("importedAt", System.currentTimeMillis())
        }
        if (data.optBoolean("opened")) entry.put("openedAt", System.currentTimeMillis())
        if (data.has("favorite")) entry.put("favorite", data.getBoolean("favorite"))
        if (entry.getString("format") == "pdf") {
            val reading = data.optJSONObject("reading")
            if (reading != null) {
                if (reading.toString().length > 32768) throw ScoreLibraryError("storage")
                entry.put("reading", reading)
            }
            return
        }
        if (data.has("position")) entry.put("position", data.optDouble("position", 0.0).coerceIn(0.0, 86400.0))
        val settings = data.optJSONObject("settings")
        if (settings != null && settings.toString().length <= 8192) entry.put("settings", settings)
    }

    private fun writeMetadata(dir: File, entry: JSObject) = writeScoreJson(File(dir, "meta.json"), entry)

    @PluginMethod
    fun update(call: PluginCall) = run(call) {
        val dir = work(call)
        val entry = readMetadata(dir)
        fillMetadata(entry, call.getObject("data") ?: throw ScoreLibraryError("storage"), false)
        writeMetadata(dir, entry)
        entry
    }

    @PluginMethod
    fun remove(call: PluginCall) = run(call) {
        val dir = work(call)
        val removed = File(staging, UUID.randomUUID().toString())
        if (!dir.renameTo(removed)) throw ScoreLibraryError("storage")
        try {
            // Re-importing identical bytes later must not resurrect old memberships.
            val shelves = readShelves()
            var changed = false
            for (i in 0 until shelves.length()) {
                val ids = shelves.getJSONObject(i).getJSONArray("ids")
                for (j in ids.length() - 1 downTo 0) {
                    if (ids.getString(j) == dir.name) {
                        ids.remove(j)
                        changed = true
                    }
                }
            }
            if (changed) writeScoreJson(collections, JSObject().apply { put("shelves", shelves) })
        } catch (e: Exception) {
            removed.renameTo(dir)
            throw e
        }
        removed.deleteRecursively()
        pdf.evict(dir.name)
        JSObject()
    }

    @PluginMethod
    fun exportOriginal(call: PluginCall) {
        runCatching {
            val metadata = readMetadata(work(call))
            startActivityForResult(call, Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = if (metadata.getString("format") == "pdf") "application/pdf" else "application/octet-stream"
                putExtra(Intent.EXTRA_TITLE, metadata.getString("filename"))
            }, "exportPicked")
        }.onFailure { call.reject("storage") }
    }

    @ActivityCallback
    fun exportPicked(call: PluginCall, result: ActivityResult) = run(call) {
        if (result.resultCode != Activity.RESULT_OK) return@run JSObject().put("exported", false)
        val uri = result.data?.data ?: throw ScoreLibraryError("storage")
        val dir = work(call)
        val limit = if (readMetadata(dir).getString("format") == "pdf") PDF_BYTE_LIMIT else SCORE_FILE_LIMIT
        val file = File(dir, "original")
        context.contentResolver.openOutputStream(uri, "w")?.use { out ->
            file.inputStream().use { copyScoreBounded(it, out, limit) }
        } ?: throw ScoreLibraryError("storage")
        JSObject().put("exported", true)
    }

    private fun run(call: PluginCall, action: () -> JSObject) {
        worker.execute {
            try { call.resolve(action()) }
            catch (error: ScoreLibraryError) { call.reject(error.code) }
            catch (error: Exception) { call.reject("storage") }
        }
    }
}
