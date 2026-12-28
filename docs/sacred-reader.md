# Sacred reader chapter index

The reader includes the chapter paths for Shruti’s nine supported Viśvarūpa collections. The snapshot uses the provider’s published [API index](https://visvarupa.pages.dev/data/api-index.json) and the `books.json` shard at each pack’s slug and hash. The chapter metadata is attributed to [Viśvarūpa](https://github.com/HimanshuMohanty-Git24/visvarupa), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Shruti keeps its editorial chapter titles where they match a provider locus.

The index contains chapter names, division names, paths, and verse counts. Verse text still loads live. The Rāmāyaṇa index uses the original `vr:` edition, and the Vedic index includes the provider’s `rv:`, `av:`, and `yv:` corpora.

To refresh the snapshot, read the latest `packs` from the API index and fetch `/data/<slug>/<hash>/books.json` for each. In `sacredCanonIndex.ts`, keep each supported corpus prefix, division name, and the shard’s `units` tuples of chapter path, verse count, and chapter title. Update the coverage expectations in `sacredSyllabus.test.ts` when an upstream pack changes.

A chapter request with a failed verse lookup returns an unavailable page. The reader can retry the same page without advancing past a missing verse.
