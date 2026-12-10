# Werd

A personal dictionary for iPhone. Look up words, save them to collections, and learn them with spaced-repetition flashcards.

Werd is a web app. Added to your Home Screen from Safari, it opens full-screen with its own icon and works like a regular app, including offline for the words you've saved.

## Features

- **Lookup:** Type a word or phrase and see suggestions as you type. If a word isn't found, Werd offers "did you mean" alternatives.
- **Combined definitions:** Results from the Free Dictionary and Merriam-Webster are merged into one entry, grouped by part of speech, with near-duplicate definitions removed.
- **Five result tabs:**
  - **D** Definitions
  - **S** Example sentences
  - **T** Thesaurus (synonyms and antonyms)
  - **E** Etymology
  - **Pronunciation:** IPA, Merriam-Webster respelling, and audio
- **Collections:** Save a word to Favorites or to any collections you create, as many as you like. Every lookup is also kept in History.
- **Browse:** See every saved word in one alphabetical list, or filter by collection. Search across words, synonyms, and etymologies. Swipe left to remove a word. Rename, reorder, and delete collections.
- **Learn:**
  - Practice one or more collections.
  - Choose Definition, Synonym, or Etymology for the back of the card.
  - Study front to back or back to front.
  - Spaced repetition (SM-2 style) with Again / Hard / Good / Easy ratings.
  - Stats for cards due today, words learned, and your daily streak.
  - Reset progress by collection, by card type, or all at once.
- **Settings:** Dark Mode, Merriam-Webster API keys, export and import, clear history, and delete all data.

## Installing on iPhone

1. Open `https://brobbler.github.io/werd` in **Safari**.
2. Tap **Share**, then **Add to Home Screen**.
3. Open Werd from your Home Screen.

## Merriam-Webster keys (optional but recommended)

Werd works with the Free Dictionary alone. Merriam-Webster adds fuller definitions, example sentences, etymologies, and a thesaurus.

1. Register for free keys at [dictionaryapi.com](https://dictionaryapi.com). Request both the **Collegiate Dictionary** and **Collegiate Thesaurus** keys.
2. In Werd, go to **Settings**, paste each key into its field, and tap **Test**.

The keys are stored only on your phone. They are never written into the app's code and never included in exports.

## Your data

- Everything (collections, history, saved entries, flashcard progress, and settings) is stored on your phone in the browser's local database. Nothing is sent anywhere except dictionary lookups.
- When a word is no longer in any collection, including History, everything stored for it is permanently deleted: its saved entry, audio, and flashcard progress.
- **Export** (Settings) saves all your data as a single JSON file. It's useful as a backup and for moving to a future native iPhone app. See [`FORMAT.md`](FORMAT.md) for the file layout.
- **Import** loads an export file and either merges it with your current data or replaces it.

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
| `apple-touch-icon.png`, `icons/` | App icons |
| `splash/` | Launch screens for iPhone sizes |
| `FORMAT.md` | Export file format |

## Hosting and updates

Werd is hosted on GitHub Pages from the `main` branch, root folder. To update it, upload the changed files to this repository. GitHub republishes within a minute or two, and the app picks up the new version the next time it's opened with an internet connection. If an update doesn't appear, close Werd completely and reopen it.

When `app.js` changes, also bump the version in `sw.js` (`const CACHE = 'werd-v…'`) so phones replace their cached copy.
