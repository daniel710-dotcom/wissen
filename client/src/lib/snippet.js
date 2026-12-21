// Vorschautext für den Feed: ganze Sätze statt mitten im Satz abgeschnitten.
// Es wird nur gekürzt, nie umformuliert: Klammerzusätze (Aussprache, Lebensdaten, Übersetzungen)
// fallen in der Vorschau weg, der vollständige Originaltext steht auf der Detailseite.

const ABBR = /(?:\b(?:z|d|u|v|s|o|bzw|ca|Chr|etc|evtl|ggf|Nr|St|Dr|Prof|bspw|usw|vgl|sog|inkl|insb|ehem|geb|gest|Jh|Jhd|lat|griech|engl|franz|ital|span|lt|Mio|Mrd|km|bzgl|Abk)|\b[A-ZÄÖÜa-zäöü]|\b[IVXLC]+|\d+)\.$/;

function stripParens(text) {
  let out = text;
  for (let i = 0; i < 3; i++) out = out.replace(/\s*[([][^()[\]]*[)\]]/g, '');
  return out.replace(/\s+([,.;:!?])/g, '$1').replace(/\s{2,}/g, ' ').trim();
}

export function sentences(text) {
  const parts = [];
  let start = 0;
  const re = /[.!?]["“”»«']?(?=\s+["„»«(]?[A-ZÄÖÜ0-9])/g;
  let m;
  while ((m = re.exec(text))) {
    const end = m.index + m[0].length;
    if (ABBR.test(text.slice(Math.max(0, m.index - 12), m.index + 1))) continue;
    parts.push(text.slice(start, end).trim());
    start = end;
  }
  const rest = text.slice(start).trim();
  if (rest) parts.push(rest);
  return parts;
}

/** Ein bis zwei ganze Sätze, höchstens etwa `max` Zeichen. */
export function feedSnippet(text = '', max = 230) {
  const clean = stripParens(text);
  const s = sentences(clean);
  if (!s.length) return clean;
  let out = s[0];
  if (out.length > max) {
    // Sehr langer erster Satz: an einem Komma/Semikolon kürzen
    const cut = out.slice(0, max);
    const at = Math.max(cut.lastIndexOf(', '), cut.lastIndexOf('; '), cut.lastIndexOf(' – '));
    return (at > max * 0.5 ? cut.slice(0, at) : cut.slice(0, cut.lastIndexOf(' '))) + ' …';
  }
  if (s[1] && out.length < 110 && out.length + s[1].length + 1 <= max) out += ' ' + s[1];
  return out;
}
