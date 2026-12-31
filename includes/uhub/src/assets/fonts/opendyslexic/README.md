# OpenDyslexic (chat "Easy font", README 22.084 / 32.14)

- Font: OpenDyslexic by Abbie Gonzalez, licensed under the SIL Open Font License 1.1 (the full licence is `OFL.txt` here).
- Files: the Latin set, regular (400) and bold (700), as published in the `@fontsource/opendyslexic` 6.0.1 package (copied, not installed).
- Used only by `src/features/uminion/open-dyslexic.ts`, which the chat window loads the first time a member turns Easy font on, so nobody
  else downloads it. The font files ride inside that one small script chunk (`?inline`), so no server or Apache change was needed.
- Letters outside the Latin set (Greek, Cyrillic, Polish ł, …) fall back to Verdana/Tahoma.
- The licence allows bundling it with the site; the name "OpenDyslexic" is a reserved font name, so a changed copy must be renamed.
