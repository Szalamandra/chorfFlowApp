package expo.modules.listen

import android.content.Context
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.ByteOrder

/** A sound file, opened with Android's own decoders. */
internal class FileSound(context: Context, address: Uri) : Listener.Sound, AutoCloseable {
  private val extractor = MediaExtractor()
  private val codec: MediaCodec
  private val length: Long
  private var format: MediaFormat
  private var place = 0L
  private var allRead = false
  private var ended = false
  private val info = MediaCodec.BufferInfo()
  private var waiting: Array<FloatArray>? = null

  /** In seconds, or 0 when the file doesn't tell it. */
  val seconds: Double get() = length / 1e6

  init {
    var opened: MediaCodec? = null
    try {
      extractor.setDataSource(context, address, null)
      val track = (0 until extractor.trackCount).firstOrNull { extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true }
        ?: throw IOException("There is no sound in this file.")
      extractor.selectTrack(track)
      format = extractor.getTrackFormat(track)
      length = if (format.containsKey(MediaFormat.KEY_DURATION)) format.getLong(MediaFormat.KEY_DURATION) else 0
      opened = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME) ?: "")
      opened.configure(format, null, null, 0)
      opened.start()
      codec = opened
      // The decoder knows the real speed only after the first part.
      waiting = decode()
    } catch (error: Exception) {
      opened?.release()
      extractor.release()
      throw error as? IOException ?: IOException("This file can't be played.", error)
    }
  }

  override fun rate() = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)

  override fun reached() = if (length > 0) (place.toDouble() / length).coerceIn(0.0, 1.0) else 0.0

  override fun next(): Array<FloatArray>? = (waiting ?: decode()).also { waiting = null }

  private fun decode(): Array<FloatArray>? {
    while (!ended) {
      if (!allRead) {
        val slot = codec.dequeueInputBuffer(WAIT)
        if (slot >= 0) {
          val size = extractor.readSampleData(codec.getInputBuffer(slot) ?: throw IOException("This file can't be played."), 0)
          if (size < 0) {
            codec.queueInputBuffer(slot, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
            allRead = true
          } else {
            codec.queueInputBuffer(slot, 0, size, extractor.sampleTime, 0)
            extractor.advance()
          }
        }
      }
      val slot = codec.dequeueOutputBuffer(info, WAIT)
      if (slot == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) format = codec.outputFormat
      if (slot < 0) continue
      if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) ended = true
      val part = if (info.size > 0) codec.getOutputBuffer(slot)?.let(::read) else null
      if (info.size > 0) place = info.presentationTimeUs
      codec.releaseOutputBuffer(slot, false)
      if (part != null) return part
    }
    return null
  }

  private fun read(buffer: ByteBuffer): Array<FloatArray> {
    buffer.position(info.offset)
    buffer.limit(info.offset + info.size)
    val data = buffer.order(ByteOrder.nativeOrder())
    val channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
    val encoding = if (format.containsKey(MediaFormat.KEY_PCM_ENCODING)) format.getInteger(MediaFormat.KEY_PCM_ENCODING) else AudioFormat.ENCODING_PCM_16BIT
    val right = if (channels > 1) 1 else 0
    return when (encoding) {
      AudioFormat.ENCODING_PCM_FLOAT -> {
        val numbers = data.asFloatBuffer()
        val count = numbers.remaining() / channels
        arrayOf(FloatArray(count) { numbers.get(it * channels) }, FloatArray(count) { numbers.get(it * channels + right) })
      }
      AudioFormat.ENCODING_PCM_16BIT -> {
        val numbers = data.asShortBuffer()
        val count = numbers.remaining() / channels
        arrayOf(FloatArray(count) { numbers.get(it * channels) / 32768f }, FloatArray(count) { numbers.get(it * channels + right) / 32768f })
      }
      else -> throw IOException("This kind of sound can't be read.")
    }
  }

  override fun close() {
    runCatching { codec.stop() }
    codec.release()
    extractor.release()
  }

  private companion object {
    /** In millionths of a second. */
    const val WAIT = 10_000L
  }
}
