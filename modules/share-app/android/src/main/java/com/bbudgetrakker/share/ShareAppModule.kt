package com.bbudgetrakker.share

import android.content.Intent
import android.net.Uri
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Opens Android's share menu with the app itself. What is sent is the same file that was installed, signature
 * included, so it can be updated later like any other copy. What was typed into the app is stored somewhere
 * else and is not in this file.
 */
class ShareAppModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ShareApp")

    AsyncFunction("share") {
      val activity = appContext.throwingActivity
      val label = activity.applicationInfo.loadLabel(activity.packageManager).toString()
      val version = activity.packageManager.getPackageInfo(activity.packageName, 0).versionName
      val file = Uri.Builder().scheme("content").authority("${activity.packageName}.share").appendPath("$label-$version.apk").build()
      val send = Intent(Intent.ACTION_SEND)
        .setType(APK)
        .putExtra(Intent.EXTRA_STREAM, file)
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      activity.startActivity(Intent.createChooser(send, null))
    }
  }
}
