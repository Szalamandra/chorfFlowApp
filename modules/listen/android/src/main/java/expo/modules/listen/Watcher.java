package expo.modules.listen;

/** Hears how far the work is, from 0 to 1. It throws {@link Stopped} when nobody waits for the result any more. */
interface Watcher {
  void reached(double share);

  final class Stopped extends RuntimeException {
    private static final long serialVersionUID = 1;

    Stopped() {
      super("Stopped");
    }
  }
}
