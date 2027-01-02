package com.eastcoastcoder.gguidesim

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.common.assets.ReactFontManager
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import android.graphics.Typeface
import android.os.Build

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          // Packages that cannot be autolinked yet can be added manually here, for example:
          // add(MyReactNativePackage())
          add(LivePreviewPackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    try {
      val typeface =
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Typeface.Builder(assets, "fonts/dotgothic16.ttf")
                .build()
          } else {
            Typeface.createFromAsset(assets, "fonts/dotgothic16.ttf")
          }
      ReactFontManager.getInstance().addCustomFont("DotGothic16", typeface)
    } catch (_: Throwable) {
      // Keep the system font fallback if the licensed asset is unavailable.
    }
    loadReactNative(this)
  }
}
