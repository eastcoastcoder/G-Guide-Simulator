package com.mytvapp

import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.media.tv.TvContract
import android.media.tv.TvView
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule

class LivePreviewModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext), LifecycleEventListener {

  companion object {
    private const val TVIRL_PACKAGE = "by.stari4ek.tvirl"
    private const val READ_TV_LISTINGS_PERMISSION =
      "android.permission.READ_TV_LISTINGS"
  }

  private var tvView: TvView? = null
  private var playerView: PlayerView? = null
  private var exoPlayer: ExoPlayer? = null
  private var frameX = 0
  private var frameY = 0
  private var frameWidth = 0
  private var frameHeight = 0
  private var frameDipX = 0
  private var frameDipY = 0
  private var frameDipWidth = 0
  private var frameDipHeight = 0
  @Volatile
  private var lastInputId: String? = null
  @Volatile
  private var lastChannelId: String? = null
  @Volatile
  private var paused = false
  @Volatile
  private var tunePending = false
  @Volatile
  private var playbackActive = false
  @Volatile
  private var lastStreamUrl: String? = null
  @Volatile
  private var streamActive = false

  init {
    reactContext.addLifecycleEventListener(this)
  }

  override fun getName(): String = "LivePreview"

  @ReactMethod
  fun addListener(eventName: String) {
    // Required by NativeEventEmitter on Android.
  }

  @ReactMethod
  fun removeListeners(count: Int) {
    // Required by NativeEventEmitter on Android.
  }

  private fun getActivity(): Activity? = reactContext.currentActivity

  private fun onMainThread(action: () -> Unit) {
    getActivity()?.runOnUiThread(action)
  }

  private fun ensureView(): TvView {
    tvView?.let { return it }
    val activity = getActivity() ?: throw IllegalStateException("No activity")
    val root = activity.findViewById<ViewGroup>(android.R.id.content)
    val view = TvView(activity)
    view.setZOrderMediaOverlay(true)
    view.visibility = View.GONE
    view.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ ->
      dispatchPendingTune()
    }
    root.addView(view)
    tvView = view
    return view
  }

  private fun ensureStreamView(): PlayerView {
    playerView?.let { return it }
    val activity = getActivity() ?: throw IllegalStateException("No activity")
    val root = activity.findViewById<ViewGroup>(android.R.id.content)
    val view = PlayerView(activity)
    view.useController = false
    view.visibility = View.GONE
    root.addView(view)
    playerView = view
    return view
  }

  private fun prepareStream(url: String) {
    val activity = getActivity() ?: return
    val view = ensureStreamView()
    exoPlayer?.release()
    val httpFactory = DefaultHttpDataSource.Factory()
      .setUserAgent("G-Guide")
    val player = ExoPlayer.Builder(activity)
      .setMediaSourceFactory(
        androidx.media3.exoplayer.source.DefaultMediaSourceFactory(httpFactory),
      )
      .build()
    player.addListener(object : Player.Listener {
      override fun onPlaybackStateChanged(playbackState: Int) {
        if (playbackState == Player.STATE_READY) {
          emitStatus("playing")
        }
      }

      override fun onPlayerError(error: PlaybackException) {
        emitStatus("unavailable")
      }
    })
    exoPlayer = player
    view.player = player
    player.setMediaItem(MediaItem.fromUri(url))
    emitStatus("tuning")
    player.prepare()
    player.playWhenReady = true
  }

  private fun dispatchPendingTune() {
    val view = tvView ?: return
    if (paused || !tunePending || view.visibility != View.VISIBLE) {
      return
    }
    val width = view.width
    val height = view.height
    if (width < 2 || height < 2 || width % 2 != 0 || height % 2 != 0) {
      return
    }
    val inputId = lastInputId ?: return
    val channelId = lastChannelId ?: return
    view.tune(inputId, TvContract.buildChannelUri(channelId.toLong()))
    tunePending = false
    emitStatus("playing")
  }

  private fun emitStatus(status: String) {
    reactContext
      .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
      .emit("LivePreviewStatus", Arguments.createMap().apply {
        putString("status", status)
      })
  }

  @ReactMethod
  fun listChannels(promise: Promise) {
    val context: Context = reactContext
    val result = Arguments.createMap()
    val channels = Arguments.createArray()
    val granted = reactContext.checkSelfPermission(
      READ_TV_LISTINGS_PERMISSION,
    ) == PackageManager.PERMISSION_GRANTED
    if (!granted) {
      getActivity()?.requestPermissions(
        arrayOf(READ_TV_LISTINGS_PERMISSION),
        7311,
      )
      result.putArray("channels", channels)
      result.putString("status", "permission")
      promise.resolve(result)
      emitStatus("permission")
      return
    }

    try {
      val cursor = context.contentResolver.query(
        TvContract.Channels.CONTENT_URI,
        arrayOf(
          TvContract.Channels._ID,
          TvContract.Channels.COLUMN_INPUT_ID,
          TvContract.Channels.COLUMN_DISPLAY_NAME,
          TvContract.Channels.COLUMN_DISPLAY_NUMBER,
          TvContract.Channels.COLUMN_INTERNAL_PROVIDER_ID,
          TvContract.Channels.COLUMN_TYPE,
          TvContract.Channels.COLUMN_BROWSABLE,
        ),
        null,
        null,
        null,
      )
      cursor?.use {
        val idIndex = it.getColumnIndex(TvContract.Channels._ID)
        val inputIndex =
          it.getColumnIndex(TvContract.Channels.COLUMN_INPUT_ID)
        val nameIndex =
          it.getColumnIndex(TvContract.Channels.COLUMN_DISPLAY_NAME)
        val numberIndex =
          it.getColumnIndex(TvContract.Channels.COLUMN_DISPLAY_NUMBER)
        val providerIdIndex =
          it.getColumnIndex(TvContract.Channels.COLUMN_INTERNAL_PROVIDER_ID)
        val browsableIndex =
          it.getColumnIndex(TvContract.Channels.COLUMN_BROWSABLE)
        while (it.moveToNext()) {
          if (browsableIndex >= 0 && it.getInt(browsableIndex) != 1) {
            continue
          }
          val inputId =
            if (inputIndex >= 0) it.getString(inputIndex) else null
          if (inputId == null ||
            !inputId.startsWith("$TVIRL_PACKAGE/")
          ) {
            continue
          }
          val id = if (idIndex >= 0) it.getLong(idIndex).toString() else ""
          val name =
            if (nameIndex >= 0) it.getString(nameIndex) else null
          val number =
            if (numberIndex >= 0) it.getString(numberIndex) else null
          val internalProviderId =
            if (providerIdIndex >= 0) it.getString(providerIdIndex) else null
          channels.pushMap(Arguments.createMap().apply {
            putString("id", id)
            putString("inputId", inputId)
            putString("displayName", name ?: "")
            putString("displayNumber", number ?: "")
            putString("internalProviderId", internalProviderId)
          })
        }
      }

      result.putArray("channels", channels)
      result.putString("status", if (channels.size() == 0) "unavailable" else "playing")
      promise.resolve(result)
    } catch (_: SecurityException) {
      result.putArray("channels", channels)
      result.putString("status", "permission")
      promise.resolve(result)
      emitStatus("permission")
    }
  }

  @ReactMethod
  fun listPrograms(promise: Promise) {
    val context: Context = reactContext
    val result = Arguments.createMap()
    val channels = Arguments.createArray()
    val programs = Arguments.createArray()
    val granted = reactContext.checkSelfPermission(
      READ_TV_LISTINGS_PERMISSION,
    ) == PackageManager.PERMISSION_GRANTED
    if (!granted) {
      getActivity()?.requestPermissions(
        arrayOf(READ_TV_LISTINGS_PERMISSION),
        7311,
      )
      result.putArray("channels", channels)
      result.putArray("programs", programs)
      result.putString("status", "permission")
      promise.resolve(result)
      emitStatus("permission")
      return
    }

    try {
      val channelIds = mutableListOf<String>()
      val cursor = context.contentResolver.query(
        TvContract.Channels.CONTENT_URI,
        arrayOf(
          TvContract.Channels._ID,
          TvContract.Channels.COLUMN_INPUT_ID,
          TvContract.Channels.COLUMN_DISPLAY_NAME,
          TvContract.Channels.COLUMN_DISPLAY_NUMBER,
          TvContract.Channels.COLUMN_INTERNAL_PROVIDER_ID,
          TvContract.Channels.COLUMN_BROWSABLE,
        ),
        null,
        null,
        null,
      )
      cursor?.use {
        val idIndex = it.getColumnIndex(TvContract.Channels._ID)
        val inputIndex =
          it.getColumnIndex(TvContract.Channels.COLUMN_INPUT_ID)
        val nameIndex =
          it.getColumnIndex(TvContract.Channels.COLUMN_DISPLAY_NAME)
        val numberIndex =
          it.getColumnIndex(TvContract.Channels.COLUMN_DISPLAY_NUMBER)
        val providerIdIndex =
          it.getColumnIndex(TvContract.Channels.COLUMN_INTERNAL_PROVIDER_ID)
        val browsableIndex =
          it.getColumnIndex(TvContract.Channels.COLUMN_BROWSABLE)
        while (it.moveToNext()) {
          if (browsableIndex >= 0 && it.getInt(browsableIndex) != 1) {
            continue
          }
          val inputId =
            if (inputIndex >= 0) it.getString(inputIndex) else null
          if (inputId == null ||
            !inputId.startsWith("$TVIRL_PACKAGE/")
          ) {
            continue
          }
          val id = if (idIndex >= 0) it.getLong(idIndex).toString() else ""
          if (id == "") {
            continue
          }
          channelIds.add(id)
          val name =
            if (nameIndex >= 0) it.getString(nameIndex) else null
          val number =
            if (numberIndex >= 0) it.getString(numberIndex) else null
          val internalProviderId =
            if (providerIdIndex >= 0) it.getString(providerIdIndex) else null
          channels.pushMap(Arguments.createMap().apply {
            putString("id", id)
            putString("inputId", inputId)
            putString("displayName", name ?: "")
            putString("displayNumber", number ?: "")
            putString("internalProviderId", internalProviderId)
          })
        }
      }

      if (channelIds.isEmpty()) {
        result.putArray("channels", channels)
        result.putArray("programs", programs)
        result.putString("status", "unavailable")
        promise.resolve(result)
        return
      }

      val now = System.currentTimeMillis()
      val windowStart = now - 24 * 60 * 60 * 1000
      val windowEnd = now + 8 * 24 * 60 * 60 * 1000
      val channelSet = channelIds.toSet()
      val programCursor = context.contentResolver.query(
        TvContract.Programs.CONTENT_URI,
        arrayOf(
          TvContract.Programs.COLUMN_CHANNEL_ID,
          TvContract.Programs.COLUMN_TITLE,
          TvContract.Programs.COLUMN_SHORT_DESCRIPTION,
          TvContract.Programs.COLUMN_LONG_DESCRIPTION,
          TvContract.Programs.COLUMN_CANONICAL_GENRE,
          TvContract.Programs.COLUMN_START_TIME_UTC_MILLIS,
          TvContract.Programs.COLUMN_END_TIME_UTC_MILLIS,
        ),
        "${TvContract.Programs.COLUMN_END_TIME_UTC_MILLIS} >= ? AND " +
          "${TvContract.Programs.COLUMN_START_TIME_UTC_MILLIS} <= ?",
        arrayOf(windowStart.toString(), windowEnd.toString()),
        null,
      )
      programCursor?.use {
        val channelIndex =
          it.getColumnIndex(TvContract.Programs.COLUMN_CHANNEL_ID)
        val titleIndex =
          it.getColumnIndex(TvContract.Programs.COLUMN_TITLE)
        val shortIndex =
          it.getColumnIndex(TvContract.Programs.COLUMN_SHORT_DESCRIPTION)
        val longIndex =
          it.getColumnIndex(TvContract.Programs.COLUMN_LONG_DESCRIPTION)
        val genreIndex =
          it.getColumnIndex(TvContract.Programs.COLUMN_CANONICAL_GENRE)
        val startIndex =
          it.getColumnIndex(TvContract.Programs.COLUMN_START_TIME_UTC_MILLIS)
        val endIndex =
          it.getColumnIndex(TvContract.Programs.COLUMN_END_TIME_UTC_MILLIS)
        while (it.moveToNext()) {
          val channelId =
            if (channelIndex >= 0) it.getLong(channelIndex).toString() else ""
          if (channelId == "" || !channelSet.contains(channelId)) {
            continue
          }
          val title =
            if (titleIndex >= 0) it.getString(titleIndex) else null
          val longDescription =
            if (longIndex >= 0) it.getString(longIndex) else null
          val shortDescription =
            if (shortIndex >= 0) it.getString(shortIndex) else null
          val genre =
            if (genreIndex >= 0) it.getString(genreIndex) else null
          val startMs =
            if (startIndex >= 0) it.getLong(startIndex) else 0L
          val endMs =
            if (endIndex >= 0) it.getLong(endIndex) else 0L
          programs.pushMap(Arguments.createMap().apply {
            putString("channelId", channelId)
            putString("title", title ?: "")
            putString("description", longDescription ?: shortDescription ?: "")
            putString("genre", genre ?: "")
            putDouble("startMs", startMs.toDouble())
            putDouble("endMs", endMs.toDouble())
          })
        }
      }
      result.putArray("channels", channels)
      result.putArray("programs", programs)
      result.putString("status", "playing")
      promise.resolve(result)
    } catch (_: SecurityException) {
      result.putArray("channels", Arguments.createArray())
      result.putArray("programs", Arguments.createArray())
      result.putString("status", "permission")
      promise.resolve(result)
      emitStatus("permission")
    }
  }

  @ReactMethod
  fun setFrame(x: Int, y: Int, width: Int, height: Int) {
    onMainThread {
      val view = ensureView()
      val density = reactContext.resources.displayMetrics.density
      val pixelX = Math.round(x * density)
      val pixelY = Math.round(y * density)
      var pixelWidth = Math.round(width * density)
      var pixelHeight = Math.round(height * density)
      pixelWidth = pixelWidth - (pixelWidth % 2)
      pixelHeight = pixelHeight - (pixelHeight % 2)
      if (pixelWidth < 2 || pixelHeight < 2) {
        frameDipX = x
        frameDipY = y
        frameDipWidth = width
        frameDipHeight = height
        frameWidth = 0
        frameHeight = 0
        view.visibility = View.GONE
        return@onMainThread
      }
      frameDipX = x
      frameDipY = y
      frameDipWidth = width
      frameDipHeight = height
      frameX = pixelX
      frameY = pixelY
      frameWidth = pixelWidth
      frameHeight = pixelHeight
      if (playbackActive) {
        return@onMainThread
      }
      val params = FrameLayout.LayoutParams(pixelWidth, pixelHeight)
      params.leftMargin = pixelX
      params.topMargin = pixelY
      if (streamActive) {
        val streamView = ensureStreamView()
        streamView.layoutParams = params
        streamView.visibility = View.VISIBLE
        view.visibility = View.GONE
      } else {
        val streamView = ensureStreamView()
        streamView.visibility = View.GONE
        view.layoutParams = params
        view.visibility = View.VISIBLE
        view.post { dispatchPendingTune() }
      }
    }
  }

  @ReactMethod
  fun tune(inputId: String, channelId: String) {
    streamActive = false
    lastStreamUrl = null
    lastInputId = inputId
    lastChannelId = channelId
    tunePending = true
    emitStatus("tuning")
    onMainThread {
      exoPlayer?.pause()
      playerView?.visibility = View.GONE
      ensureView()
      if (!playbackActive) {
        val view = tvView
        view?.layoutParams = FrameLayout.LayoutParams(frameWidth, frameHeight).apply {
          leftMargin = frameX
          topMargin = frameY
        }
        view?.visibility = if (frameWidth >= 2 && frameHeight >= 2) View.VISIBLE else View.GONE
      }
      dispatchPendingTune()
    }
  }

  @ReactMethod
  fun playStream(url: String) {
    if (!url.startsWith("http://", ignoreCase = true) &&
      !url.startsWith("https://", ignoreCase = true)
    ) {
      emitStatus("unavailable")
      return
    }
    streamActive = true
    lastStreamUrl = url
    lastInputId = null
    lastChannelId = null
    tunePending = false
    playbackActive = false
    onMainThread {
      tvView?.reset()
      tvView?.visibility = View.GONE
      val view = ensureStreamView()
      if (frameWidth >= 2 && frameHeight >= 2) {
        val params = FrameLayout.LayoutParams(frameWidth, frameHeight)
        params.leftMargin = frameX
        params.topMargin = frameY
        view.layoutParams = params
        view.visibility = View.VISIBLE
        view.bringToFront()
      }
      prepareStream(url)
    }
  }

  @ReactMethod
  fun enterPlayback(inputId: String, channelId: String) {
    streamActive = false
    lastStreamUrl = null
    lastInputId = inputId
    lastChannelId = channelId
    tunePending = true
    playbackActive = true
    emitStatus("tuning")
    onMainThread {
      exoPlayer?.pause()
      playerView?.visibility = View.GONE
      val view = ensureView()
      val root = getActivity()?.findViewById<ViewGroup>(android.R.id.content)
      val rootWidth = root?.width ?: 0
      val rootHeight = root?.height ?: 0
      var width = rootWidth - (rootWidth % 2)
      var height = rootHeight - (rootHeight % 2)
      if (width < 2) width = 2
      if (height < 2) height = 2
      val params = FrameLayout.LayoutParams(width, height)
      params.leftMargin = 0
      params.topMargin = 0
      view.layoutParams = params
      view.visibility = View.VISIBLE
      view.bringToFront()
      view.post { dispatchPendingTune() }
    }
  }

  @ReactMethod
  fun enterStreamPlayback(url: String) {
    if (!url.startsWith("http://", ignoreCase = true) &&
      !url.startsWith("https://", ignoreCase = true)
    ) {
      emitStatus("unavailable")
      return
    }
    streamActive = true
    lastStreamUrl = url
    playbackActive = true
    onMainThread {
      tvView?.reset()
      tvView?.visibility = View.GONE
      val view = ensureStreamView()
      val root = getActivity()?.findViewById<ViewGroup>(android.R.id.content)
      val rootWidth = root?.width ?: 0
      val rootHeight = root?.height ?: 0
      var width = rootWidth - (rootWidth % 2)
      var height = rootHeight - (rootHeight % 2)
      if (width < 2) width = 2
      if (height < 2) height = 2
      val params = FrameLayout.LayoutParams(width, height)
      params.leftMargin = 0
      params.topMargin = 0
      view.layoutParams = params
      view.visibility = View.VISIBLE
      view.bringToFront()
      prepareStream(url)
    }
  }

  @ReactMethod
  fun exitPlayback() {
    playbackActive = false
    onMainThread {
      if (streamActive) {
        val view = playerView ?: return@onMainThread
        if (frameWidth >= 2 && frameHeight >= 2) {
          val params = FrameLayout.LayoutParams(frameWidth, frameHeight)
          params.leftMargin = frameX
          params.topMargin = frameY
          view.layoutParams = params
          view.visibility = View.VISIBLE
          exoPlayer?.play()
        } else {
          view.visibility = View.GONE
        }
        return@onMainThread
      }
      val view = tvView ?: return@onMainThread
      if (frameWidth >= 2 && frameHeight >= 2) {
        val params = FrameLayout.LayoutParams(frameWidth, frameHeight)
        params.leftMargin = frameX
        params.topMargin = frameY
        view.layoutParams = params
        view.visibility = View.VISIBLE
        tunePending = lastInputId != null && lastChannelId != null
        view.post { dispatchPendingTune() }
      } else {
        view.reset()
        view.visibility = View.GONE
        view.layoutParams = FrameLayout.LayoutParams(0, 0)
        tunePending = false
      }
    }
  }

  @ReactMethod
  fun stop() {
    playbackActive = false
    streamActive = false
    lastStreamUrl = null
    lastInputId = null
    lastChannelId = null
    tunePending = false
    onMainThread {
      exoPlayer?.release()
      exoPlayer = null
      playerView?.player = null
      playerView?.visibility = View.GONE
      tvView?.reset()
      tvView?.visibility = View.GONE
    }
  }

  override fun onHostPause() {
    paused = true
    onMainThread {
      exoPlayer?.pause()
      playerView?.visibility = View.GONE
      tvView?.reset()
      tvView?.visibility = View.GONE
    }
  }

  override fun onHostResume() {
    paused = false
    val streamUrl = lastStreamUrl
    if (streamActive && streamUrl != null) {
      onMainThread {
        val view = ensureStreamView()
        if (playbackActive) {
          val root = getActivity()?.findViewById<ViewGroup>(android.R.id.content)
          var width = (root?.width ?: 0) - ((root?.width ?: 0) % 2)
          var height = (root?.height ?: 0) - ((root?.height ?: 0) % 2)
          if (width < 2) width = 2
          if (height < 2) height = 2
          val params = FrameLayout.LayoutParams(width, height)
          params.leftMargin = 0
          params.topMargin = 0
          view.layoutParams = params
        } else if (frameWidth >= 2 && frameHeight >= 2) {
          val params = FrameLayout.LayoutParams(frameWidth, frameHeight)
          params.leftMargin = frameX
          params.topMargin = frameY
          view.layoutParams = params
        }
        view.visibility = View.VISIBLE
        exoPlayer?.play()
      }
      return
    }
    val inputId = lastInputId
    val channelId = lastChannelId
    if (inputId != null && channelId != null) {
      tunePending = true
      if (playbackActive) {
        onMainThread {
          val view = ensureView()
          val root = getActivity()?.findViewById<ViewGroup>(android.R.id.content)
          var width = (root?.width ?: 0) - ((root?.width ?: 0) % 2)
          var height = (root?.height ?: 0) - ((root?.height ?: 0) % 2)
          if (width < 2) width = 2
          if (height < 2) height = 2
          val params = FrameLayout.LayoutParams(width, height)
          params.leftMargin = 0
          params.topMargin = 0
          view.layoutParams = params
          view.visibility = View.VISIBLE
          view.bringToFront()
          view.post { dispatchPendingTune() }
        }
      } else {
        setFrame(frameDipX, frameDipY, frameDipWidth, frameDipHeight)
      }
    }
  }

  override fun onHostDestroy() {
    onMainThread {
      exoPlayer?.release()
      exoPlayer = null
      playerView?.player = null
      tvView?.reset()
    }
  }
}
