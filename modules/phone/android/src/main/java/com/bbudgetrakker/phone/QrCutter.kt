package com.bbudgetrakker.phone

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Rect
import android.net.Uri
import android.os.Build
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.common.BitMatrix
import com.google.zxing.common.GlobalHistogramBinarizer
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.decoder.Decoder
import com.google.zxing.qrcode.detector.Detector
import java.io.File
import java.io.IOException
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.hypot
import kotlin.math.sqrt

/** A picture with more dots than this is read smaller: a QR stays readable, and it fits in the memory of a small phone. */
private const val MOST = 6_000_000
/** The white edge around the QR, in squares of the QR. Scanners need it. */
private const val EDGE = 3
private val HARDER = mapOf(DecodeHintType.TRY_HARDER to true)

/** `corners` are the middles of the big squares at the bottom left, top left and top right. `squares` is the QR itself. */
private class Qr(val corners: FloatArray, val squares: BitMatrix, val text: String) {
  val across get() = squares.width
}

/**
 * Saves only the QR of a picture, upright and with a white edge, as `id`.png in `folder`. Without a QR it saves the whole
 * picture as `id`.jpg. What is saved is read again first, and only used if it says exactly the same. Gives back the name of the file.
 */
fun cutQr(context: Context, from: Uri, folder: File, id: String): String {
  val picture = read(context, from)
  val qr = find(picture)?.let { found ->
    val made = if (straight(found)) listOf(::cut, ::draw) else listOf(::draw, ::cut)
    made.firstNotNullOfOrNull { way -> way(picture, found).takeIf { find(it)?.text == found.text } } // it has to say the same as in the picture
  }
  val name = if (qr != null) "$id.png" else "$id.jpg"
  folder.mkdirs()
  File(folder, name).outputStream().use {
    if (qr != null) qr.compress(Bitmap.CompressFormat.PNG, 100, it)
    else smaller(picture, 1600f / maxOf(picture.width, picture.height)).compress(Bitmap.CompressFormat.JPEG, 92, it)
  }
  return name
}

private fun read(context: Context, from: Uri): Bitmap {
  fun step(w: Int, h: Int) = ceil(sqrt(w.toDouble() * h / MOST)).toInt().coerceAtLeast(1)
  if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P)
    return ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, from)) { decoder, info, _ ->
      decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
      decoder.setTargetSampleSize(step(info.size.width, info.size.height))
    }
  fun decode(options: BitmapFactory.Options) = context.contentResolver.openInputStream(from).use { BitmapFactory.decodeStream(it, null, options) }
  val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
  decode(size)
  return decode(BitmapFactory.Options().apply { inSampleSize = step(size.outWidth, size.outHeight) }) ?: throw IOException("This picture can't be opened")
}

private fun smaller(b: Bitmap, by: Float) =
  if (by >= 1) b else Bitmap.createScaledBitmap(b, (b.width * by).toInt().coerceAtLeast(1), (b.height * by).toInt().coerceAtLeast(1), true)

private fun find(picture: Bitmap): Qr? {
  // A QR that can't be found in a big picture often can in a smaller copy of it, where its noise is gone.
  for (by in floatArrayOf(1f, 0.5f, 0.25f)) {
    val b = smaller(picture, by)
    val dots = IntArray(b.width * b.height)
    b.getPixels(dots, 0, b.width, 0, 0, b.width, b.height)
    val light = RGBLuminanceSource(b.width, b.height, dots)
    for (way in listOf(HybridBinarizer(light), GlobalHistogramBinarizer(light)))
      try {
        val found = Detector(BinaryBitmap(way).blackMatrix).detect(HARDER)
        val corners = found.points.take(3).flatMap { listOf(it.x / by, it.y / by) }.toFloatArray()
        val squares = found.bits.clone() // decoding changes the other one
        return Qr(corners, squares, Decoder().decode(found.bits, HARDER).text)
      } catch (_: Exception) {} // no QR this way
  }
  return null
}

/** In a screenshot a QR is perfectly straight. In a photo it never quite is. */
private fun straight(qr: Qr): Boolean {
  val c = qr.corners
  val off = maxOf(abs(c[5] - c[3]), abs(c[0] - c[2]), abs((c[4] - c[2]) - (c[1] - c[3])))
  return off < (c[4] - c[2]) * 0.015f
}

/** From a photo: the same squares in clean black and white, without its shadows and its tilt. */
@Suppress("UNUSED_PARAMETER")
private fun draw(picture: Bitmap, qr: Qr): Bitmap {
  val dots = 12
  val size = (qr.across + 2 * EDGE) * dots
  val black = Paint().apply { color = Color.BLACK }
  return Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888).also {
    Canvas(it).apply {
      drawColor(Color.WHITE)
      for (y in 0 until qr.across) for (x in 0 until qr.across)
        if (qr.squares[x, y]) drawRect(Rect((x + EDGE) * dots, (y + EDGE) * dots, (x + EDGE + 1) * dots, (y + EDGE + 1) * dots), black)
    }
  }
}

/** From a screenshot: that part of it exactly as it is, with a logo in the middle if it has one. */
private fun cut(picture: Bitmap, qr: Qr): Bitmap {
  val (left, top, right) = listOf(EDGE + 3.5f, EDGE + 3.5f, EDGE + qr.across - 3.5f)
  val c = qr.corners
  // As many dots per square as it has now, so it stays as sharp as it is.
  val dots = (hypot(c[4] - c[2], c[5] - c[3]) / (qr.across - 7)).coerceIn(8f, 24f)
  val size = ((qr.across + 2 * EDGE) * dots).toInt()
  val turn = Matrix().apply { setPolyToPoly(c, 0, floatArrayOf(left, right, left, top, right, top).map { it * dots }.toFloatArray(), 0, 3) }
  return Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888).also {
    Canvas(it).apply {
      drawColor(Color.WHITE)
      clipRect((EDGE - 0.5f) * dots, (EDGE - 0.5f) * dots, (EDGE + qr.across + 0.5f) * dots, (EDGE + qr.across + 0.5f) * dots)
      drawBitmap(picture, turn, Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG))
    }
  }
}
