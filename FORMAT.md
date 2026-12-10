# Werd export format (version 1)

Settings → Export data produces one JSON file. A future native app can import it directly.
API keys are never included.

```
{
  "format": "werd-export",          // always this string
  "version": 1,
  "exportedAt": "2026-12-09T20:15:00.000Z",
  "app": { "name": "Werd", "version": "1.0.0" },
  "settings": { "darkMode": true | false | null },   // null = follow the phone

  "collections": [                  // in display order
    {
      "id": "favorites",
      "name": "Favorites",
      "kind": "favorites" | "history" | "custom",
      "position": 0,
      "words": [ { "word": "lexicon", "addedAt": "ISO date" } ]   // "word" is the lowercase key
    }
  ],

  "entries": {                      // one per saved word, keyed by lowercase word
    "lexicon": {
      "word": "lexicon",            // display spelling
      "fetchedAt": 1765300000000,   // ms since 1970
      "pos": [ { "pos": "noun", "defs": [ { "text": "…", "src": "mw" | "free" } ] } ],
      "examples": [ "…" ],
      "syns": [ "…" ], "ants": [ "…" ],
      "etym": [ { "text": "…", "src": "mw" | "free" } ],
      "ipa": [ "/ˈlɛksɪkɒn/" ],     // IPA from the Free Dictionary
      "mw": [ "ˈlek-sə-ˌkän" ],     // Merriam-Webster respelling
      "audio": [ { "url": "https://…mp3", "label": "US", "src": "mw" | "free" } ],
      "sources": [ "Merriam-Webster Collegiate Dictionary", "…" ]
    }
  },

  "progress": [                     // one per flashcard (word × back type × direction)
    {
      "word": "lexicon",
      "back": "definition" | "synonym" | "etymology",
      "direction": "front-to-back" | "back-to-front",
      "ease": 2.5,                  // SM-2 ease factor (min 1.3)
      "repetitions": 2,
      "intervalDays": 6,
      "lapses": 0,
      "due": "ISO date",
      "lastReviewed": "ISO date" | null
    }
  ],

  "reviewDays": [ "2026-12-09" ]    // local dates with at least one review (for the streak)
}
```

Audio files are not exported; they are re-downloaded from their URLs when needed.
