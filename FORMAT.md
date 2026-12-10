# Werd file formats

API keys are never included in any Werd file.

## Full export (Settings → Export all data), version 2

```
{
  "format": "werd-export",
  "version": 2,
  "exportedAt": "ISO date",
  "app": { "name": "Werd", "version": "2.0.0" },
  "settings": {
    "darkMode": true | false | null,                  // null = follow the phone
    "defaultBack": "definition" | "synonym" | "etymology",
    "defaultDirection": "front-to-back" | "back-to-front",
    "targetRetention": 0.9
  },

  "words": [ { "word": "lexicon", "addedAt": "ISO date" } ],   // everything in "All" (lowercase keys)

  "collections": [                                  // in display order
    {
      "id": "favorites",
      "name": "Favorites",
      "kind": "favorites" | "tricky" | "custom",
      "position": 0,
      "words": [ { "word": "lexicon", "addedAt": "ISO date" } ]   // always empty for "tricky" (it is computed)
    }
  ],

  "entries": {                                      // one per word in "All", keyed by lowercase word
    "lexicon": {
      "word": "lexicon",                            // display spelling
      "addedAt": 1765300000000, "fetchedAt": 1765300000000,       // ms since 1970
      "pos": [ { "pos": "noun", "defs": [ { "text": "…", "src": "mw" | "free" } ] } ],
      "examples": [ "…" ],
      "syns": [ "…" ], "ants": [ "…" ],
      "etym": [ { "text": "…", "src": "mw" | "free" } ],
      "ipa": [ "/ˈlɛksɪkɒn/" ],                     // IPA (Free Dictionary)
      "mw": [ "ˈlek-sə-ˌkän" ],                     // Merriam-Webster respelling
      "audio": [ { "url": "https://…mp3", "label": "US", "src": "mw" | "free" } ],
      "sources": [ "Merriam-Webster Collegiate Dictionary", "…" ]
    }
  },

  "progress": [                                     // one FSRS card per word × back × direction
    {
      "word": "lexicon",
      "back": "definition" | "synonym" | "etymology",
      "direction": "front-to-back" | "back-to-front",
      "stability": 12.4,                            // FSRS memory stability, in days
      "difficulty": 5.1,                            // FSRS difficulty, 1–10
      "reps": 4, "lapses": 0,
      "due": "ISO date",
      "lastReviewed": "ISO date" | null
    }
  ],

  "ratings": [                                      // every Test rating (drives Tricky Words; Study mode records none)
    { "word": "lexicon", "back": "definition", "direction": "front-to-back",
      "rating": 1 | 2 | 3 | 4,                      // Again, Hard, Good, Easy
      "at": "ISO date" }
  ],

  "reviewDays": [ "2026-12-09" ]                    // local dates with any study (for the streak)
}
```

Scheduling uses FSRS-5 with its default parameters. Tricky Words = words with a rating of 1 or 2 in the last 30 days.

Werd 2 also imports version 1 exports (Werd 1.x): the History collection is dropped (its words join "All") and SM-2 progress is converted to FSRS.

## Collection file (Share / Export a collection), `*.werd.json`

```
{
  "format": "werd-collection",
  "version": 1,
  "exportedAt": "ISO date",
  "name": "Favorites",
  "words": [ { "word": "lexicon", "entry": { …same shape as an entry above… } } ]
}
```

No flashcard progress is included. Importing creates the collection (or merges into one with the same name) and adds its words to "All."

## CSV word list

One word or phrase per row, in the first column. A header row such as `word` is skipped. On import, Werd looks up each word that isn't already in "All."
