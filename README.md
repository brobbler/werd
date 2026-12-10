# Werd

A personal dictionary for iPhone. Look up words, organize them into collections, and learn them with spaced-repetition flashcards.

Werd 2.0 uses a soft pastel color scheme with full light and dark themes. Werd is a web app. Added to your Home Screen from Safari, it opens full-screen with its own icon and works like a regular app, including offline for the words you've saved.

## Features

- **Lookup:** Type a word or phrase and see suggestions as you type. If a word isn't found, Werd offers "did you mean" alternatives.
- **Combined definitions:** Results from the Free Dictionary and Merriam-Webster are merged into one entry, grouped by part of speech, with near-duplicate definitions removed.
- **Five result tabs**, colored to match the flashcard rating buttons:
  - **D** Definitions (blue)
  - **S** Example sentences (sage)
  - **T** Thesaurus: synonyms and antonyms (gold)
  - **E** Etymology (lilac)
  - **Pronunciation:** IPA, Merriam-Webster respelling, and audio (red)
- **All:** Every word you look up is kept in "All," whether or not it's in a collection.
- **Collections:**
  - **Favorites**, plus any collections you create. A word can be in as many as you like.
  - **Tricky Words** fills itself with every word you've rated Again or Hard in the last 30 days.
- **Browse:**
  - See all your words or filter by collection, with a heat-map mastery dot beside each word: New (gray outline), Learning (red), Familiar (yellow), Mastered (blue).
  - Search across words, synonyms, and etymologies.
  - Swipe right to add a word to collections. Swipe left to remove it from a collection, or, in "All," to delete it from the phone.
  - Rename, reorder, delete, and share collections.
- **Learn:**
  - Choose "All" or any collections.
  - Use your **Default** settings, or pick **Options**: Definition, Synonym, or Etymology on the back, front to back or back to front.
  - Pick a mode: **Study** (no ratings), **Study & Test**, or **Test**.
  - Scheduling uses **FSRS** with an adjustable target retention.
  - Stats for cards due today, words mastered, and your daily streak.
  - Reset progress for "All" or for any collection.
- **Settings:**
  - Dark Mode and Merriam-Webster API keys.
  - Learn defaults.
  - Export, share, and import collections, including building a collection from a CSV word list.
  - Export and import all data, and delete all data.

## Installing on iPhone

1. Open `https://<your-github-username>.github.io/werd` in **Safari**.
2. Tap **Share**, then **Add to Home Screen**.
3. Open Werd from your Home Screen.

## Merriam-Webster keys (optional but recommended)

Werd works with the Free Dictionary alone. Merriam-Webster adds fuller definitions, example sentences, etymologies, and a thesaurus.

1. Register for free keys at [dictionaryapi.com](https://dictionaryapi.com). Request both the **Collegiate Dictionary** and **Collegiate Thesaurus** keys.
2. In Werd, go to **Settings**, paste each key into its field, and tap **Test**.

The keys are stored only on your phone. They are never written into the app's code and never included in exports.

## Your data

- Everything (words, collections, flashcard progress and ratings, and settings) is stored on your phone in the browser's local database. Nothing is sent anywhere except dictionary lookups.
- A word is deleted only when you delete it from "All." That permanently removes its saved entry, audio, flashcard progress, and ratings.
- **Export all data** (Settings) saves everything as a single JSON file. It's useful as a backup and for moving to a future native iPhone app.
- **Upgrading from Werd 1** happens automatically on first launch: History's words move into "All," flashcard progress converts to FSRS, and your collections, settings, and API keys are kept.
- **Import all data** loads an export file, from Werd 1 or 2, and either merges it with your current data or replaces it.
- **Sharing a collection** sends a Werd collection file (its words and definitions, but not your progress) through the iPhone share sheet. The recipient imports it in their own copy of Werd under Settings → Import a collection.
- See [`FORMAT.md`](FORMAT.md) for the layout of every file type.

Because the data lives on the phone, deleting the Home Screen app or clearing Safari's website data erases it. Export now and then as a backup.

## Data sources

- [Free Dictionary API](https://dictionaryapi.dev): definitions, examples, synonyms, IPA, and audio
- [Merriam-Webster Collegiate Dictionary and Thesaurus APIs](https://dictionaryapi.com): definitions, examples, etymology, pronunciation, synonyms, and antonyms
- [Datamuse](https://www.datamuse.com/api/): spelling suggestions as you type

## Files

| File | Purpose |
|---|---|
| `index.html` | Page structure and styles |
| `app.js` | All app logic |
| `sw.js` | Service worker that keeps the app available offline |
| `manifest.webmanifest` | App name, icons, and display settings |
| `apple-touch-icon.png`, `icons/` | App icons (the 𝒘 icon) |
| `splash/` | Launch screens for iPhone sizes |
| `FORMAT.md` | Export, collection, and CSV file formats |

## Hosting and updates

Werd is hosted on GitHub Pages from the `main` branch, root folder. To update it, upload the changed files to this repository. GitHub republishes within a minute or two, and the app picks up the new version the next time it's opened with an internet connection. If an update doesn't appear, close Werd completely and reopen it.

When `app.js` changes, also bump the version in `sw.js` (`const CACHE = 'werd-v…'`) so phones replace their cached copy.
