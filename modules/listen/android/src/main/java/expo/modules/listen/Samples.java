package expo.modules.listen;

import java.util.ArrayList;
import java.util.List;

/**
 * The samples of a recording. Android gives an app little memory for these, so each takes two bytes, and they are kept
 * in blocks that never have to be copied when more are added.
 */
final class Samples {
  private static final int BLOCK = 1 << 18;
  /** Leaves room for samples that are twice as loud as a file can hold, which happens when its speed is changed. */
  private static final float SCALE = 16000;

  private final List<short[]> blocks = new ArrayList<>();
  private int length;

  void add(float[] more) {
    for (float sample : more) {
      if (length % BLOCK == 0) blocks.add(new short[BLOCK]);
      blocks.get(length / BLOCK)[length % BLOCK] = (short) Math.max(-32767, Math.min(32767, Math.round(sample * SCALE)));
      length++;
    }
  }

  int length() {
    return length;
  }

  /** The samples from `from` up to `to`. */
  float[] part(int from, int to) {
    float[] out = new float[to - from];
    for (int i = 0; i < out.length; i++) out[i] = blocks.get((from + i) / BLOCK)[(from + i) % BLOCK] / SCALE;
    return out;
  }
}
