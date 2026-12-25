package com.dotameta.client

import android.app.Activity
import android.content.Intent
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.core.content.FileProvider
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.atomic.AtomicBoolean
import org.json.JSONObject

/** Скачивает APK из релизов проекта, сверяет контрольную сумму и открывает установку Android. */
class Updater(private val activity: Activity, private val webView: WebView) {
  private val busy = AtomicBoolean(false)

  @JavascriptInterface
  fun install(url: String, sha256: String) {
    if (!busy.compareAndSet(false, true)) return
    Thread {
      try {
        val apk = download(url, sha256)
        val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", apk)
        // Без отдельной задачи: иначе после отмены Android показывает старое окно, а не установку.
        activity.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
          .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
        send("done", "")
      } catch (e: Exception) {
        send("error", e.message ?: "неизвестная ошибка")
      } finally {
        busy.set(false)
      }
    }.start()
  }

  private fun download(url: String, sha256: String): File {
    require(url.startsWith(SOURCE) && url.endsWith(".apk")) { "неизвестный адрес обновления" }
    val file = File(activity.cacheDir, "update.apk")
    val http = URL(url).openConnection() as HttpURLConnection
    http.connectTimeout = 20_000
    http.readTimeout = 30_000
    try {
      if (http.responseCode != 200) throw Exception("GitHub ответил ${http.responseCode}")
      val total = http.contentLength.toLong()
      val hash = MessageDigest.getInstance("SHA-256")
      http.inputStream.use { input -> file.outputStream().use { out ->
        val buffer = ByteArray(64 * 1024)
        var done = 0L
        var shown = 0L
        while (true) {
          val n = input.read(buffer)
          if (n < 0) break
          hash.update(buffer, 0, n)
          out.write(buffer, 0, n)
          done += n
          val percent = if (total > 0) done * 100 / total else 0
          if (percent != shown) { shown = percent; send("progress", percent.toString()) }
        }
      } }
      if (!hash.digest().joinToString("") { "%02x".format(it) }.equals(sha256, ignoreCase = true)) {
        file.delete()
        throw Exception("контрольная сумма файла не совпала")
      }
      return file
    } finally {
      http.disconnect()
    }
  }

  private fun send(state: String, value: String) = webView.post {
    webView.evaluateJavascript("window.onAndroidUpdate?.(${JSONObject.quote(state)}, ${JSONObject.quote(value)})", null)
  }

  companion object { private const val SOURCE = "https://github.com/Ruketsu/dota-meta/releases/download/" }
}
