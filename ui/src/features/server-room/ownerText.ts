/** An owner's plain text, split the store's way: a line starting `- ` is a list item, other lines are paragraphs.
 *  Draw both as text nodes only. */
export function splitOwnerText(text: string): { paragraphs: string[]; items: string[] } {
  const paragraphs: string[] = [];
  const items: string[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (raw.trimStart().startsWith('- ')) {
      const item = line.slice(2).trim();
      if (item) items.push(item);
    } else paragraphs.push(line);
  }
  return { paragraphs, items };
}
