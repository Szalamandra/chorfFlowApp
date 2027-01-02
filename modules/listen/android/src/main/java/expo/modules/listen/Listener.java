package expo.modules.listen;

import ai.onnxruntime.OrtException;
import java.io.IOException;

/**
 * Hears the chords and the letters of a recording. This is the same on the phone and in the helper program for the
 * browser preview. What the results mean is decided in src/listen.
 */
final class Listener {
  /** A recording, read from its start to its end. */
  interface Sound {
    int rate();

    /** The next samples of both channels, or null at the end. A sound with one channel gives it twice. */
    float[][] next() throws IOException;

    /** How much has been read, from 0 to 1. */
    double reached();
  }

  static final class Models {
    Engine.Opener chords;
    byte[] plan;
    /** Without these three, only the chords are heard. */
    Engine.Opener voice;
    Engine.Opener rest;
    Engine.Opener words;
    /** The numbers of the letters in the word model. */
    int[] letters;
  }

  static final class Heard {
    double seconds;
    /** 170 scores for each frame. */
    float[] chords;
    double chordFrame;
    int cents;
    /** The logarithm of the likelihood of each letter for each frame, or null. */
    float[] letters;
    double letterFrame = 0.02;
  }

  private static final int PIECE = 1 << 16;

  private Listener() {}

  static Heard listen(Sound sound, Models models, Watcher watcher) throws IOException, OrtException {
    boolean words = models.words != null;
    Heard heard = new Heard();
    Samples mono = new Samples();
    Samples voice = new Samples();
    // The shares of the time that each part of the work takes, roughly.
    double read = words ? 0.15 : 0.6;
    try (Engine v = words ? models.voice.open() : null; Engine r = words ? models.rest.open() : null) {
      Voice lifter = words ? new Voice(v, r) : null;
      Resampler left = sound.rate() == Voice.RATE ? null : new Resampler(sound.rate(), Voice.RATE);
      Resampler right = left == null ? null : new Resampler(sound.rate(), Voice.RATE);
      Resampler half = new Resampler(Voice.RATE, Chords.RATE);
      Resampler slow = new Resampler(Voice.RATE, Letters.RATE);
      long samples = 0;
      boolean ended = false;
      while (!ended) {
        watcher.reached(read * sound.reached());
        float[][] both = sound.next();
        ended = both == null;
        float[] l = ended ? new float[0] : both[0];
        float[] rr = ended ? l : both[1];
        if (left != null) {
          l = ended ? left.finish() : left.feed(l, l.length);
          rr = ended ? right.finish() : right.feed(rr, rr.length);
        }
        samples += l.length;
        float[] middle = new float[l.length];
        for (int i = 0; i < l.length; i++) middle[i] = (l[i] + rr[i]) / 2;
        mono.add(half.feed(middle, middle.length));
        if (lifter == null) continue;
        for (int at = 0; at < l.length; ) {
          int count = Math.min(lifter.room(), l.length - at);
          float[] part = lifter.feed(l, rr, at, count);
          at += count;
          if (part == null) continue;
          voice.add(slow.feed(part, part.length));
          watcher.reached(read * sound.reached());
        }
      }
      mono.add(half.finish());
      heard.seconds = (double) samples / Voice.RATE;
      if (lifter != null) {
        for (float[] part = lifter.finish(); part != null; part = lifter.finish()) voice.add(slow.feed(part, part.length));
        voice.add(slow.finish());
      }
    }
    if (mono.length() < Chords.HOP) throw new IOException("The recording is empty.");

    double chordsEnd = words ? 0.25 : 1;
    heard.cents = Tuning.cents(mono, Chords.RATE);
    // A recording that is tuned low is played a little faster, as if from a record, until it fits.
    int slower = (int) Math.round(Chords.RATE * Math.pow(2, heard.cents / 1200.0) / 10) * 10;
    if (slower != Chords.RATE) {
      Resampler fit = new Resampler(Chords.RATE, slower);
      Samples fitted = new Samples();
      for (int at = 0; at < mono.length(); at += PIECE) {
        float[] part = mono.part(at, Math.min(mono.length(), at + PIECE));
        fitted.add(fit.feed(part, part.length));
      }
      fitted.add(fit.finish());
      mono = fitted;
    }
    heard.chordFrame = (double) Chords.HOP / slower;
    try (Engine model = models.chords.open()) {
      double from = read;
      heard.chords = Chords.hear(model, new Chords(models.plan).spectrum(mono), (share) -> watcher.reached(from + (chordsEnd - from) * share));
    }
    mono = null;
    if (words) {
      try (Engine model = models.words.open()) {
        heard.letters = Letters.hear(model, voice, models.letters, (share) -> watcher.reached(chordsEnd + (1 - chordsEnd) * share));
      }
    }
    watcher.reached(1);
    return heard;
  }
}
