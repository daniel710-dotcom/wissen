// Sicherer Mini-Markdown-Renderer (erzeugt React-Elemente, kein innerHTML -> kein XSS).
// Unterstützt: ## / ### Überschriften, Absätze, - Listen, 1. Listen, > Zitate, **fett**, *kursiv*, [Text](https://link)

function inline(text, keyBase) {
  const out = [];
  const re = /(\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g;
  let last = 0;
  let m;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = `${keyBase}-${i++}`;
    if (m[2]) out.push(<strong key={k}>{m[2]}</strong>);
    else if (m[3]) out.push(<em key={k}>{m[3]}</em>);
    else out.push(<a key={k} href={m[5]} target="_blank" rel="noopener noreferrer">{m[4]}</a>);
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Zerlegt Text in Blöcke: [{type:'h2'|'h3'|'p'|'ul'|'ol'|'quote', text|items}] */
export function parseBlocks(src = '') {
  const blocks = [];
  for (const chunk of src.replace(/\r/g, '').split(/\n{2,}/)) {
    const lines = chunk.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim());
    if (!lines.length) continue;
    let para = [];
    const flush = () => { if (para.length) blocks.push({ type: 'p', text: para.join(' ') }); para = []; };
    for (let j = 0; j < lines.length; j++) {
      const l = lines[j].trim();
      let m;
      if ((m = l.match(/^(#{2,3})\s+(.*)$/))) { flush(); blocks.push({ type: m[1].length === 2 ? 'h2' : 'h3', text: m[2] }); }
      else if (/^[-*•]\s+/.test(l) || /^\d+[.)]\s+/.test(l)) {
        flush();
        const ordered = /^\d/.test(l);
        const items = [];
        while (j < lines.length && (ordered ? /^\d+[.)]\s+/ : /^[-*•]\s+/).test(lines[j].trim())) {
          items.push(lines[j].trim().replace(/^([-*•]|\d+[.)])\s+/, ''));
          j++;
        }
        j--;
        blocks.push({ type: ordered ? 'ol' : 'ul', items });
      } else if (l.startsWith('>')) { flush(); blocks.push({ type: 'quote', text: l.replace(/^>\s?/, '') }); }
      else para.push(l);
    }
    flush();
  }
  return blocks;
}

export function renderBlock(b, key) {
  switch (b.type) {
    case 'h2': return <h2 key={key}>{inline(b.text, key)}</h2>;
    case 'h3': return <h3 key={key}>{inline(b.text, key)}</h3>;
    case 'ul': return <ul key={key}>{b.items.map((it, i) => <li key={i}>{inline(it, `${key}-${i}`)}</li>)}</ul>;
    case 'ol': return <ol key={key}>{b.items.map((it, i) => <li key={i}>{inline(it, `${key}-${i}`)}</li>)}</ol>;
    case 'quote': return <blockquote key={key}>{inline(b.text, key)}</blockquote>;
    default: return <p key={key}>{inline(b.text, key)}</p>;
  }
}

export const Markdown = ({ text }) => <>{parseBlocks(text).map((b, i) => renderBlock(b, `b${i}`))}</>;

export function readingMinutes(text = '') {
  return Math.max(1, Math.round(text.split(/\s+/).length / 200));
}
