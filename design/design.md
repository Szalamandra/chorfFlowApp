Reference images are in /design: logo1.jpg (the logo and app icon) and the two mockup boards (dark and cream). Read them before building any UI.

Use the mockups ONLY as style references. Their text is garbled placeholder text, so ignore it. Use real labels and real music data.

BRAND
- The logo is a gold "C" that combines a guitar and piano keys on a dark rounded-square tile. Use it for the app icon, splash screen, library header and PDF export header. Create an adaptive Android icon and a monochrome variant.
- Style name: "Stage Light". Matte near-black surfaces, ivory text, warm gold-orange accent, soft amber glow only on active elements.

COLOR TOKENS (put these in one theme file; never hardcode colors in components)
Dark (default):
  background #111110, surface #1C1B18, surfaceRaised #26241F, border #3A372F,
  text #F2EBDD, textSecondary #A8A294,
  accent #E9A93A, accentPressed #C98A1F, brandGold #DEB167, onAccent #111110,
  fretboard #3B2A1E, success #7FB069, error #D9644A
Light:
  background #F6F1E7, surface #EFE8DA, border #D9D0BE,
  text #1B1A17, textSecondary #6B655A,
  accent #E9A93A, accentText #8F5E12, onAccent #111110
Support system, light and dark theme choices in Settings. Meet WCAG AA contrast. Never use bright gold for small text on the light theme; use accentText.

TYPOGRAPHY
- Clean sans-serif for UI. Large, bold lyrics for practice mode. Monospace for guitar tabs.
- Chord symbols are gold (accent), set directly above the lyric word, in semi-bold.

COMPONENTS AND LAYOUT
- Rounded cards with thin subtle borders. Minimum touch target 48 px.
- Segmented controls for views; bottom sheets for chord diagrams and display filters.
- Guitar diagram: dark wood fretboard (#3B2A1E), ivory string lines, gold finger dots, clear X and O markers.
- Piano diagram: ivory and black keys with gold highlighted notes.
- Practice mode: the current line is large and bright, other lines are dimmed, and the active line has a soft gold glow.
- Active states use gold. Do not add a second accent color.
- No neon, no purple-blue gradients, no clutter. Glow is allowed only on the active practice line, the primary button and the logo.

SCREENS TO STYLE
Welcome (Continue without account / Sign in / Create account), Library, Create Song (With lyrics / Instrumental), Song Viewer, Display filter sheet, Editor, Guitar tab, Piano view, Chord sheets, Practice, PDF Export, Backup & Restore, Settings, empty/loading/error states.

PDF EXPORT
Use a print-friendly version: white or cream paper, near-black text, chords in deep amber (#8F5E12), and the logo in the header. Do not print dark backgrounds.

PROCESS
Build the theme tokens and shared components first. Then build each screen and compare it with the references. Where the references and these rules disagree, follow these rules.