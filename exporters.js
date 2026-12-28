const ALIGN_HTML = { center: 'center', right: 'right', left: 'left' };

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function buildDocx(model) {
  const docx = require('docx');
  const { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, Footer, PageNumber } = docx;
  const FONT = 'Times New Roman';

  const clean = (opts) => {
    Object.keys(opts).forEach((k) => { if (opts[k] === undefined) delete opts[k]; });
    return opts;
  };

  const runs = (list, base) => {
    const out = [];
    (list || []).forEach((r) => {
      String(r.t).split('\n').forEach((piece, idx) => {
        if (idx > 0) out.push(new TextRun({ break: 1 }));
        if (!piece) return;
        out.push(new TextRun(clean({
          text: piece,
          font: FONT,
          bold: r.b || (base && base.bold) || undefined,
          italics: r.i || (base && base.italics) || undefined,
          strike: r.s || undefined,
          underline: r.u ? {} : undefined,
          superScript: r.sup || undefined,
          size: r.small ? 20 : (r.large ? 30 : (base && base.size) || undefined),
          color: r.small ? '555555' : undefined,
          highlight: r.mark ? 'yellow' : undefined
        })));
      });
    });
    return out;
  };

  const alignment = (a) => (a === 'center' ? AlignmentType.CENTER : a === 'right' ? AlignmentType.RIGHT
    : a === 'left' ? AlignmentType.LEFT : AlignmentType.JUSTIFIED);

  const blockParagraph = (b) => {
    if (b.kind === 'h3') return new Paragraph({ children: runs(b.runs), heading: HeadingLevel.HEADING_3, spacing: { before: 240, after: 120 } });
    if (b.kind === 'h4') return new Paragraph({ children: runs(b.runs), heading: HeadingLevel.HEADING_4, spacing: { before: 200, after: 100 } });
    if (b.kind === 'quote') return new Paragraph({ children: runs(b.runs, { italics: true }), indent: { left: 720, right: 720 }, spacing: { line: 320, after: 200 } });
    if (b.kind === 'scene') return new Paragraph({ children: [new TextRun({ text: '* * *', font: FONT })], alignment: AlignmentType.CENTER, spacing: { before: 240, after: 240 } });
    if (b.kind === 'li') {
      return new Paragraph({ children: runs(b.runs), bullet: { level: 0 }, spacing: { line: 320, after: 80 } });
    }
    return new Paragraph({
      children: runs(b.runs),
      alignment: alignment(b.align),
      indent: b.align ? undefined : { firstLine: 567 },
      spacing: { line: 360, after: 160 }
    });
  };

  const children = [];
  children.push(new Paragraph({ children: [new TextRun({ text: model.title, bold: true, size: 56, font: FONT })], alignment: AlignmentType.CENTER, spacing: { before: 4000, after: 400 } }));
  if (model.author) children.push(new Paragraph({ children: [new TextRun({ text: model.author, size: 28, font: FONT })], alignment: AlignmentType.CENTER, spacing: { after: 200 } }));
  if (model.genre) children.push(new Paragraph({ children: [new TextRun({ text: model.genre, italics: true, size: 24, font: FONT })], alignment: AlignmentType.CENTER }));

  children.push(new Paragraph({ text: 'Оглавление', heading: HeadingLevel.HEADING_1, pageBreakBefore: true }));
  model.parts.forEach((part) => {
    children.push(new Paragraph({ children: [new TextRun({ text: part.title, bold: true, font: FONT })], spacing: { before: 200, after: 80 } }));
    part.chapters.forEach((ch) => {
      children.push(new Paragraph({ children: [new TextRun({ text: ch.title, font: FONT })], indent: { left: 360 }, spacing: { after: 60 } }));
    });
  });

  model.parts.forEach((part) => {
    children.push(new Paragraph({ text: part.title, heading: HeadingLevel.HEADING_1, pageBreakBefore: true }));
    if (part.description) {
      children.push(new Paragraph({ children: [new TextRun({ text: part.description, italics: true, font: FONT })], spacing: { after: 240 } }));
    }
    part.chapters.forEach((ch) => {
      children.push(new Paragraph({ text: ch.title, heading: HeadingLevel.HEADING_2, pageBreakBefore: true }));
      ch.blocks.forEach((b) => children.push(blockParagraph(b)));
      if (ch.notes && ch.notes.length) {
        children.push(new Paragraph({ children: [new TextRun({ text: 'Сноски', bold: true, size: 18, font: FONT })], spacing: { before: 360, after: 80 } }));
        ch.notes.forEach((n) => {
          children.push(new Paragraph({
            children: [
              new TextRun({ text: String(n.n) + ' ', superScript: true, size: 18, font: FONT }),
              new TextRun({ text: n.text, size: 18, font: FONT })
            ],
            spacing: { after: 60 }
          }));
        });
      }
    });
  });

  const doc = new Document({
    creator: model.author || 'Чернильница',
    title: model.title,
    styles: { default: { document: { run: { font: FONT, size: 24 } } } },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1418, bottom: 1418, left: 1701, right: 1134 } } },
      footers: {
        default: new Footer({
          children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], size: 18, font: FONT })] })]
        })
      },
      children
    }]
  });
  return Packer.toBuffer(doc);
}

function runsHtml(list) {
  return (list || []).map((r) => {
    let text = esc(r.t).replace(/\n/g, '<br>');
    if (r.sup) text = '<sup>' + text + '</sup>';
    if (r.small) text = '<span class="sm">' + text + '</span>';
    if (r.large) text = '<span class="lg">' + text + '</span>';
    if (r.mark) text = '<mark>' + text + '</mark>';
    if (r.s) text = '<s>' + text + '</s>';
    if (r.u) text = '<u>' + text + '</u>';
    if (r.i) text = '<i>' + text + '</i>';
    if (r.b) text = '<b>' + text + '</b>';
    return text;
  }).join('');
}

function blockHtml(b) {
  const align = ALIGN_HTML[b.align] ? ' style="text-align:' + ALIGN_HTML[b.align] + '"' : '';
  if (b.kind === 'h3') return '<h3>' + runsHtml(b.runs) + '</h3>';
  if (b.kind === 'h4') return '<h4>' + runsHtml(b.runs) + '</h4>';
  if (b.kind === 'quote') return '<blockquote>' + runsHtml(b.runs) + '</blockquote>';
  if (b.kind === 'scene') return '<div class="scene">* * *</div>';
  if (b.kind === 'li') return '<p class="li">• ' + runsHtml(b.runs) + '</p>';
  const cls = b.align ? '' : ' class="indent"';
  return '<p' + cls + align + '>' + runsHtml(b.runs) + '</p>';
}

function buildPrintHtml(model) {
  const toc = model.parts.map((part) =>
    '<div class="toc-part">' + esc(part.title) + '</div>' +
    part.chapters.map((ch) => '<div class="toc-chapter">' + esc(ch.title) + '</div>').join('')
  ).join('');

  const body = model.parts.map((part) =>
    '<h1 class="part">' + esc(part.title) + '</h1>' +
    (part.description ? '<p class="part-desc">' + esc(part.description) + '</p>' : '') +
    part.chapters.map((ch) =>
      '<h2 class="chapter">' + esc(ch.title) + '</h2>' +
      ch.blocks.map(blockHtml).join('') +
      (ch.notes && ch.notes.length
        ? '<div class="notes">' + ch.notes.map((n) => '<div><sup>' + esc(n.n) + '</sup> ' + esc(n.text) + '</div>').join('') + '</div>'
        : '')
    ).join('')
  ).join('');

  return '<!DOCTYPE html><html lang="ru"><head><meta charset="UTF-8"><title>' + esc(model.title) + '</title><style>' +
    '@page { size: A4; margin: 24mm 22mm 24mm 28mm; }' +
    'body { font-family: Georgia, "Times New Roman", serif; font-size: 12pt; line-height: 1.6; color: #1d1b18; }' +
    '.title-page { height: 240mm; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; page-break-after: always; }' +
    '.title-page h1 { font-size: 34pt; margin: 0 0 14pt; }' +
    '.title-page .author { font-size: 15pt; }' +
    '.title-page .genre { font-style: italic; color: #666; }' +
    '.toc { page-break-after: always; }' +
    '.toc h2 { font-size: 18pt; }' +
    '.toc-part { font-weight: bold; margin-top: 12pt; }' +
    '.toc-chapter { margin-left: 16pt; }' +
    'h1.part { page-break-before: always; font-size: 24pt; margin-top: 0; }' +
    '.part-desc { font-style: italic; color: #555; }' +
    'h2.chapter { page-break-before: always; font-size: 17pt; margin: 0 0 18pt; }' +
    'p { margin: 0 0 8pt; text-align: justify; }' +
    'p.indent { text-indent: 1.25em; }' +
    'p.li { margin-left: 18pt; text-indent: -10pt; }' +
    'h3 { font-size: 14pt; margin: 18pt 0 8pt; }' +
    'h4 { font-size: 12.5pt; margin: 14pt 0 6pt; }' +
    'blockquote { margin: 8pt 28pt; font-style: italic; color: #444; }' +
    '.scene { text-align: center; margin: 16pt 0; letter-spacing: 4pt; color: #777; }' +
    'mark { background: #fff1b8; }' +
    '.sm { font-size: 9.5pt; color: #555; }' +
    '.lg { font-size: 15pt; }' +
    '.notes { margin-top: 24pt; border-top: 1px solid #bbb; padding-top: 8pt; font-size: 9.5pt; color: #555; }' +
    '.notes div { margin-bottom: 4pt; }' +
    '</style></head><body>' +
    '<div class="title-page"><h1>' + esc(model.title) + '</h1>' +
      (model.author ? '<div class="author">' + esc(model.author) + '</div>' : '') +
      (model.genre ? '<div class="genre">' + esc(model.genre) + '</div>' : '') +
    '</div>' +
    '<div class="toc"><h2>Оглавление</h2>' + toc + '</div>' +
    body +
    '</body></html>';
}

module.exports = { buildDocx, buildPrintHtml };
