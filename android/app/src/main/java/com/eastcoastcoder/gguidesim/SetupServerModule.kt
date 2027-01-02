package com.eastcoastcoder.gguidesim

import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.URL
import java.nio.charset.StandardCharsets
import java.io.ByteArrayOutputStream
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import kotlin.concurrent.thread

private data class SetupSources(
  val playlistUrl: String,
  val epgUrl: String,
)

class SetupServerModule(
  private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext), LifecycleEventListener {

  private val executor: ExecutorService = Executors.newCachedThreadPool()
  private var serverSocket: ServerSocket? = null
  private var url: String = ""
  @Volatile private var savedSources = SetupSources("", "")

  init {
    reactContext.addLifecycleEventListener(this)
    start()
  }

  override fun getName(): String = "SetupServer"

  @ReactMethod
  fun getUrl(promise: Promise) {
    promise.resolve(url)
  }

  @ReactMethod
  fun setSources(playlistUrl: String, epgUrl: String) {
    savedSources = SetupSources(playlistUrl, epgUrl)
  }

  @ReactMethod
  fun detectPlaylist(playlistUrl: String, promise: Promise) {
    executor.execute {
      try {
        val detected = fetchEpgUrl(playlistUrl)
        promise.resolve(detected)
      } catch (_: Throwable) {
        promise.resolve(null)
      }
    }
  }

  private fun start() {
    if (serverSocket != null) {
      return
    }
    var socket: ServerSocket? = null
    for (port in 8787..8796) {
      try {
        socket = ServerSocket().apply {
          reuseAddress = true
          bind(InetSocketAddress(port))
        }
        break
      } catch (_: Throwable) {
        socket?.close()
      }
    }
    val bound = socket ?: return
    serverSocket = bound
    val port = bound.localPort
    val address = firstSiteLocalIpv4()
    url = "http://$address:$port/"
    thread(name = "g-guide-setup-server", isDaemon = true) {
      try {
        while (!bound.isClosed) {
          val client = bound.accept()
          executor.execute { handle(client) }
        }
      } catch (_: Throwable) {
      }
    }
  }

  fun stop() {
    try {
      serverSocket?.close()
    } catch (_: Throwable) {
    }
    serverSocket = null
  }

  private fun handle(client: java.net.Socket) {
    client.use { socket ->
      val input = socket.getInputStream()
      val output = socket.getOutputStream()
      val reader = input.bufferedReader(StandardCharsets.UTF_8)
      val requestLine = reader.readLine() ?: return
      val parts = requestLine.split(' ')
      if (parts.size < 2) {
        write(output, 400, "text/plain", "Bad Request")
        return
      }
      val method = parts[0].uppercase()
      val path = parts[1].substringBefore('?')
      if (path != "/" && path != "/detect" && path != "/save") {
        write(output, 404, "text/plain", "Not Found")
        return
      }
      if (method == "GET" && path == "/") {
        write(output, 200, "text/html; charset=utf-8", htmlPage(savedSources))
        return
      }
      if (method == "POST" && path == "/detect") {
        val body = readRequestBody(reader)
        val playlistUrl = readJsonString(body, "playlistUrl")?.trim().orEmpty()
        val detected = try {
          fetchEpgUrl(playlistUrl)
        } catch (_: Throwable) {
          null
        }
        val json = if (detected == null) {
          "{}"
        } else {
          """{"epgUrl":"${jsonEscape(detected)}"}"""
        }
        write(output, 200, "application/json", json)
        return
      }
      if (method == "POST" && path == "/save") {
        val body = readRequestBody(reader)
        val playlistUrl = readJsonString(body, "playlistUrl")?.trim().orEmpty()
        val epgUrl = readJsonString(body, "epgUrl")?.trim().orEmpty()
        savedSources = SetupSources(playlistUrl, epgUrl)
        if (reactContext.hasActiveCatalystInstance()) {
          reactContext
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit("SetupServerSave", Arguments.createMap().apply {
              putString("playlistUrl", playlistUrl)
              putString("epgUrl", epgUrl)
            })
        }
        write(output, 200, "application/json", "{}")
        return
      }
      write(output, 404, "text/plain", "Not Found")
    }
  }

  private fun readRequestBody(reader: java.io.BufferedReader): String {
    var contentLength = 0
    var line = reader.readLine()
    while (line != null && line.isNotEmpty()) {
      val colon = line.indexOf(':')
      if (colon >= 0 && line.substring(0, colon).equals("Content-Length", true)) {
        contentLength = line.substring(colon + 1).trim().toIntOrNull() ?: 0
      }
      line = reader.readLine()
    }
    val chars = CharArray(contentLength)
    var read = 0
    while (read < contentLength) {
      val count = reader.read(chars, read, contentLength - read)
      if (count < 0) break
      read += count
    }
    return String(chars, 0, read)
  }

  private fun fetchEpgUrl(playlistUrl: String): String? {
    if (!playlistUrl.startsWith("http://", true) &&
      !playlistUrl.startsWith("https://", true)
    ) {
      return null
    }
    val connection = URL(playlistUrl).openConnection() as HttpURLConnection
    try {
      connection.requestMethod = "GET"
      connection.setRequestProperty("User-Agent", "G-Guide")
      connection.setRequestProperty("Range", "bytes=0-8191")
      connection.connectTimeout = 5000
      connection.readTimeout = 5000
      if (connection.responseCode !in 200..299) {
        return null
      }
      val bytes = connection.inputStream.use { input ->
        val output = ByteArrayOutputStream(8192)
        val buffer = ByteArray(1024)
        var remaining = 8192
        while (remaining > 0) {
          val count = input.read(buffer, 0, minOf(buffer.size, remaining))
          if (count < 0) break
          output.write(buffer, 0, count)
          remaining -= count
        }
        output.toByteArray()
      }
      val text = String(bytes, StandardCharsets.UTF_8)
      val firstLine = text.lineSequence().firstOrNull()?.trim().orEmpty()
      if (!firstLine.startsWith("#EXTM3U", true)) {
        return null
      }
      for (attribute in listOf("url-tvg", "x-tvg-url", "tvg-url")) {
        val pattern = Regex(
          "(?i)(?:^|\\s)" + Regex.escape(attribute) +
            "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s]+))",
        )
        val match = pattern.find(firstLine) ?: continue
        val value = match.groupValues.drop(1).firstOrNull { it.isNotEmpty() }.orEmpty()
        val url = value.split(',').map { it.trim() }
          .firstOrNull {
            it.startsWith("http://", true) || it.startsWith("https://", true)
          }
        if (url != null) return url
      }
      return null
    } finally {
      connection.disconnect()
    }
  }

  private fun readJsonString(body: String, key: String): String? {
    val pattern = Regex(
      "\"" + Regex.escape(key) + "\"\\s*:\\s*\"((?:\\\\.|[^\"\\\\])*)\"",
    )
    val match = pattern.find(body) ?: return null
    return match.groupValues[1]
      .replace("\\\"", "\"")
      .replace("\\\\", "\\")
  }

  private fun write(
    output: java.io.OutputStream,
    status: Int,
    contentType: String,
    body: String,
  ) {
    val bytes = body.toByteArray(StandardCharsets.UTF_8)
    val reason = if (status == 200) "OK" else "Not Found"
    val headers =
      "HTTP/1.1 $status $reason\r\n" +
        "Content-Type: $contentType\r\n" +
        "Content-Length: ${bytes.size}\r\n" +
        "Cache-Control: no-store\r\n" +
        "Connection: close\r\n\r\n"
    output.write(headers.toByteArray(StandardCharsets.UTF_8))
    output.write(bytes)
    output.flush()
  }

  private fun firstSiteLocalIpv4(): String {
    val addresses = mutableListOf<String>()
    NetworkInterface.getNetworkInterfaces().toList().forEach { iface ->
      iface.inetAddresses.toList().forEach { address ->
        if (address is Inet4Address &&
          !address.isLoopbackAddress &&
          !address.isLinkLocalAddress
        ) {
          addresses.add(address.hostAddress ?: "")
        }
      }
    }
    return addresses.firstOrNull { it.isNotEmpty() } ?: "127.0.0.1"
  }

  private fun jsonEscape(value: String): String =
    value.replace("\\", "\\\\").replace("\"", "\\\"")

  private fun htmlPage(sources: SetupSources): String = """
    <!doctype html>
    <html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>G-Guide</title><style>
    body{font-family:sans-serif;margin:24px;background:#111;color:#fff}
    label{display:block;margin:18px 0 6px;font-weight:700}input,button{box-sizing:border-box;width:100%;font-size:18px;padding:12px}
    input{background:#222;color:#fff;border:1px solid #777}button{margin-top:18px;background:#1763a5;color:#fff;border:0;font-weight:700}
    #status{margin-top:12px;color:#bbb}
    </style></head><body>
    <h1 id="title">G-Guide</h1>
    <label id="playlistLabel" for="playlist">IPTV</label>
    <input id="playlist" type="url" autocapitalize="none" autocomplete="off">
    <label id="epgLabel" for="epg">EPG</label>
    <input id="epg" type="url" autocapitalize="none" autocomplete="off">
    <button id="save" type="button"></button><div id="status"></div>
    <script>
    const playlistInput=document.getElementById('playlist');
    const epgInput=document.getElementById('epg');
    playlistInput.value=${jsonString(sources.playlistUrl)};
    epgInput.value=${jsonString(sources.epgUrl)};
    const ja=navigator.language.startsWith('ja');
    document.getElementById('playlistLabel').textContent='IPTV';
    document.getElementById('epgLabel').textContent='EPG';
    document.getElementById('save').textContent=ja?'保存':'Save';
    async function detect(){
      const playlist=playlistInput.value.trim();
      if(!playlist)return;
      if(!epgInput.value.trim()){
        const response=await fetch('/detect',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({playlistUrl:playlist})});
        const data=await response.json();
        if(data.epgUrl&&!epgInput.value.trim())epgInput.value=data.epgUrl;
      }
    }
    playlistInput.addEventListener('change',detect);
    playlistInput.addEventListener('blur',detect);
    document.getElementById('save').addEventListener('click',async()=>{
      const playlistUrl=playlistInput.value.trim();
      const epgUrl=epgInput.value.trim();
      const response=await fetch('/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({playlistUrl,epgUrl})});
      document.getElementById('status').textContent=response.ok?(ja?'保存しました':'Saved'):(ja?'保存できませんでした':'Save failed');
    });
    </script></body></html>
  """.trimIndent()

  private fun jsonString(value: String): String =
    org.json.JSONObject.quote(value)
      .replace("<", "\\u003c")
      .replace(">", "\\u003e")
      .replace("&", "\\u0026")

  override fun onHostResume() {}
  override fun onHostPause() {}
  override fun onHostDestroy() {
    stop()
  }
}
