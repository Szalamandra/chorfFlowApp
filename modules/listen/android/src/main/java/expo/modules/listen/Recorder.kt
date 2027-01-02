package expo.modules.listen

import android.content.Context
import android.media.AudioManager
import android.media.MediaRecorder
import android.os.Build
import android.os.SystemClock

/** Records from the microphone into an M4A file. */
internal class Recorder(private val onFull: () -> Unit) {
  private var recorder: MediaRecorder? = null
  private var since = 0L
  private var isFull = false

  fun start(context: Context, path: String, mostSeconds: Int) {
    cancel()
    @Suppress("DEPRECATION")
    val next = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) MediaRecorder(context) else MediaRecorder()
    try {
      // Phones improve speech in ways that spoil music, so the sound is taken as it is where that is possible.
      val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
      val plain = audio.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED) == "true"
      next.setAudioSource(if (plain) MediaRecorder.AudioSource.UNPROCESSED else MediaRecorder.AudioSource.VOICE_RECOGNITION)
      next.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
      next.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
      next.setAudioSamplingRate(44100)
      next.setAudioChannels(1)
      next.setAudioEncodingBitRate(128_000)
      next.setMaxDuration(mostSeconds * 1000)
      next.setOnInfoListener { _, what, _ ->
        if (what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED) {
          isFull = true
          onFull()
        }
      }
      next.setOutputFile(path)
      next.prepare()
      next.start()
    } catch (e: Exception) {
      next.release()
      throw e
    }
    since = SystemClock.elapsedRealtime()
    isFull = false
    recorder = next
  }

  /** The loudest moment since the last question, from 0 to 1. */
  fun level(): Double = (recorder?.maxAmplitude ?: 0) / 32767.0

  /** Ends the recording and gives its length in seconds, or 0 when nothing was recorded. */
  fun stop(): Double {
    val current = recorder ?: return 0.0
    recorder = null
    val seconds = (SystemClock.elapsedRealtime() - since) / 1000.0
    return try {
      current.stop()
      seconds
    } catch (e: RuntimeException) {
      // Android throws this when it was stopped before any sound came, and some phones also when it had ended by itself.
      if (isFull) seconds else 0.0
    } finally {
      current.release()
    }
  }

  fun cancel() {
    stop()
  }
}
