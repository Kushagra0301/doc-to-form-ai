// Rich text answers are stored as a small piece of HTML: paragraphs, line breaks, bold, italic and
// lists. The API strips every other tag (FormValidator.CleanRichText). This turns one into plain text,
// for checks such as "required" and lengths, and for the Responses page and the CSV.
export function richToText(html: string): string {
  return html
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|li|ul|ol)>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
