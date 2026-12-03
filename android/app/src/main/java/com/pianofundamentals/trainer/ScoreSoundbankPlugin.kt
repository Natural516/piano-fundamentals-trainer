package com.pianofundamentals.trainer

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import android.os.StatFs
import android.util.AtomicFile
import android.util.Base64
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject
import java.io.File
import java.net.URI
import java.security.KeyFactory
import java.security.MessageDigest
import java.security.Signature
import java.security.spec.X509EncodedKeySpec
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.zip.ZipFile
import javax.net.ssl.HttpsURLConnection

private const val MAX_BANK_BYTES = 2L * 1024 * 1024 * 1024
private const val MAX_BANK_MANIFEST = 512 * 1024
private const val STORAGE_MARGIN = 16L * 1024 * 1024
private const val QA_BANK_PUBLIC_KEY = "MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAsnktGp3b+2zXl25UnOcY+N/4ARXiBrAGUE6O4d03oJUgbq6Zf8KVMpJk5q0o1lfKgAAnCmNjV46QkTUJ7h2qBfq1NZWRePk7/paCrD6C0l5AL2PrfCc97FXdlE5VYJ+FHgvZI9arfRtwYmaTrz2OW1wDnpbEdqC2IooohxHUmpC/nhL23bP1oz5xbLXyuw3trDQri9sM3FpJlJ7Ux6++gwwSKv3LzoHjYsiGHz9XcOFe8h4t/4Ph1cfFCBGaN1oNBWvry0RVPIplVzOAz6RgWqzS85VRGQ5z2JobJj5x9p5G/3y8SFYpAZAA6ZJUF9mVNcloaECj2dAM7x/1WsfjiF1QRr1ZsIa+IDcmS/KTe/G5CUtaK3DmadSpmeuEqakZ7DI5fM9bAPiytI9CB2iXpT2rcGVuy5Fzom57F+h+C7sHf5RV7tJH3D7052ZkbmLw31HLn6t/q2pRErPwsfuyKFdOdnmHPV4YNkDktuassDNupjQk8lIXN0Axn8X7jsWhAgMBAAE="
private val bankDigest = Regex("[0-9a-f]{64}")
private val bankDir = Regex("[0-9a-f-]{36}")
private val bankFile = Regex("""samples/[a-zA-Z0-9_-]{1,80}\.flac""")
private val bankVersion = Regex("""(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})""")

private fun sha256(file: File): String {
    val digest = MessageDigest.getInstance("SHA-256")
    file.inputStream().use { copyScoreBounded(it, object : java.io.OutputStream() {
        override fun write(b: Int) = Unit
        override fun write(b: ByteArray, off: Int, len: Int) = Unit
    }, MAX_BANK_BYTES, digest) }
    return digest.digest().joinToString("") { "%02x".format(it.toInt() and 255) }
}

internal fun verifyBankSignature(bytes: ByteArray, signature: ByteArray, encodedKey: ByteArray): Boolean {
    val key = KeyFactory.getInstance("RSA").generatePublic(X509EncodedKeySpec(encodedKey))
    return Signature.getInstance("SHA256withRSA").run {
        initVerify(key)
        update(bytes)
        verify(signature)
    }
}

@CapacitorPlugin(name = "ScoreSoundbank")
class ScoreSoundbankPlugin : Plugin() {
    private val worker = Executors.newSingleThreadExecutor()
    private val paused = AtomicBoolean(false)
    private val active = AtomicBoolean(false)
    @Volatile private var connection: HttpsURLConnection? = null
    private val root get() = File(context.filesDir, "score-soundbank-v1")
    private val pointer get() = AtomicFile(File(root, "active"))
    private val audio get() = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private var focus: AudioFocusRequest? = null
    private val focusListener = AudioManager.OnAudioFocusChangeListener { gain ->
        if (gain < 0) notifyListeners("focusLost", JSObject())
    }

    override fun load() {
        worker.execute {
            root.mkdirs()
            File(root, "staging").deleteRecursively()
            File(root, "manual.part").delete()
            collectInactive()
        }
    }

    override fun handleOnDestroy() {
        paused.set(true)
        connection?.disconnect()
        releaseAudio()
        worker.shutdown()
        super.handleOnDestroy()
    }

    override fun handleOnPause() {
        notifyListeners("focusLost", JSObject())
        releaseAudio()
        super.handleOnPause()
    }

    @Suppress("DEPRECATION")
    @PluginMethod
    fun requestFocus(call: PluginCall) {
        val result = if (Build.VERSION.SDK_INT >= 26) {
            val current = focus ?: AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                .setOnAudioFocusChangeListener(focusListener)
                .setWillPauseWhenDucked(true).build().also { focus = it }
            audio.requestAudioFocus(current)
        } else audio.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN)
        call.resolve(JSObject().put("granted", result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED))
    }

    @Suppress("DEPRECATION")
    private fun releaseAudio() {
        if (Build.VERSION.SDK_INT >= 26) focus?.let { audio.abandonAudioFocusRequest(it) }
        else audio.abandonAudioFocus(focusListener)
    }

    @PluginMethod
    fun releaseFocus(call: PluginCall) { releaseAudio(); call.resolve() }

    private fun verify(bytes: ByteArray, signature: ByteArray): JSONObject {
        // The QA key is a separate trust domain. No existing production signer,
        // theme key or updater pin is used; release cannot accept QA content.
        if (!BuildConfig.DEBUG || !BuildConfig.APPLICATION_ID.endsWith(".qa")) throw ScoreLibraryError("bankTrust")
        val publicKey = Base64.decode(QA_BANK_PUBLIC_KEY, Base64.DEFAULT)
        val valid = runCatching { verifyBankSignature(bytes, signature, publicKey) }.getOrDefault(false)
        if (!valid) throw ScoreLibraryError("bankSignature")
        return JSONObject(bytes.toString(Charsets.UTF_8))
    }

    private fun installed(): File? {
        val name = runCatching { pointer.readFully().toString(Charsets.UTF_8) }.getOrNull() ?: return null
        if (!bankDir.matches(name)) throw ScoreLibraryError("bankIntegrity")
        val directory = File(root, "versions/$name")
        if (!directory.isDirectory) throw ScoreLibraryError("bankIntegrity")
        return directory
    }

    private fun manifest(dir: File): JSONObject {
        val bytes = File(dir, "manifest.json")
        val signature = File(dir, "manifest.sig")
        if (bytes.length() !in 1L..MAX_BANK_MANIFEST.toLong() || signature.length() !in 1..1024) throw ScoreLibraryError("bankIntegrity")
        return verify(bytes.readBytes(), signature.readBytes()).also { inventory(it) }
    }

    private data class Sample(val path: String, val size: Long, val sha: String)

    private fun inventory(info: JSONObject): List<Sample> {
        if (info.optInt("schemaVersion") != 1 || info.optString("id") != "salamander-v3" ||
            !bankVersion.matches(info.optString("version"))) throw ScoreLibraryError("bankFormat")
        val values = info.getJSONArray("files")
        if (values.length() !in 480..1500) throw ScoreLibraryError("bankFormat")
        val files = (0 until values.length()).map {
            val item = values.getJSONObject(it)
            Sample(item.getString("path"), item.getLong("bytes"), item.getString("sha256"))
        }
        if (files.any { !bankFile.matches(it.path) || it.size !in 1..(48L*1024*1024) || !bankDigest.matches(it.sha) } ||
            files.map { it.path }.distinct().size != files.size || files.sumOf { it.size } > MAX_BANK_BYTES) throw ScoreLibraryError("bankFormat")
        val anchors = info.getJSONArray("anchors")
        val paths = files.map { it.path }.toSet()
        if (anchors.length() != 30 * 16) throw ScoreLibraryError("bankFormat")
        val pairs = mutableSetOf<Pair<Int, Int>>()
        val byRoot = mutableMapOf<Int, MutableList<Pair<Int,Int>>>()
        for (i in 0 until anchors.length()) {
            val a = anchors.getJSONObject(i)
            val pitch = a.getInt("root")
            val low = a.getInt("low")
            val high = a.getInt("high")
            val keyLow = a.getInt("keyLow")
            val keyHigh = a.getInt("keyHigh")
            if (pitch !in 21..108 || (pitch - 21) % 3 != 0 || low !in 1..127 ||
                keyLow != maxOf(21,pitch-1) || keyHigh != minOf(108,pitch+1) ||
                high !in low..127 || a.getString("path") !in paths || !pairs.add(pitch to low)) throw ScoreLibraryError("bankFormat")
            byRoot.getOrPut(pitch) { mutableListOf() }.add(low to high)
        }
        if (byRoot.size != 30 || byRoot.values.any { ranges ->
            val sorted = ranges.sortedBy { it.first }
            sorted.size != 16 || sorted.first().first != 1 || sorted.last().second != 127 ||
                sorted.zipWithNext().any { (a,b) -> a.second + 1 != b.first }
        }) throw ScoreLibraryError("bankFormat")
        return files
    }

    private fun state(): JSObject {
        val directory = installed() ?: return JSObject().put("installed", false)
        val data = manifest(directory)
        val files = inventory(data)
        if (files.any { File(directory, it.path).length() != it.size }) throw ScoreLibraryError("bankIntegrity")
        return JSObject().put("installed", true).put("manifest", data).put("directory", directory.absolutePath)
    }

    @PluginMethod
    fun status(call: PluginCall) = run(call) { state() }

    private fun checkSpace(bytes: Long) {
        if (StatFs(root.absolutePath).availableBytes < bytes + STORAGE_MARGIN) throw ScoreLibraryError("bankSpace")
    }

    private fun applyBank(archive: File): JSObject {
        val stage = File(root, "staging/" + UUID.randomUUID())
        if (!stage.mkdirs()) throw ScoreLibraryError("storage")
        try {
            ZipFile(archive).use { zip ->
                fun read(name: String, bound: Long): ByteArray {
                    val entry = zip.getEntry(name) ?: throw ScoreLibraryError("bankFormat")
                    if (entry.size !in 1..bound) throw ScoreLibraryError("bankFormat")
                    val output = java.io.ByteArrayOutputStream()
                    zip.getInputStream(entry).use { copyScoreBounded(it, output, bound) }
                    return output.toByteArray()
                }
                val bytes = read("manifest.json", MAX_BANK_MANIFEST.toLong())
                val signature = read("manifest.sig", 1024)
                val files = inventory(verify(bytes, signature))
                val names = zip.entries().asSequence().map { it.name }.take(files.size+3).toList()
                val expected = files.map { it.path }.toSet() + setOf("manifest.json","manifest.sig")
                if (names.toSet() != expected || names.size != expected.size || names.any { !safeScoreZipName(it) }) throw ScoreLibraryError("bankFormat")
                checkSpace(files.sumOf { it.size })
                File(stage, "samples").mkdirs()
                for ((i,sample) in files.withIndex()) {
                    val entry = zip.getEntry(sample.path)
                    val destination = File(stage, sample.path)
                    if (entry.size != sample.size) throw ScoreLibraryError("bankIntegrity")
                    zip.getInputStream(entry).use { input ->
                        destination.outputStream().use { out ->
                            if (copyScoreBounded(input,out,sample.size) != sample.size) throw ScoreLibraryError("bankIntegrity")
                        }
                    }
                    if (sha256(destination) != sample.sha) throw ScoreLibraryError("bankIntegrity")
                    if (i % 12 == 0) progress("installing", i.toLong(), files.size.toLong(), 0)
                }
                File(stage,"manifest.json").writeBytes(bytes)
                File(stage,"manifest.sig").writeBytes(signature)
            }
            val destination = File(root,"versions/" + stage.name)
            destination.parentFile!!.mkdirs()
            if (!stage.renameTo(destination)) throw ScoreLibraryError("storage")
            val next = pointer.startWrite()
            try {
                next.write(destination.name.toByteArray(Charsets.UTF_8))
                pointer.finishWrite(next)
            } catch (error: Exception) {
                pointer.failWrite(next)
                throw error
            }
            collectInactive()
            return state()
        } finally {
            stage.deleteRecursively()
        }
    }

    private fun collectInactive() {
        val used = runCatching { installed()?.name }.getOrNull()
        File(root,"versions").listFiles()?.filter { bankDir.matches(it.name) && it.name != used }?.forEach { it.deleteRecursively() }
    }

    @PluginMethod
    fun pickBank(call: PluginCall) {
        if (active.get()) { call.reject("bankBusy"); return }
        startActivityForResult(call, Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
        },"bankPicked")
    }

    @ActivityCallback
    fun bankPicked(call: PluginCall, result: ActivityResult) {
        if (result.resultCode != Activity.RESULT_OK) { call.resolve(JSObject().put("cancelled",true)); return }
        operation(call) {
            val source = result.data?.data ?: throw ScoreLibraryError("bankFormat")
            val archive = File(root,"manual.part")
            try {
                val declared = context.contentResolver.openAssetFileDescriptor(source,"r")?.use { it.length } ?: -1
                if (declared > MAX_BANK_BYTES) throw ScoreLibraryError("tooLarge")
                checkSpace(if (declared > 0) declared else STORAGE_MARGIN)
                context.contentResolver.openInputStream(source)?.use { stream ->
                    archive.outputStream().use { out -> copyScoreBounded(stream,out,MAX_BANK_BYTES) }
                } ?: throw ScoreLibraryError("storage")
                applyBank(archive)
            } finally { archive.delete() }
        }
    }

    private fun open(raw: String, range: Long = 0): HttpsURLConnection {
        var url = URI(raw)
        repeat(6) {
            if (url.scheme != "https" || url.host.isNullOrBlank() || url.userInfo != null || url.fragment != null) throw ScoreLibraryError("bankUrl")
            val http = url.toURL().openConnection() as HttpsURLConnection
            connection = http
            http.instanceFollowRedirects = false
            http.connectTimeout = 12000
            http.readTimeout = 12000
            http.setRequestProperty("Accept-Encoding","identity")
            if (range > 0) http.setRequestProperty("Range","bytes=$range-")
            if (http.responseCode in listOf(301,302,303,307,308)) {
                val location = http.getHeaderField("Location") ?: throw ScoreLibraryError("bankNetwork")
                http.disconnect()
                url = url.resolve(location)
            } else return http
        }
        throw ScoreLibraryError("bankNetwork")
    }

    private fun catalog(url: String): JSONObject {
        val http = open(url)
        try {
            if (http.responseCode != 200) throw ScoreLibraryError("bankNetwork")
            val output = java.io.ByteArrayOutputStream()
            http.inputStream.use { copyScoreBounded(it,output,64*1024L) }
            val envelope = JSONObject(output.toString("UTF-8"))
            val data = verify(Base64.decode(envelope.getString("payload"),Base64.DEFAULT), Base64.decode(envelope.getString("signature"),Base64.DEFAULT))
            if (data.optInt("schemaVersion") != 1 || data.optString("id") != "salamander-v3" ||
                data.optLong("bytes") !in 1..MAX_BANK_BYTES || !bankDigest.matches(data.optString("sha256")) ||
                !bankVersion.matches(data.optString("version"))) throw ScoreLibraryError("bankFormat")
            return data
        } finally { http.disconnect() }
    }

    @PluginMethod
    fun check(call: PluginCall) = operation(call) {
        val data = catalog(call.getString("url") ?: throw ScoreLibraryError("bankUrl"))
        JSObject().put("version",data.getString("version")).put("bytes",data.getLong("bytes"))
    }

    @PluginMethod
    fun download(call: PluginCall) = operation(call) {
        val data = catalog(call.getString("url") ?: throw ScoreLibraryError("bankUrl"))
        val size = data.getLong("bytes")
        val hash = data.getString("sha256")
        val part = File(root, "download-$hash.part")
        root.listFiles()?.filter { it.name.matches(Regex("download-[0-9a-f]{64}\\.part")) && it != part }?.forEach { it.delete() }
        if (part.length() > size) part.delete()
        var offset = part.length()
        checkSpace(size-offset)
        if (offset < size) {
            val http = open(data.getString("url"),offset)
            try {
                val resume = offset > 0 && http.responseCode == 206 &&
                    http.getHeaderField("Content-Range") == "bytes $offset-${size-1}/$size"
                if (!resume && http.responseCode != 200) throw ScoreLibraryError("bankNetwork")
                if (!resume) { offset=0; checkSpace(size) }
                val started = System.nanoTime()
                var written = offset
                var last = 0L
                http.inputStream.use { input ->
                    java.io.FileOutputStream(part,resume).use { out ->
                        val buffer=ByteArray(128*1024)
                        while (true) {
                            if (paused.get()) throw ScoreLibraryError("bankPaused")
                            val count=input.read(buffer)
                            if (count < 0) break
                            written += count
                            if (written > size) { part.delete(); throw ScoreLibraryError("bankIntegrity") }
                            out.write(buffer,0,count)
                            val now = System.nanoTime()
                            if (now-last > 250_000_000L) {
                                val speed = ((written-offset)*1e9/(now-started).coerceAtLeast(1)).toLong()
                                progress("downloading",written,size,speed)
                                last=now
                            }
                        }
                    }
                }
            } finally { http.disconnect() }
        }
        if (paused.get()) throw ScoreLibraryError("bankPaused")
        if (part.length()!=size) throw ScoreLibraryError("bankNetwork")
        if (sha256(part)!=hash) { part.delete(); throw ScoreLibraryError("bankIntegrity") }
        val result = applyBank(part)
        part.delete()
        result
    }

    @PluginMethod
    fun pauseDownload(call: PluginCall) {
        paused.set(true)
        connection?.disconnect()
        call.resolve()
    }

    @PluginMethod
    fun verifyInstalled(call: PluginCall) = operation(call) {
        val directory = installed() ?: throw ScoreLibraryError("bankMissing")
        val files = inventory(manifest(directory))
        for ((i,file) in files.withIndex()) {
            if (sha256(File(directory,file.path))!=file.sha) throw ScoreLibraryError("bankIntegrity")
            if (i%12==0) progress("verifying",i.toLong(),files.size.toLong(),0)
        }
        state()
    }

    @PluginMethod
    fun uninstall(call: PluginCall) = operation(call) {
        pointer.delete()
        collectInactive()
        root.listFiles()?.filter { it.name.matches(Regex("download-[0-9a-f]{64}\\.part")) }?.forEach { it.delete() }
        state()
    }

    private fun progress(stage: String, received: Long, total: Long, speed: Long) {
        notifyListeners("bankProgress",JSObject().put("stage",stage).put("received",received).put("total",total).put("bytesPerSecond",speed))
    }

    private fun run(call: PluginCall, action: () -> JSObject) {
        worker.execute {
            try { call.resolve(action()) }
            catch (error: ScoreLibraryError) { call.reject(error.code) }
            catch (error: Exception) { call.reject("bankIntegrity") }
        }
    }

    private fun operation(call: PluginCall, action: () -> JSObject) {
        if (!active.compareAndSet(false,true)) { call.reject("bankBusy"); return }
        paused.set(false)
        worker.execute {
            val result = runCatching(action)
            connection?.disconnect()
            connection = null
            active.set(false)
            result.onSuccess { call.resolve(it) }.onFailure { error ->
                call.reject(if (paused.get()) "bankPaused" else (error as? ScoreLibraryError)?.code ?: "bankFailed")
            }
        }
    }
}
