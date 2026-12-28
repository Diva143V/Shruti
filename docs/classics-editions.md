# Classics full editions

The Classics shelf opens the complete main text of each sourced edition. Shruti divides the text into 20 reading chapters with two to five pages per chapter. Those chapter numbers are for navigation in Shruti. Original chapter headings remain in the text, and the reader groups short source paragraphs and dialogue into larger reading blocks while preserving line breaks.

The Classics shelf uses the full edition as its reading experience, with independent saved progress. The Modern and Sacred Texts shelves keep their current companion experiences. Full Modern texts can be read through the existing PDF upload flow when a reader supplies a copy they can use.

| Title | Text source |
| --- | --- |
| Pride and Prejudice | [Project Gutenberg 1342](https://www.gutenberg.org/ebooks/1342) |
| On Liberty | [Project Gutenberg 34901](https://www.gutenberg.org/ebooks/34901) |
| Frankenstein | [Project Gutenberg 84](https://www.gutenberg.org/ebooks/84) |
| Meditations | [Project Gutenberg 2680, Meric Casaubon translation](https://www.gutenberg.org/ebooks/2680) |
| Jane Eyre | [Project Gutenberg 1260](https://www.gutenberg.org/ebooks/1260) |
| Walden | [Project Gutenberg 205](https://www.gutenberg.org/ebooks/205). The separate essay *Civil Disobedience* is outside this title. |
| The Time Machine | [Project Gutenberg 35](https://www.gutenberg.org/ebooks/35) |
| Little Women | [Project Gutenberg 514](https://www.gutenberg.org/ebooks/514), both parts |
| The Republic | [Project Gutenberg 1497, Benjamin Jowett translation](https://www.gutenberg.org/ebooks/1497) |
| Dracula | [Project Gutenberg 345](https://www.gutenberg.org/ebooks/345) |
| The Great Gatsby | [Project Gutenberg 64317](https://www.gutenberg.org/ebooks/64317) |
| A Room of One’s Own | [Harcourt, 1929, Wikisource transcription](https://en.wikisource.org/wiki/A_Room_of_One%27s_Own_(Harcourt_1929)), six original chapters |

Edition JSON is under `apps/web/public/editions`. Each asset contains a `chapters` array of chapters, pages, and prose blocks. Edition downloads are per title. Narration sends portions of one page at a time and advances after the last portion plays.
