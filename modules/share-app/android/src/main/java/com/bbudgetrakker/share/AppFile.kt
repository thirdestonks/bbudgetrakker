package com.bbudgetrakker.share

import android.content.ContentProvider
import android.content.ContentValues
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import java.io.File

const val APK = "application/vnd.android.package-archive"

/**
 * Lets the app that is picked in the share menu read this app's own installation file, and nothing else:
 * whatever address is asked for, the answer is that one file.
 * On the phone every app's file is called base.apk. Here it goes by the name at the end of the address.
 */
class AppFile : ContentProvider() {
  private val file get() = File(context!!.applicationInfo.sourceDir)

  override fun onCreate() = true
  override fun getType(uri: Uri) = APK

  override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor =
    ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)

  override fun query(uri: Uri, projection: Array<String>?, selection: String?, selectionArgs: Array<String>?, sortOrder: String?): MatrixCursor {
    val known = mapOf(OpenableColumns.DISPLAY_NAME to uri.lastPathSegment, OpenableColumns.SIZE to file.length())
    val asked = (projection?.toList() ?: known.keys.toList()).filter { it in known }
    return MatrixCursor(asked.toTypedArray(), 1).apply { addRow(asked.map { known[it] }) }
  }

  override fun insert(uri: Uri, values: ContentValues?) = null
  override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<String>?) = 0
  override fun delete(uri: Uri, selection: String?, selectionArgs: Array<String>?) = 0
}
