package expo.modules.listen

import android.net.Uri
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.atomic.AtomicBoolean

class ListenModule : Module() {
  private val stopped = AtomicBoolean(false)
  private val player = Player { sendEvent("onEnd") }
  private val recorder = Recorder { sendEvent("onFull") }

  private val context
    get() = appContext.reactContext ?: throw CodedException("The app is closing.")

  private fun asset(name: String) = context.assets.open("listen/$name").use { it.readBytes() }

  override fun definition() = ModuleDefinition {
    Name("Listen")

    Events("onProgress", "onEnd", "onFull")

    /** Hears a recording. `words` is the place of the word model, and `letters` are the numbers of its letters. */
    AsyncFunction("hear") { sound: String, words: String?, letters: List<Int> ->
      stopped.set(false)
      val models = Listener.Models()
      models.plan = asset("cqt-plan.bin")
      models.chords = Engine.Opener { Engine(asset("chordnet.onnx")) }
      if (words != null) {
        models.voice = Engine.Opener { Engine(asset("voice.onnx")) }
        models.rest = Engine.Opener { Engine(asset("rest.onnx")) }
        models.words = Engine.Opener { Engine(Uri.parse(words).path ?: words) }
        models.letters = letters.toIntArray()
      }
      var told = -1
      val heard = FileSound(context, Uri.parse(sound)).use { file ->
        Listener.listen(file, models) { share ->
          if (stopped.get()) throw Watcher.Stopped()
          val percent = (share * 100).toInt()
          if (percent != told) {
            told = percent
            sendEvent("onProgress", mapOf("share" to share))
          }
        }
      }
      mapOf(
        "seconds" to heard.seconds,
        "cents" to heard.cents,
        "chordFrame" to heard.chordFrame,
        "chords" to bytes(heard.chords),
        "letterFrame" to heard.letterFrame,
        "letters" to heard.letters?.let(::bytes),
      )
    }

    Function("stop") { stopped.set(true) }

    /** Opens a recording for playing, and gives its length in seconds. */
    AsyncFunction("open") { sound: String -> player.open(context, Uri.parse(sound)) }

    Function("play") { player.play() }

    Function("pause") { player.pause() }

    Function("seek") { seconds: Double -> player.seek(seconds) }

    Function("setSpeed") { speed: Double -> player.setSpeed(speed) }

    Function("position") { player.position() }

    Function("close") { player.close() }

    /** Records into this file until `stopRecording`, at most so many seconds. */
    AsyncFunction("record") { file: String, mostSeconds: Int -> recorder.start(context, Uri.parse(file).path ?: file, mostSeconds) }

    Function("level") { recorder.level() }

    AsyncFunction("stopRecording") Coroutine { -> recorder.stop() }

    OnDestroy {
      stopped.set(true)
      player.close()
      recorder.cancel()
    }
  }

  private fun bytes(numbers: FloatArray): ByteArray {
    val buffer = ByteBuffer.allocate(numbers.size * 4).order(ByteOrder.LITTLE_ENDIAN)
    buffer.asFloatBuffer().put(numbers)
    return buffer.array()
  }
}
