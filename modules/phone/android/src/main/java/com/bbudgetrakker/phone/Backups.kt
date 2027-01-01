package com.bbudgetrakker.phone

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.MediaStore.MediaColumns
import androidx.core.net.toFile
import java.io.File
import java.io.IOException

private const val FOLDER = "BBudgeTrakker"
private val SHARED = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
private val files by lazy { MediaStore.Files.getContentUri("external_primary") } // every shared folder of the phone itself

/**
 * Where the backups are, as the phone's own Files app shows it. From Android 10 on that is the Documents folder, which
 * needs no permission and stays when the app is uninstalled. Older phones would need one, so there it is the app's own folder.
 */
fun backupFolder(context: Context) =
  "${if (SHARED) "" else "Android/data/${context.packageName}/files/"}${Environment.DIRECTORY_DOCUMENTS}/$FOLDER"

/** Saves a backup and keeps only the newest `keep` of them. One with the same name is replaced, but not before the new one is complete. */
fun writeBackup(context: Context, name: String, text: String, keep: Int) {
  if (SHARED) writeShared(context, name, text, keep) else writeOwn(context, name, text, keep)
}

class Saved(val uri: Uri, val name: String, val seconds: Long)

/** The backups this app saved itself, newest first. After it was installed again, Android no longer shows it the older ones. */
fun savedBackups(context: Context): List<Saved> {
  if (!SHARED) return ownFolder(context).listFiles { f -> f.name.endsWith(".json") }.orEmpty().sortedByDescending { it.lastModified() }.map { Saved(Uri.fromFile(it), it.name, it.lastModified() / 1000) }
  return context.contentResolver.query(
    files, arrayOf(MediaColumns._ID, MediaColumns.DISPLAY_NAME, MediaColumns.DATE_MODIFIED),
    "${MediaColumns.RELATIVE_PATH} = ?", arrayOf("${backupFolder(context)}/"), "${MediaColumns._ID} DESC",
  )?.use { found ->
    generateSequence { if (found.moveToNext()) Saved(Uri.withAppendedPath(files, found.getString(0)), found.getString(1), found.getLong(2)) else null }.toList()
  }.orEmpty()
}

private fun writeShared(context: Context, name: String, text: String, keep: Int) {
  val resolver = context.contentResolver
  val made = resolver.insert(files, ContentValues().apply {
    put(MediaColumns.DISPLAY_NAME, name)
    put(MediaColumns.MIME_TYPE, "application/json")
    put(MediaColumns.RELATIVE_PATH, "${backupFolder(context)}/")
    put(MediaColumns.IS_PENDING, 1) // not visible until it is complete
  }) ?: throw IOException("The backup folder can't be used")
  try {
    (resolver.openOutputStream(made) ?: throw IOException("The backup can't be written")).use { it.write(text.toByteArray()) }
    // Android adds (1) to a name that is taken, for example by a backup from before the app was installed again.
    val same = Regex("${Regex.escape(name.removeSuffix(".json"))}( \\(\\d+\\))?\\.json")
    savedBackups(context).filter { it.uri != made && same.matches(it.name) }.forEach { resolver.delete(it.uri, null, null) }
    resolver.update(made, ContentValues().apply { put(MediaColumns.IS_PENDING, 0) }, null, null)
  } catch (e: Exception) {
    resolver.delete(made, null, null)
    throw e
  }
  savedBackups(context).drop(keep).forEach { resolver.delete(it.uri, null, null) }
}

private fun ownFolder(context: Context) =
  File(context.getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS) ?: throw IOException("The backup folder can't be used"), FOLDER).apply { mkdirs() }

private fun writeOwn(context: Context, name: String, text: String, keep: Int) {
  val half = File(ownFolder(context), "$name.part")
  half.writeText(text)
  if (!half.renameTo(File(half.parentFile, name))) throw IOException("The backup can't be written")
  savedBackups(context).drop(keep).forEach { it.uri.toFile().delete() }
}
