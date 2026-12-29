import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !/\.[a-z]+$/i.test(specifier) &&
      context.parentURL?.startsWith('file:')
    ) {
      const tsUrl = new URL(`${specifier}.ts`, context.parentURL);
      if (fs.existsSync(fileURLToPath(tsUrl))) {
        return nextResolve(tsUrl.href, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

const { extractPdfDocument, MAX_PDF_FILE_BYTES } = await import(
  '../lib/services/pdf-extractor.ts'
);
const { splitIntoParagraphs } = await import('../lib/citation-verifier.ts');

const ROOT = path.resolve(import.meta.dirname, '..');

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function buildPdfFromObjects(objects) {
  const chunks = ['%PDF-1.4\n'];
  for (const obj of objects) {
    chunks.push(`${obj.id} 0 obj\n`);
    if (obj.streamBytes) {
      chunks.push(`${obj.dict}\nstream\n`);
      chunks.push(Buffer.from(obj.streamBytes));
      chunks.push('\nendstream\nendobj\n');
    } else {
      chunks.push(`${obj.body}\nendobj\n`);
    }
  }
  chunks.push('trailer\n<< /Size 10 /Root 1 0 R >>\n%%EOF\n');

  const buffers = chunks.map((part) =>
    typeof part === 'string' ? Buffer.from(part, 'latin1') : part
  );
  return Buffer.concat(buffers);
}

test('extractPdfDocument extracts multi-page uncompressed PDF with real page count and PDF operators', async () => {
  const page1Stream = [
    'BT',
    '/F1 11 Tf',
    '72 720 Td',
    '(Article 1 - Objet du contrat de prestation) Tj',
    '0 -16 Td',
    '[(Le) -180 (Prestataire) -180 (intervient) -180 (pour) -180 (le) -180 (Client.)] TJ',
    'ET',
  ].join('\n');

  const page2Stream = [
    'BT',
    '/F1 11 Tf',
    '72 720 Td',
    '(Article 4 - Responsabilit\\351 \\(plafond\\)) Tj',
    'T*',
    '<FEFF004C006500200070006C00610066006F006E0064002000650073007400200069006C006C0069006D0069007400E9002E> Tj',
    'ET',
  ].join('\n');

  const pdfBuffer = buildPdfFromObjects([
    { id: 1, body: '<< /Type /Catalog /Pages 2 0 R >>' },
    { id: 2, body: '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>' },
    { id: 3, body: '<< /Type /Page /Parent 2 0 R /Contents 5 0 R >>' },
    { id: 4, body: '<< /Type /Page /Parent 2 0 R /Contents 6 0 R >>' },
    {
      id: 5,
      dict: `<< /Length ${Buffer.byteLength(page1Stream, 'latin1')} >>`,
      streamBytes: Buffer.from(page1Stream, 'latin1'),
    },
    {
      id: 6,
      dict: `<< /Length ${Buffer.byteLength(page2Stream, 'latin1')} >>`,
      streamBytes: Buffer.from(page2Stream, 'latin1'),
    },
  ]);

  const result = await extractPdfDocument(pdfBuffer);

  assert.equal(result.status, 'success');
  assert.equal(result.isScanned, false);
  assert.equal(result.isEncrypted, false);
  assert.equal(result.pageCount, 2);
  assert.equal(result.pagesWithTextCount, 2);
  assert.equal(result.imageOnlyPageCount, 0);
  assert.match(result.text, /Article 1 - Objet du contrat de prestation/);
  assert.match(result.text, /Le Prestataire intervient pour le Client\./);
  assert.match(result.text, /Article 4 - Responsabilité \(plafond\)/);
  assert.match(result.text, /Le plafond est illimité\./);
  assert.ok(result.wordCount >= 14);

  const segmented = splitIntoParagraphs(result.text);
  assert.ok(segmented.some((p) => p.page === 1 && p.text.includes('Article 1')));
  assert.ok(segmented.some((p) => p.page === 2 && p.text.includes('Article 4')));
});

test('extractPdfDocument decompresses /FlateDecode content streams and counts root /Pages tree', async () => {
  const compressedStream1 = zlib.deflateSync(
    Buffer.from(
      'BT /F1 12 Tf 72 700 Td (Master Services Agreement - Payment terms 60 days net from invoice date.) Tj ET',
      'latin1'
    )
  );
  const compressedStream2 = zlib.deflateSync(
    Buffer.from(
      'BT /F1 12 Tf 72 700 Td (Intellectual Property - All deliverables and background tools transfer upon creation.) Tj ET',
      'latin1'
    )
  );

  // Simulate nested /Pages tree (root Count 3, child node Count 2)
  const pdfBuffer = buildPdfFromObjects([
    { id: 1, body: '<< /Type /Catalog /Pages 2 0 R >>' },
    { id: 2, body: '<< /Type /Pages /Kids [3 0 R 6 0 R] /Count 3 >>' },
    { id: 3, body: '<< /Type /Pages /Parent 2 0 R /Kids [4 0 R 5 0 R] /Count 2 >>' },
    { id: 4, body: '<< /Type /Page /Parent 3 0 R /Contents 7 0 R >>' },
    { id: 5, body: '<< /Type /Page /Parent 3 0 R /Contents 8 0 R >>' },
    { id: 6, body: '<< /Type /Page /Parent 2 0 R /Contents 9 0 R >>' },
    {
      id: 7,
      dict: `<< /Filter /FlateDecode /Length ${compressedStream1.length} >>`,
      streamBytes: compressedStream1,
    },
    {
      id: 8,
      dict: `<< /Filter /FlateDecode /Length ${compressedStream2.length} >>`,
      streamBytes: compressedStream2,
    },
    {
      id: 9,
      dict: '<< /Length 26 >>',
      streamBytes: Buffer.from('q 500 0 0 700 0 0 cm /Im1 Do Q', 'latin1'),
    },
  ]);

  const result = await extractPdfDocument(pdfBuffer);

  assert.equal(result.status, 'success');
  assert.equal(result.usedFlateDecompression, true);
  assert.equal(result.pageCount, 3);
  assert.equal(result.pagesWithTextCount, 2);
  assert.equal(result.imageOnlyPageCount, 1);
  assert.match(result.text, /Payment terms 60 days net/);
  assert.match(result.text, /Intellectual Property - All deliverables/);
  assert.ok(result.warnings.includes('partial_scanned_pages'));
});

test('extractPdfDocument explicitly detects scanned image-only PDFs with accurate page and image counts', async () => {
  const imageDrawStream = Buffer.from('q 595 0 0 842 0 0 cm /Im1 Do Q', 'latin1');
  const fakeJpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

  const pdfBuffer = buildPdfFromObjects([
    { id: 1, body: '<< /Type /Catalog /Pages 2 0 R >>' },
    { id: 2, body: '<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R] /Count 3 >>' },
    { id: 3, body: '<< /Type /Page /Parent 2 0 R /Resources << /XObject << /Im1 7 0 R >> >> /Contents 6 0 R >>' },
    { id: 4, body: '<< /Type /Page /Parent 2 0 R /Resources << /XObject << /Im1 7 0 R >> >> /Contents 6 0 R >>' },
    { id: 5, body: '<< /Type /Page /Parent 2 0 R /Resources << /XObject << /Im1 7 0 R >> >> /Contents 6 0 R >>' },
    {
      id: 6,
      dict: `<< /Length ${imageDrawStream.length} >>`,
      streamBytes: imageDrawStream,
    },
    {
      id: 7,
      dict: `<< /Type /XObject /Subtype /Image /Filter /DCTDecode /Length ${fakeJpegBytes.length} >>`,
      streamBytes: fakeJpegBytes,
    },
  ]);

  const result = await extractPdfDocument(pdfBuffer);

  assert.equal(result.status, 'scanned');
  assert.equal(result.isScanned, true);
  assert.equal(result.pageCount, 3);
  assert.equal(result.pagesWithTextCount, 0);
  assert.equal(result.imageOnlyPageCount, 3);
  assert.ok(result.imageObjectCount >= 1);
  assert.equal(result.text, '');
  assert.ok(result.warnings.includes('scanned_pdf_detected'));
});

test('extractPdfDocument detects encrypted, invalid, and oversized PDFs cleanly', async () => {
  const encryptedPdf = buildPdfFromObjects([
    { id: 1, body: '<< /Type /Catalog /Pages 2 0 R >>' },
    { id: 2, body: '<< /Type /Pages /Kids [3 0 R] /Count 4 >>' },
    { id: 3, body: '<< /Type /Page /Parent 2 0 R >>' },
    { id: 9, body: '<< /Filter /Standard /V 2 /R 3 /O (abc) /U (def) >>' },
  ]);
  const encryptedWithTrailer = Buffer.from(
    encryptedPdf
      .toString('latin1')
      .replace('trailer\n<< /Size 10 /Root 1 0 R >>', 'trailer\n<< /Size 10 /Root 1 0 R /Encrypt 9 0 R >>'),
    'latin1'
  );

  const encResult = await extractPdfDocument(encryptedWithTrailer);
  assert.equal(encResult.status, 'encrypted');
  assert.equal(encResult.isEncrypted, true);
  assert.equal(encResult.pageCount, 4);

  const invalidResult = await extractPdfDocument(Buffer.from('NOT A PDF FILE CONTENT', 'utf8'));
  assert.equal(invalidResult.status, 'invalid');
  assert.equal(invalidResult.pageCount, 0);

  const oversized = new Uint8Array(MAX_PDF_FILE_BYTES + 1);
  const largeResult = await extractPdfDocument(oversized);
  assert.equal(largeResult.status, 'too_large');
});

test('splitIntoParagraphs preserves explicit form-feed page numbers and UploadContextPicker wires extractPdfDocument', () => {
  const paged = splitIntoParagraphs(
    'Article 1: Premier paragraphe.\fArticle 2: Deuxième page.\n\nParagraphe suivant.'
  );
  assert.equal(paged.length, 3);
  assert.equal(paged[0].page, 1);
  assert.equal(paged[1].page, 2);
  assert.equal(paged[1].paragraph, 1);
  assert.equal(paged[2].page, 2);
  assert.equal(paged[2].paragraph, 2);

  const uploadSrc = read('components/UploadContextPicker.tsx');
  assert.match(uploadSrc, /from '@\/lib\/services\/pdf-extractor'/);
  assert.match(uploadSrc, /extractPdfDocument/);
  assert.match(uploadSrc, /role="alert"/);
  assert.match(uploadSrc, /tabular-nums/);
  assert.match(uploadSrc, /scannedTitle/);
});
