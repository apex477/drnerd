# Private chapters and Apex evidence

## iPad workflow

1. Keep licensed material in a private Files or Drive folder outside Git. Use only documents you can process. Remove patient identifiers before import. Keep original PDFs, corrections and reviewed packages backed up.
2. For Markdown you already trust and may share, use **Reference notes → Import**. For a private chapter use **Reference notes → Private chapters → Choose File** and select the reviewed `.systole.zip` in Files. Processing below can be done by Codex from your iPad. The PWA itself does not extract PDFs or sign in to Drive.
3. Choose the chapter and search locally. Start with the medical term or acronym. Turn on **Include related concepts** to try broader matches. Inspect adjacent passages and the original page. Check exceptions, tables and captions before using a result.
4. Packages stay local. If your rights permit provider sharing, mark that in the reviewed metadata before export. To make an individual passage available to Apex, select only the figures you want and use **Copy reviewed passage to Apex references**. This creates an independent, ordinary reference. It may appear in exports, backups, searches, Open and Grounded prompts and future tool calls. The original package remains separate. Do not copy licensed bank questions or answers.
5. In Apex, turn on **Grounded**, review the existing sharing prompt, and ask a question. For a comparison, copy the relevant evidence from both sources first. Choose a teaching style in the shortcuts tray. For example, select Clinical Trial and ask which endpoints were prespecified. Use Viva with the existing missed-question and revision prompts. Style selection lasts for the page session. It cannot authorize extra evidence or alter FSRS.
6. Open **Sources supplied**. Match the bracketed ID beside a claim to the row and check the passage. **ID matched** checks the reference label only. A claim can still be wrong. Unrecognized IDs need review. If the original has changed, consult the earlier package. A clipped passage may omit a qualification.
7. To update a chapter, rescan the same input path, review the revision and import the new package. Confirm replacement. To remove it, use **Remove chapter**. To rebuild its index, remove and reimport from a saved package. Previous copies in Reference notes and historical chats remain separate. Review and remove obsolete copies individually to keep them out of future retrieval. Do not rely on browser storage as your only backup.

The private shelf is scoped to the active bank profile. Temporary profiles cannot install it. Its IndexedDB data is outside the normal progress backup. There is no background synchronization. Offline chapter and reference searches need no provider key. A new Gemini answer requires a connection and existing authorization.

## Private processing

Codex's connected Drive metadata access and its working filesystem are separate. A Drive folder does not become a local path. Use Files to provide a selected authorized input or a private folder in a processing session. If using the connector, transfer only selected permitted material. Do not publish a Drive link. Put the returned package in Exports. No OAuth credentials go into Systole.

Use a private workspace outside the checkout. The tool creates PDFs, Markdown, Figures, Tables, Metadata, Index, Exports and Reports under the chosen root. Do not place that root under any repository or deploy directory. ZIP files and intermediate data are sensitive and unencrypted.

Python 3.10+ handles Markdown. Install the pinned optional PyMuPDF dependency in a private virtual environment for PDFs. OCR additionally needs Tesseract language data. Review the dependency licence for your use. Run from the repository root.

```sh
python -m pip install -r tools/knowledge/requirements.txt
ROOT="$HOME/SystoleAI"
python tools/knowledge/library.py "$ROOT" init
# Add a PDF to PDFs or a .md or .txt file to Markdown.
python tools/knowledge/library.py "$ROOT" scan
# On a scan requiring OCR use scan --ocr instead.
```

The scan reports opaque IDs and duplicate hashes. It scans the immediate input folders. Same path and unchanged content reuse extraction, including completed PDF page checkpoints. Moving a file creates a new identity. Remove stale packages yourself. It does not delete reviewed content or superseded files.

For each ID, read its Index JSON to find the current Reports draft. Inspect every page against the original, including omitted margins, reading order, clinical symbols, table headings and footnotes, captions and figure boundaries. Correct draft text, Tables and Figures privately. Confirm publication details, rights and optional chapter/topic fields in Metadata. The default is local use. A question bank belongs in the existing bank importer with its own sharing policy. A package must not be used to bypass that boundary.

PDF pages count from one. Leave printedPage null unless you checked a visible printed label. Set printedVerified to true only after checking that particular page. Do not calculate an offset. A report is a draft even when no warnings are listed. A review fingerprint detects changes after review. It cannot authenticate the author or establish medical correctness.

```sh
ID="replace-with-scan-id"
python tools/knowledge/library.py "$ROOT" validate "$ID" --pages 20-35
# Only after manually reviewing this exact range and the metadata
python tools/knowledge/library.py "$ROOT" export "$ID" --pages 20-35 --reviewed "replace-with-fingerprint"
```

Omit the same range option on both commands for a whole small input. Export small chapters. The processing and reader bounds are 16 MiB of payload and assets, 510 assets and 5,000 passages. Split a large chapter at a safe clinical boundary. A changed range has a new package ID. If extraction stops, correct the source and scan again. If an import fails, free storage, verify the saved package and retry. One IndexedDB transaction replaces the previous revision only on success.

### Extraction limits

The extractor orders text blocks around wide dividers and a two-column midpoint. It marks likely headings, preserves raised digits when signaled by the PDF and keeps repeated margins for review. Complex layouts, mathematical formatting, charts, image-only tables, diagrams drawn as vectors, scanned pages and OCR still need visual review. Captions are proximity candidates. Text spanning pages is separate. Check adjacent passages before copying. The CLI has no patient-data detector. Do not give it patient data.

## Architecture and audit

At upstream revision 36658c4a the shell passed both bank and notes through `Ranker.job`. `Ranker.search` applied the document-kind filter after computing shared document frequencies, prefix vocabulary, lengths and bigram frequencies. Changing only bank commentary flipped the winning reference in both `ApexContext.grounded` and `ApexTools.run`. The prior crowding test covered bank results competing for slots. The new regression changes the commentary with fixed notes and checks both pathways, plus invalidation after deletion.

- `src/core/ranker.js` builds an independent lazy reference index for `find` with kind r. Existing invalidation clears both indexes. `src/core/notesearch.js` uses the same isolation. Mixed and question searches retain the old tokenizer and scoring. A second index costs memory when both are used.
- `src/core/terms.js` adds bounded medical features to reference queries and documents. It recognizes selected full names, explicit comparator values and some negation cues. An ambiguous AS requires a valve cue. These hints cannot interpret every population, dose, exclusion or negative statement.
- `src/core/refimport.js` preserves legacy JSON source strings. Previously the JSON path dropped them. Restricted arrays and draft JSON are refused. `src/app/refimporter.js` directs reviewed ZIPs to the private shelf.
- `src/app/knowledge.js` validates chapter and passage digests, stores catalogues, per-chapter indexes, passages and figures separately, and retrieves the selected index on demand. `scripts/build-pwa.js` ships the code in a lazy, content-addressed asset. A same-origin Worker builds the local index with a sliced fallback in standalone or restricted browsers. The service worker precaches code only for this feature. Documents, indexes and embeddings never enter the build.
- The package contains knowledge.v1 (UTF-8 JSON), review.sha256 and selected PNG assets. Metadata holds edition, year, source type, chapter, keywords and sharing eligibility. Each passage carries its source-scoped ID, parent, adjacent IDs, section path, separate page fields, body digest, review state, table cells and figure descriptors. Confidence stays null when uncalibrated. IDs are positional. Use source version and package digest to distinguish revisions.
- `src/core/apexcontext.js` selects a matching paragraph window for long notes and emits a revision-sensitive evidence token inside each nonce fence. `src/core/apexturn.js` records delivered tokens and offsets with local sources and suppresses duplicate Grounded queries. `src/core/refassets.js` limits images to the supplied window. `src/app/apexpanel.js` resolves matching live versions, flags unknown tokens, and opens the existing reader. Tokens are change labels, not security credentials. Historical source records carry no new body copies.
- `ApexPanel.fire`, `ApexSharing`, `ApexContext.ctx`, `ApexTurn.run`, `GeminiTurn.run`, `ApexWire` and the existing relay still own consent, prompts, cancellation, transport, streaming and retries. Open mode still uses mixed evidence. Grounded teaching is limited to supplied notes. An empty search should lead to abstention. This remains a model instruction. Budgets are character-based. Review every answer, particularly numerical claims and conflicting guidance.

## Evaluation and maintenance

```sh
python tools/knowledge/check.py
node --expose-gc tools/knowledge/evaluate.js --scale
npm run build:public
node tools/knowledge/browser-check.js
node tools/knowledge/browser-check.js --worker
SYSTOLE_ENGINE=webkit node tools/knowledge/browser-check.js --worker
node tests/verify-apex-eval-runner.js build/public/systole.html
```

The browser check uses an invented package and the synthetic intermediate of the public build. Worker mode serves the generated script and requires a result from its Worker. The provider runner uses mocks. The owner-corpus retrieval floors require the actual private library. Keep those tests separate.

The benchmark in `tools/knowledge/evaluate.js` labels invented passages and queries. The table below records one diagnostic run on Node 24. The cases informed the vocabulary, so these are development measurements and give no estimate of clinical accuracy or independent generalization.

| Method | Recall@5 | Recall@10 | Precision@5 | MRR | nDCG@10 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Existing BM25 over notes | .35 | .35 | .09 | .300 | .313 |
| Medical lexical | .85 | .85 | .19 | .850 | .850 |
| Curated concept vectors | .70 | .70 | .14 | .700 | .700 |
| Optional reciprocal rank fusion | 1.00 | 1.00 | .22 | .975 | .982 |

The private shelf's optional semantic channel computes cosine similarity over a small curated concept vocabulary. RRF combines the two rank orders without comparing raw scores. Related concepts can be medically distinct. The option remains off by default. No learned model was downloaded, benchmarked or assumed available through Gemini. Browser ONNX would add model download, inference and WebKit memory costs. Precomputed vectors would still require a compatible query encoder. Cloud embeddings require separate authorization and would transmit queries. None is required here.

The scale command reports index build time, heap delta, serialized bytes, median and p95 warm lookup. Node heap deltas and JSON size are approximations. Device memory, startup and touch latency need real iPad measurements. Empty retrieval counts include a distractor with instruction-like text. Retrieval can return that text. Fencing and tool authorization must still hold. The retrieval report does not grade generated answers, IDs or abstention. Use the existing answer rubric separately.
