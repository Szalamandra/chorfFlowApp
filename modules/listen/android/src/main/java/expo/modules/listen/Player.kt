package expo.modules.listen

import android.content.Context
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.PlaybackParams
import android.net.Uri

/** Plays a recording with Android's own player. At another speed, the pitch stays the same. */
internal class Player(private val onEnd: () -> Unit) {
  private var player: MediaPlayer? = null
  private var speed = 1f

  /** Opens a recording and gives its length in seconds. */
  fun open(context: Context, sound: Uri): Double {
    close()
    val next = MediaPlayer()
    try {
      next.setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
      next.setDataSource(context, sound)
      next.prepare()
    } catch (e: Exception) {
      next.release()
      throw e
    }
    next.setOnCompletionListener { onEnd() }
    player = next
    speed = 1f
    return next.duration / 1000.0
  }

  // Setting the speed of a paused player would start it, so it waits until the start.
  fun play() {
    val current = player ?: return
    current.playbackParams = PlaybackParams().setSpeed(speed).setPitch(1f)
    current.start()
  }

  fun pause() {
    player?.takeIf { it.isPlaying }?.pause()
  }

  fun seek(seconds: Double) {
    player?.seekTo((seconds * 1000).toLong(), MediaPlayer.SEEK_CLOSEST)
  }

  fun setSpeed(value: Double) {
    speed = value.toFloat()
    player?.takeIf { it.isPlaying }?.let { it.playbackParams = PlaybackParams().setSpeed(speed).setPitch(1f) }
  }

  /** Where it is, in seconds. */
  fun position(): Double = (player?.currentPosition ?: 0) / 1000.0

  fun close() {
    player?.release()
    player = null
  }
}
