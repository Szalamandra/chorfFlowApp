// Runs in the page for the step "font:" of preview.mjs. The browser version of React Native has no font size
// setting, so this imitates Android's: it tells the app the scale, and enlarges every text as far as the app allows.
/* global SCALE */
(() => {
  const FONT = ['fontSize', 'lineHeight'];
  /** How far this element may grow. The app's own text component knows it. */
  const scaleOf = (element) => {
    const name = Object.keys(element).find((key) => key.startsWith('__reactFiber$'));
    for (let fiber = element[name], i = 0; fiber && i < 6; fiber = fiber.return, i++) {
      const { allowFontScaling, maxFontSizeMultiplier } = fiber.memoizedProps ?? {};
      if (allowFontScaling === false) return 1;
      if (maxFontSizeMultiplier) return Math.min(SCALE, maxFontSizeMultiplier);
      if (i > 0 && typeof fiber.type === 'string') break;
    }
    return SCALE;
  };
  const enlarge = (element) => {
    const isText = element.matches('input, textarea') || [...element.childNodes].some((node) => node.nodeType === 3 && node.data.trim());
    if (!isText || element.closest('svg, script, style') || element.dataset.scaled) return;
    element.dataset.scaled = 'yes';
    const scale = scaleOf(element);
    if (scale === 1) return;
    const now = getComputedStyle(element);
    const sizes = FONT.map((field) => parseFloat(now[field]));
    FONT.forEach((field, i) => sizes[i] && (element.style[field] = `${sizes[i] * scale}px`));
  };
  const all = () => document.body?.querySelectorAll('*').forEach(enlarge);
  let dimensions;
  setInterval(() => {
    dimensions ??= [...(window.__r?.getModules?.().values() ?? [])].find(({ verboseName }) => /react-native-web.dist.exports.Dimensions.index/.test(verboseName ?? ''));
    const window_ = dimensions?.isInitialized && (dimensions.publicModule.exports.default ?? dimensions.publicModule.exports).get('window');
    if (window_) window_.fontScale = SCALE;
  }, 5);
  document.addEventListener('DOMContentLoaded', () => {
    new MutationObserver(all).observe(document.body, { childList: true, subtree: true, characterData: true });
    all();
  });
})();
