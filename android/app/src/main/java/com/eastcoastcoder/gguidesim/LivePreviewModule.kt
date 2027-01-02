package com.eastcoastcoder.gguidesim

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Typeface
import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.content.pm.PackageManager
import android.media.tv.TvContract
import android.media.tv.TvView
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.HttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.net.HttpURLConnection
import java.net.URL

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
  private var fullScreenStack: FrameLayout? = null
  private var playbackBanner: FrameLayout? = null
  private var airingInfo: FrameLayout? = null
  private var streamNotice: TextView? = null
  private var streamNoticeText: String? = null
  private val mainHandler = Handler(Looper.getMainLooper())
  private var playbackBannerTimer: Runnable? = null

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

  private fun contentRoot(): ViewGroup? =
    getActivity()?.findViewById(android.R.id.content)

  private fun placeInContent(view: View, params: FrameLayout.LayoutParams): Boolean {
    val root = contentRoot() ?: return false
    val reattached = view.parent != root
    if (reattached) {
      (view.parent as? ViewGroup)?.removeView(view)
      root.addView(view, params)
    } else {
      view.layoutParams = params
    }
    view.bringToFront()
    return reattached
  }

  private fun rebindStreamPlayer(view: PlayerView) {
    val player = exoPlayer
    view.player = null
    view.player = player
    player?.play()
  }

  private fun ensureView(): TvView {
    tvView?.let { view ->
      if (view.parent == null) {
        contentRoot()?.addView(view)
      }
      return view
    }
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
    playerView?.let { view ->
      if (view.parent == null) {
        contentRoot()?.addView(view)
      }
      return view
    }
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
          streamNoticeText = null
          hideStreamNoticeNow()
          emitStatus("playing")
        }
      }

      override fun onPlayerError(error: PlaybackException) {
        val httpStatus = httpStatusOf(error)
        val errorCode = PlaybackException.getErrorCodeName(error.errorCode)
        val detail = listOfNotNull(httpStatus?.let { "HTTP $it" }, errorCode)
          .joinToString(" · ")
        mainHandler.post {
          emitStatus("unavailable", httpStatus, errorCode)
          if (detail.isNotEmpty()) {
            showStreamNoticeNow(detail)
          }
        }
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

  private fun httpStatusOf(error: Throwable): Int? {
    var current: Throwable? = error
    while (current != null) {
      if (current is HttpDataSource.InvalidResponseCodeException) {
        return current.responseCode
      }
      current = current.cause
    }
    return null
  }

  private fun emitStatus(
    status: String,
    httpStatus: Int? = null,
    errorCode: String? = null,
  ) {
    reactContext
      .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
      .emit("LivePreviewStatus", Arguments.createMap().apply {
        putString("status", status)
        if (httpStatus != null) {
          putInt("httpStatus", httpStatus)
        }
        if (errorCode != null) {
          putString("errorCode", errorCode)
        }
      })
  }

  private fun safeNotice(message: String): String =
    message.replace(Regex("https?://\\S+"), "").trim().take(400)

  private fun ensureStreamNotice(): TextView {
    streamNotice?.let { return it }
    val notice = TextView(reactContext).apply {
      setTextColor(Color.WHITE)
      setBackgroundColor(Color.argb(230, 40, 0, 0))
      setPadding(dp(12), dp(8), dp(12), dp(8))
      gravity = Gravity.CENTER
      maxLines = 6
      ellipsize = TextUtils.TruncateAt.END
      val typeface = bannerTypeface()
      if (typeface != null) {
        setTypeface(typeface)
      }
    }
    streamNotice = notice
    return notice
  }

  private fun hideStreamNoticeNow() {
    streamNotice?.visibility = View.GONE
  }

  private fun showStreamNoticeNow(message: String) {
    val text = safeNotice(message)
    streamNoticeText = text
    if (text.isEmpty()) {
      hideStreamNoticeNow()
      return
    }
    val player = playerView ?: return
    val notice = ensureStreamNotice()
    if (notice.parent != player) {
      (notice.parent as? ViewGroup)?.removeView(notice)
      player.addView(notice, FrameLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT,
      ).apply {
        gravity = Gravity.CENTER
      })
    }
    notice.text = text
    notice.textSize = if (playbackActive) 22f else 13f
    notice.visibility = View.VISIBLE
    notice.bringToFront()
  }

  @ReactMethod
  fun showStreamNotice(message: String) {
    onMainThread { showStreamNoticeNow(message) }
  }

  @ReactMethod
  fun hideStreamNotice() {
    onMainThread {
      streamNoticeText = null
      hideStreamNoticeNow()
    }
  }

  private fun dp(value: Int): Int =
    Math.round(value * reactContext.resources.displayMetrics.density)

  private fun bannerTypeface(): Typeface? =
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        Typeface.Builder(reactContext.assets, "fonts/MS-Gothic.ttc")
          .setTtcIndex(0)
          .build()
      } else {
        Typeface.createFromAsset(reactContext.assets, "fonts/MS-Gothic.ttc")
      }
    } catch (_: Throwable) {
      null
    }

  private fun ensureFullScreenStack(videoView: View): FrameLayout {
    val root = getActivity()?.findViewById<ViewGroup>(android.R.id.content)
      ?: throw IllegalStateException("No activity")
    val stack = fullScreenStack ?: FrameLayout(reactContext).also {
      fullScreenStack = it
      root.addView(it, FrameLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.MATCH_PARENT,
      ))
    }
    if (stack.parent != root) {
      (stack.parent as? ViewGroup)?.removeView(stack)
      root.addView(stack, FrameLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.MATCH_PARENT,
      ))
    }
    (videoView.parent as? ViewGroup)?.removeView(videoView)
    stack.addView(videoView, FrameLayout.LayoutParams(
      ViewGroup.LayoutParams.MATCH_PARENT,
      ViewGroup.LayoutParams.MATCH_PARENT,
    ))
    val banner = playbackBanner ?: FrameLayout(reactContext).also {
      playbackBanner = it
      it.visibility = View.GONE
      it.isClickable = false
      it.isFocusable = false
    }
    (banner.parent as? ViewGroup)?.removeView(banner)
    stack.addView(banner, FrameLayout.LayoutParams(
      ViewGroup.LayoutParams.MATCH_PARENT,
      ViewGroup.LayoutParams.MATCH_PARENT,
    ))
    stack.bringToFront()
    tvView?.setZOrderMediaOverlay(false)
    tvView?.setZOrderOnTop(false)
    return stack
  }

  private fun removeFullScreenStack() {
    playbackBannerTimer?.let(mainHandler::removeCallbacks)
    playbackBannerTimer = null
    playbackBanner?.visibility = View.GONE
    hideAiringInfoNow()
    val stack = fullScreenStack ?: return
    (stack.parent as? ViewGroup)?.removeView(stack)
    fullScreenStack = null
  }

  private fun hidePlaybackBannerNow() {
    playbackBannerTimer?.let(mainHandler::removeCallbacks)
    playbackBannerTimer = null
    playbackBanner?.visibility = View.GONE
  }

  private fun textView(
    text: String,
    sizeDp: Float,
    color: Int,
    typeface: Typeface?,
  ): TextView = TextView(reactContext).apply {
    setText(text)
    textSize = sizeDp
    setTextColor(color)
    if (typeface != null) setTypeface(typeface)
  }

  private fun loadBannerLogo(
    container: FrameLayout,
    image: ImageView,
    monogram: TextView,
    logoUrl: String?,
  ) {
    monogram.visibility = View.VISIBLE
    image.visibility = View.GONE
    if (logoUrl.isNullOrBlank()) return
    Thread {
      var bitmap: Bitmap? = null
      try {
        val connection = (URL(logoUrl).openConnection() as HttpURLConnection).apply {
          connectTimeout = 3000
          readTimeout = 3000
          inputStream
        }
        connection.inputStream.use { bitmap = BitmapFactory.decodeStream(it) }
        connection.disconnect()
      } catch (_: Throwable) {
        bitmap = null
      }
      mainHandler.post {
        if (container.parent == null) return@post
        if (bitmap != null) {
          image.setImageBitmap(bitmap)
          image.visibility = View.VISIBLE
          monogram.visibility = View.GONE
        } else {
          image.visibility = View.GONE
          monogram.visibility = View.VISIBLE
        }
      }
    }.start()
  }

  @ReactMethod
  fun showPlaybackBanner(payload: ReadableMap) {
    onMainThread {
      val banner = playbackBanner ?: return@onMainThread
      banner.removeAllViews()
      val typeface = bannerTypeface()
      val white = Color.WHITE
      val blue = Color.argb(191, 26, 63, 143)
      val green = Color.parseColor("#3DDC6A")
      val remoteBlue = Color.parseColor("#2F6BFF")

      val bar = LinearLayout(reactContext).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        setBackgroundColor(blue)
        setPadding(dp(12), dp(6), dp(12), dp(6))
        layoutParams = FrameLayout.LayoutParams(
          FrameLayout.LayoutParams.WRAP_CONTENT,
          dp(64),
        )
      }

      val times = LinearLayout(reactContext).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER_VERTICAL
        layoutParams = LinearLayout.LayoutParams(dp(64), dp(52))
      }
      times.addView(textView(payload.getString("elapsed") ?: "", 18f, white, typeface).apply {
        gravity = Gravity.CENTER
        layoutParams = LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          dp(26),
        )
      })
      times.addView(textView(payload.getString("remaining") ?: "", 18f, white, typeface).apply {
        gravity = Gravity.CENTER
        layoutParams = LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          dp(26),
        )
      })
      bar.addView(times)

      val titles = LinearLayout(reactContext).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER_VERTICAL
        layoutParams = LinearLayout.LayoutParams(dp(450), dp(52))
      }
      for (titleText in listOf(
        payload.getString("title") ?: "",
        payload.getString("nextTitle") ?: "",
      )) {
        titles.addView(textView(titleText, 18f, white, typeface).apply {
          maxLines = 1
          ellipsize = TextUtils.TruncateAt.END
          gravity = Gravity.CENTER_VERTICAL
          layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(26),
          )
        })
      }
      bar.addView(titles)

      val service = LinearLayout(reactContext).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER_VERTICAL
        layoutParams = LinearLayout.LayoutParams(dp(108), dp(52))
      }
      val identifiers = LinearLayout(reactContext).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        layoutParams = LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          dp(26),
        )
      }
      identifiers.addView(textView(
        payload.getString("serviceLabel") ?: "",
        17f,
        green,
        typeface,
      ).apply {
        gravity = Gravity.CENTER
        layoutParams = LinearLayout.LayoutParams(0, dp(26), 1f)
      })
      identifiers.addView(textView(
        payload.getString("serviceNumber") ?: "",
        22f,
        white,
        typeface,
      ).apply {
        gravity = Gravity.CENTER
        layoutParams = LinearLayout.LayoutParams(dp(44), dp(26))
      })
      service.addView(identifiers)
      if (payload.getBoolean("showRemote")) {
        service.addView(textView(
          payload.getString("remoteNumber") ?: "",
          14f,
          white,
          typeface,
        ).apply {
          gravity = Gravity.CENTER
          setBackgroundColor(remoteBlue)
          layoutParams = LinearLayout.LayoutParams(dp(64), dp(22))
        })
      }
      bar.addView(service)

      val logoContainer = FrameLayout(reactContext).apply {
        layoutParams = FrameLayout.LayoutParams(
          FrameLayout.LayoutParams.MATCH_PARENT,
          dp(32),
        )
      }
      val logoImage = ImageView(reactContext).apply {
        scaleType = ImageView.ScaleType.FIT_CENTER
        layoutParams = FrameLayout.LayoutParams(
          FrameLayout.LayoutParams.MATCH_PARENT,
          FrameLayout.LayoutParams.MATCH_PARENT,
        )
      }
      val monogramColor = try {
        Color.parseColor(payload.getString("monogramColor") ?: "#546e7a")
      } catch (_: Throwable) {
        Color.parseColor("#546e7a")
      }
      val monogram = textView(payload.getString("monogram") ?: "", 22f, white, typeface).apply {
        gravity = Gravity.CENTER
        setBackgroundColor(monogramColor)
        layoutParams = FrameLayout.LayoutParams(
          FrameLayout.LayoutParams.MATCH_PARENT,
          FrameLayout.LayoutParams.MATCH_PARENT,
        )
      }
      logoContainer.addView(logoImage)
      logoContainer.addView(monogram)
      loadBannerLogo(
        logoContainer,
        logoImage,
        monogram,
        payload.getString("logoUrl"),
      )

      val brand = LinearLayout(reactContext).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER
        layoutParams = LinearLayout.LayoutParams(dp(72), dp(52)).apply {
          marginStart = dp(8)
        }
      }
      brand.addView(logoContainer)
      brand.addView(textView(payload.getString("clock") ?: "", 14f, white, typeface).apply {
        gravity = Gravity.CENTER
        layoutParams = LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          dp(20),
        )
      })
      bar.addView(brand)

      banner.addView(bar, FrameLayout.LayoutParams(
        FrameLayout.LayoutParams.WRAP_CONTENT,
        dp(64),
      ).apply {
        gravity = Gravity.TOP or Gravity.END
      })

      val lower = LinearLayout(reactContext).apply {
        orientation = LinearLayout.VERTICAL
        setBackgroundColor(blue)
        setPadding(dp(14), dp(8), dp(14), dp(8))
        layoutParams = FrameLayout.LayoutParams(dp(300), FrameLayout.LayoutParams.WRAP_CONTENT).apply {
          gravity = Gravity.BOTTOM or Gravity.END
        }
      }
      for (row in listOf(
        Pair(payload.getString("pictureLabel") ?: "", payload.getString("pictureValue") ?: ""),
        Pair(payload.getString("audioLabel") ?: "", payload.getString("audioValue") ?: ""),
      )) {
        val rowView = LinearLayout(reactContext).apply {
          orientation = LinearLayout.HORIZONTAL
          layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(28),
          )
        }
        rowView.addView(textView(row.first, 17f, white, typeface).apply {
          layoutParams = LinearLayout.LayoutParams(0, dp(28), 1f)
          gravity = Gravity.CENTER_VERTICAL
        })
        rowView.addView(textView(row.second, 17f, white, typeface).apply {
          layoutParams = LinearLayout.LayoutParams(dp(130), dp(28))
          gravity = Gravity.CENTER_VERTICAL or Gravity.END
        })
        lower.addView(rowView)
      }
      banner.addView(lower)

      banner.visibility = View.VISIBLE
      banner.bringToFront()
      playbackBannerTimer?.let(mainHandler::removeCallbacks)
      val timer = Runnable { hidePlaybackBannerNow() }
      playbackBannerTimer = timer
      mainHandler.postDelayed(timer, 5_000)
    }
  }

  @ReactMethod
  fun hidePlaybackBanner() {
    onMainThread { hidePlaybackBannerNow() }
  }

  private fun hideAiringInfoNow() {
    airingInfo?.visibility = View.GONE
  }

  @ReactMethod
  fun showAiringInfo(payload: ReadableMap) {
    onMainThread {
      val stack = fullScreenStack ?: return@onMainThread
      val typeface = bannerTypeface()
      val panel = airingInfo ?: FrameLayout(reactContext).also {
        airingInfo = it
        it.isClickable = false
        it.isFocusable = false
      }
      panel.removeAllViews()
      panel.addView(View(reactContext).apply {
        setBackgroundColor(Color.argb(184, 0, 0, 0))
      }, FrameLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.MATCH_PARENT,
      ))
      val card = LinearLayout(reactContext).apply {
        orientation = LinearLayout.VERTICAL
        setBackgroundColor(Color.parseColor("#222222"))
        setPadding(dp(24), dp(24), dp(24), dp(24))
      }
      card.addView(textView(
        payload.getString("channelName") ?: "",
        16f,
        Color.parseColor("#aaaaaa"),
        typeface,
      ))
      card.addView(textView(
        payload.getString("title") ?: "",
        28f,
        Color.WHITE,
        typeface,
      ).apply {
        setPadding(0, dp(8), 0, 0)
      })
      card.addView(textView(
        payload.getString("time") ?: "",
        18f,
        Color.parseColor("#d0d0d0"),
        typeface,
      ).apply {
        setPadding(0, dp(10), 0, dp(16))
      })
      card.addView(textView(
        payload.getString("description") ?: "",
        18f,
        Color.WHITE,
        typeface,
      ).apply {
        maxLines = 8
        ellipsize = TextUtils.TruncateAt.END
      })
      card.addView(textView(
        payload.getString("dismissLabel") ?: "",
        16f,
        Color.WHITE,
        typeface,
      ).apply {
        setPadding(0, dp(20), 0, 0)
        gravity = Gravity.END
      })
      panel.addView(card, FrameLayout.LayoutParams(
        dp(720),
        FrameLayout.LayoutParams.WRAP_CONTENT,
      ).apply {
        gravity = Gravity.CENTER
      })
      if (panel.parent != stack) {
        (panel.parent as? ViewGroup)?.removeView(panel)
        stack.addView(panel, FrameLayout.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          ViewGroup.LayoutParams.MATCH_PARENT,
        ))
      }
      panel.visibility = View.VISIBLE
      panel.bringToFront()
    }
  }

  @ReactMethod
  fun hideAiringInfo() {
    onMainThread { hideAiringInfoNow() }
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
        placeInContent(streamView, params)
        streamView.visibility = View.VISIBLE
        view.visibility = View.GONE
        streamNoticeText?.let { showStreamNoticeNow(it) }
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
        placeInContent(view, params)
        view.visibility = View.VISIBLE
      }
      prepareStream(url)
      streamNoticeText?.let { showStreamNoticeNow(it) }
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
      ensureFullScreenStack(view)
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
      ensureFullScreenStack(view)
      view.useController = false
      view.visibility = View.VISIBLE
      view.bringToFront()
      prepareStream(url)
      streamNoticeText?.let { showStreamNoticeNow(it) }
    }
  }

  @ReactMethod
  fun exitPlayback() {
    playbackActive = false
    onMainThread {
      hidePlaybackBannerNow()
      removeFullScreenStack()
      tvView?.setZOrderMediaOverlay(true)
      if (streamActive) {
        val view = playerView ?: return@onMainThread
        if (frameWidth >= 2 && frameHeight >= 2) {
          val params = FrameLayout.LayoutParams(frameWidth, frameHeight)
          params.leftMargin = frameX
          params.topMargin = frameY
          val reattached = placeInContent(view, params)
          view.useController = false
          view.visibility = View.VISIBLE
          if (reattached) {
            rebindStreamPlayer(view)
          } else {
            exoPlayer?.play()
          }
          streamNoticeText?.let { showStreamNoticeNow(it) }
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
        placeInContent(view, params)
        view.setZOrderMediaOverlay(true)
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
    streamNoticeText = null
    lastStreamUrl = null
    lastInputId = null
    lastChannelId = null
    tunePending = false
    onMainThread {
      hideStreamNoticeNow()
      hidePlaybackBannerNow()
      removeFullScreenStack()
      tvView?.setZOrderMediaOverlay(true)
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
