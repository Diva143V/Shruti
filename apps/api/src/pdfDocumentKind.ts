import type { Book, SourcePassage } from "@book-tale/shared";

const abstractHeading = /^\s*abstract\b(?:\s*$|\s*[:.\u2014\u2013-]|[ \t]+(?:this|we|background|objective|purpose|in this)\b)/im;
const methodsHeading = /^\s*(?:\d+(?:\.\d+)*[.)]?\s+)?(?:materials and methods|methods?|methodology|experimental setup)\b(?:\s*$|\s*[:.\u2014\u2013-])/im;
const resultsHeading = /^\s*(?:\d+(?:\.\d+)*[.)]?\s+)?(?:results(?: and discussion)?|findings|evaluation)\b(?:\s*$|\s*[:.\u2014\u2013-])/im;
const referencesHeading = /^\s*(?:\d+(?:\.\d+)*[.)]?\s+)?(?:references|bibliography|works cited)\b(?:\s*$|\s*[:.\u2014\u2013-])/im;
const publicationMarker = /\b(?:10\.\d{4,9}\/[\w.\-]+)/i;
const venueMarker = /\b(?:arxiv\s*:|(?:research article|original research|preprint|proceedings of|peer.reviewed|journal of)\b)/i;

export function classifyPdfDocument(
  pages: SourcePassage[],
  title: string,
  genre: string,
): NonNullable<Book["documentKind"]> {
  const opening = pages.slice(0, 4).map((page) => page.text.slice(0, 6000)).join("\n");
  const hasAbstract = abstractHeading.test(opening);
  const hasMethods = pages.some((page) => methodsHeading.test(page.text));
  const hasResults = pages.some((page) => resultsHeading.test(page.text));
  const hasReferences = pages.some((page) => referencesHeading.test(page.text));
  const hasVenue = publicationMarker.test(opening) || venueMarker.test(opening);

  if (
    (hasAbstract && hasMethods && (hasResults || hasReferences)) ||
    (hasAbstract && hasVenue && (hasResults || hasReferences)) ||
    (hasVenue && hasMethods && hasResults && hasReferences)
  ) {
    return "research-paper";
  }
  if (
    /^(?:novels?|fiction|literary fiction|historical fiction|science fiction|fantasy fiction)$/i.test(genre) ||
    /\ba novel\s*$/im.test(`${title}\n${opening.slice(0, 1200)}`)
  ) {
    return "novel";
  }
  return "other";
}
