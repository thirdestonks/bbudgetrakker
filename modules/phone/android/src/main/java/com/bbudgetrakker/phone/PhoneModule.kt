package com.bbudgetrakker.phone

import android.app.Activity
import android.content.ClipData
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.view.WindowManager.LayoutParams
import androidx.core.net.toFile
import androidx.core.view.WindowCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val PICK = 4711

/** What the app needs from Android itself: the share menu, the backup folder, the gallery and the brightness of the screen. */
class PhoneModule : Module() {
  private val context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()
  private var picking: Promise? = null

  private fun send(file: Uri, type: String) {
    val send = Intent(Intent.ACTION_SEND)
      .setType(type)
      .putExtra(Intent.EXTRA_STREAM, file)
      .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    send.clipData = ClipData.newRawUri(null, file) // lets the share menu show what it is
    appContext.throwingActivity.startActivity(Intent.createChooser(send, null))
  }

  override fun definition() = ModuleDefinition {
    Name("Phone")

    Constant("folder") { backupFolder(context) }

    /**
     * The app itself. What is sent is the same file that was installed, signature included, so it can be updated
     * later like any other copy. What was typed into the app is stored somewhere else and is not in this file.
     */
    AsyncFunction("sendApp") {
      val label = context.applicationInfo.loadLabel(context.packageManager).toString()
      val version = context.packageManager.getPackageInfo(context.packageName, 0).versionName
      send(Uri.Builder().scheme("content").authority("${context.packageName}.share").appendPath("$label-$version.apk").build(), APK)
    }
    AsyncFunction("send") { file: Uri, type: String -> send(file, type) }

    AsyncFunction("backup") { name: String, text: String, keep: Int -> writeBackup(context, name, text, keep) }
    AsyncFunction("backups") { savedBackups(context).map { mapOf("uri" to it.uri.toString(), "name" to it.name, "seconds" to it.seconds.toDouble()) } }

    /** The phone's own gallery. It only hands over the picture that is picked, so the app needs no permission for photos. */
    AsyncFunction("pickPicture") { promise: Promise ->
      val newest = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
      val pick = Intent(if (newest) MediaStore.ACTION_PICK_IMAGES else Intent.ACTION_GET_CONTENT).setType("image/*")
      picking?.resolve(null)
      picking = promise
      try {
        appContext.throwingActivity.startActivityForResult(pick, PICK)
      } catch (e: Exception) {
        picking = null
        throw e
      }
    }
    OnActivityResult { _, (request, result, data) ->
      if (request == PICK) {
        picking?.resolve(if (result == Activity.RESULT_OK) data?.data?.toString() else null)
        picking = null
      }
    }

    AsyncFunction("cutQr") { picture: Uri, folder: Uri, id: String -> cutQr(context, picture, folder.toFile(), id) }

    /** For showing a QR to a scanner: the screen at its brightest, staying on, with dark icons on the white page. */
    AsyncFunction("bright") { on: Boolean ->
      val window = appContext.throwingActivity.window
      window.attributes = window.attributes.apply {
        screenBrightness = if (on) LayoutParams.BRIGHTNESS_OVERRIDE_FULL else LayoutParams.BRIGHTNESS_OVERRIDE_NONE
      }
      if (on) window.addFlags(LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(LayoutParams.FLAG_KEEP_SCREEN_ON)
      WindowCompat.getInsetsController(window, window.decorView).apply {
        isAppearanceLightStatusBars = on
        isAppearanceLightNavigationBars = on
      }
    }.runOnQueue(Queues.MAIN)
  }
}
