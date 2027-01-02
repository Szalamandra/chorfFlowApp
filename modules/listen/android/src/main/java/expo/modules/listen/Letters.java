package expo.modules.listen;

import ai.onnxruntime.OrtException;
import java.nio.FloatBuffer;
import java.util.Arrays;

/** What the word model hears: how likely each letter is, fifty times a second. */
final class Letters {
  static final int RATE = 16000;
  private static final int HOP = 320;
  /** Heard in parts, with a little more at both ends, so that no word is cut. */
  static final int PART = 20 * RATE;
  private static final int EDGE = 2 * RATE;

  private Letters() {}

  /** The model gives this many frames. It follows from how it steps through the sound. */
  private static int framesOf(int samples) {
    return (samples - 400) / HOP + 1;
  }

  /** The logarithms of the likelihoods, for the letters with the numbers `columns`, frame after frame. */
  static float[] hear(Engine model, Samples voice, int[] columns, Watcher watcher) throws OrtException {
    int length = voice.length();
    int frames = length / HOP;
    float[] heard = new float[frames * columns.length];
    Arrays.fill(heard, -20);
    int letters = model.width();
    FloatBuffer scores = Engine.room(framesOf(PART + 2 * EDGE) * letters);
    for (int at = 0; at < length; at += PART) {
      watcher.reached((double) at / length);
      int from = Math.max(0, at - EDGE);
      int to = Math.min(length, at + PART + EDGE);
      if (to - from < RATE / 4) break;
      float[] part = voice.part(from, to);
      double mean = 0;
      for (float sample : part) mean += sample;
      mean /= part.length;
      double spread = 0;
      for (float sample : part) spread += (sample - mean) * (sample - mean);
      spread = Math.sqrt(spread / part.length + 1e-7);
      FloatBuffer sound = Engine.room(part.length);
      for (float sample : part) sound.put((float) ((sample - mean) / spread));
      int count = framesOf(part.length);
      model.run(sound, new long[] {1, part.length}, scores, new long[] {1, count, letters});
      for (int f = 0; f < count; f++) {
        int frame = from / HOP + f;
        if (frame < at / HOP || frame >= (at + PART) / HOP || frame >= frames) continue;
        float most = Float.NEGATIVE_INFINITY;
        for (int k = 0; k < letters; k++) most = Math.max(most, scores.get(f * letters + k));
        double all = 0;
        for (int k = 0; k < letters; k++) {
          float score = scores.get(f * letters + k) - most;
          if (score > -20) all += Math.exp(score);
        }
        double log = most + Math.log(all);
        for (int c = 0; c < columns.length; c++) heard[frame * columns.length + c] = (float) (scores.get(f * letters + columns[c]) - log);
      }
    }
    return heard;
  }
}
