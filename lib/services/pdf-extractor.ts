/**
 * Client-side (browser + Node) zero-dependency PDF text & metadata extractor.
 * Supports real page counting (/Pages /Count, leaf /Page objects, /ObjStm, /Linearized),
 * /FlateDecode stream decompression via Web Streams DecompressionStream,
 * PDF text operator parsing (BT/ET, Tj, TJ, ', ", Td, TD, T-star, Tm, UTF-16BE & WinAnsi),
 * 20 MB client size cap, encryption detection, and explicit scanned/image-only PDF detection.
 */

export type PdfExtractionStatus =
  | 'success'
  | 'scanned'
  | 'encrypted'
  | 'too_large'
  | 'invalid';

export interface PdfPageContent {
  pageNumber: number;
  text: string;
  charCount: number;
  hasImages: boolean;
}

export interface PdfExtractionResult {
  status: PdfExtractionStatus;
  text: string;
  pageCount: number;
  pagesWithTextCount: number;
  imageOnlyPageCount: number;
  imageObjectCount: number;
  wordCount: number;
  charCount: number;
  alnumCharCount: number;
  charsPerPage: number;
  isScanned: boolean;
  isEncrypted: boolean;
  usedFlateDecompression: boolean;
  pages: PdfPageContent[];
  warnings: string[];
}

export const MIN_PDF_TEXT_LENGTH = 60;
export const MIN_PDF_ALNUM_CHARS = 30;
export const MAX_PDF_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_PDF_DECOMPRESSED_STREAM_BYTES = 8 * 1024 * 1024;
export const MAX_PDF_EXTRACTED_TEXT_LENGTH = 240_000;

const STREAM_KEYWORD = encodeAscii('stream');
const ENDSTREAM_KEYWORD = encodeAscii('endstream');
const PDF_HEADER_BYTES = encodeAscii('%PDF-');

const WIN_ANSI_HIGH: Record<number, string> = {
  0x80: '€',
  0x82: '‚',
  0x83: 'ƒ',
  0x84: '„',
  0x85: '…',
  0x86: '†',
  0x87: '‡',
  0x88: 'ˆ',
  0x89: '‰',
  0x8a: 'Š',
  0x8b: '‹',
  0x8c: 'Œ',
  0x8e: 'Ž',
  0x91: '‘',
  0x92: '’',
  0x93: '“',
  0x94: '”',
  0x95: '•',
  0x96: '–',
  0x97: '—',
  0x98: '˜',
  0x99: '™',
  0x9a: 'š',
  0x9b: '›',
  0x9c: 'œ',
  0x9e: 'ž',
  0x9f: 'Ÿ',
};

interface RawPdfStream {
  objectId: number | null;
  dictText: string;
  data: Uint8Array;
}

interface ParsedPageObject {
  objectId: number;
  contentIds: number[];
  hasImageResource: boolean;
}

function encodeAscii(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i += 1) {
    out[i] = str.charCodeAt(i) & 0xff;
  }
  return out;
}

function toUint8Array(input: ArrayBuffer | Uint8Array): Uint8Array {
  return input instanceof Uint8Array ? input : new Uint8Array(input);
}

function findAsciiBytes(
  haystack: Uint8Array,
  needle: Uint8Array,
  fromIndex = 0,
  limitIndex = haystack.length
): number {
  const end = Math.min(limitIndex, haystack.length) - needle.length;
  for (let i = Math.max(0, fromIndex); i <= end; i += 1) {
    let matched = true;
    for (let j = 0; j < needle.length; j += 1) {
      if (haystack[i + j] !== needle[j]) {
        matched = false;
        break;
      }
    }
    if (matched) {
      return i;
    }
  }
  return -1;
}

function isPdfDelimiterOrWhitespace(byte: number): boolean {
  return (
    byte === 0x20 ||
    byte === 0x09 ||
    byte === 0x0a ||
    byte === 0x0d ||
    byte === 0x0c ||
    byte === 0x00 ||
    byte === 0x3e || // '>'
    byte === 0x5d || // ']'
    byte === 0x2f // '/'
  );
}

function decodeWinAnsiBytes(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    if (b >= 0x80 && b <= 0x9f) {
      out += WIN_ANSI_HIGH[b] ?? String.fromCharCode(b);
    } else {
      out += String.fromCharCode(b);
    }
  }
  return out;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

function countAlnumChars(text: string): number {
  return (text.match(/[a-zA-Z0-9À-ÿ]/g) ?? []).length;
}

function extractPrecedingDictionary(structuralSnippet: string): {
  dictText: string;
  objectId: number | null;
} {
  const objMatches = [...structuralSnippet.matchAll(/(\d+)\s+\d+\s+obj\b/g)];
  const lastObjMatch = objMatches.at(-1);
  const objectId = lastObjMatch ? Number.parseInt(lastObjMatch[1], 10) : null;
  const searchArea =
    lastObjMatch?.index !== undefined
      ? structuralSnippet.slice(lastObjMatch.index)
      : structuralSnippet;

  const endIdx = searchArea.lastIndexOf('>>');
  if (endIdx === -1) {
    return { dictText: searchArea, objectId };
  }

  let depth = 0;
  let startIdx = -1;
  for (let i = endIdx - 1; i >= 0; i -= 1) {
    if (searchArea[i] === '>' && searchArea[i + 1] === '>') {
      depth += 1;
      i -= 1;
    } else if (searchArea[i] === '<' && searchArea[i + 1] === '<') {
      depth -= 1;
      if (depth === 0) {
        startIdx = i;
        break;
      }
      i -= 1;
    }
  }

  if (startIdx !== -1) {
    return {
      dictText: searchArea.slice(startIdx, endIdx + 2),
      objectId,
    };
  }

  return { dictText: searchArea, objectId };
}

function extractPdfObjectsAndStreams(bytes: Uint8Array): {
  structuralText: string;
  streams: RawPdfStream[];
} {
  const streams: RawPdfStream[] = [];
  const structuralChunks: string[] = [];

  let cursor = 0;
  while (cursor < bytes.length) {
    const streamPos = findAsciiBytes(bytes, STREAM_KEYWORD, cursor);
    if (streamPos === -1) {
      structuralChunks.push(decodeWinAnsiBytes(bytes.subarray(cursor)));
      break;
    }

    const prevByte = streamPos > 0 ? bytes[streamPos - 1] : 0x20;
    const afterKeywordPos = streamPos + STREAM_KEYWORD.length;
    const nextByte = bytes[afterKeywordPos];

    if (
      !isPdfDelimiterOrWhitespace(prevByte) ||
      (nextByte !== 0x0a && nextByte !== 0x0d)
    ) {
      structuralChunks.push(decodeWinAnsiBytes(bytes.subarray(cursor, afterKeywordPos)));
      cursor = afterKeywordPos;
      continue;
    }

    let dataStart = afterKeywordPos;
    if (bytes[dataStart] === 0x0d && bytes[dataStart + 1] === 0x0a) {
      dataStart += 2;
    } else {
      dataStart += 1;
    }

    const headerContextStart = Math.max(cursor, streamPos - 4096);
    const headerSnippet = decodeWinAnsiBytes(bytes.subarray(headerContextStart, streamPos));
    const { dictText, objectId } = extractPrecedingDictionary(headerSnippet);

    let dataEnd = -1;
    const lengthMatch = dictText.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/);
    if (lengthMatch) {
      const declaredLength = Number.parseInt(lengthMatch[1], 10);
      const candidateEnd = dataStart + declaredLength;
      if (declaredLength >= 0 && candidateEnd <= bytes.length) {
        let probe = candidateEnd;
        while (
          probe < bytes.length &&
          (bytes[probe] === 0x20 || bytes[probe] === 0x0d || bytes[probe] === 0x0a)
        ) {
          probe += 1;
        }
        if (
          findAsciiBytes(bytes, ENDSTREAM_KEYWORD, probe, probe + ENDSTREAM_KEYWORD.length) ===
          probe
        ) {
          dataEnd = candidateEnd;
        }
      }
    }

    let endStreamPos = -1;
    if (dataEnd !== -1) {
      endStreamPos = findAsciiBytes(bytes, ENDSTREAM_KEYWORD, dataEnd);
    } else {
      endStreamPos = findAsciiBytes(bytes, ENDSTREAM_KEYWORD, dataStart);
      if (endStreamPos === -1) {
        structuralChunks.push(decodeWinAnsiBytes(bytes.subarray(cursor)));
        break;
      }
      dataEnd = endStreamPos;
      if (dataEnd > dataStart && bytes[dataEnd - 1] === 0x0a) dataEnd -= 1;
      if (dataEnd > dataStart && bytes[dataEnd - 1] === 0x0d) dataEnd -= 1;
    }

    structuralChunks.push(decodeWinAnsiBytes(bytes.subarray(cursor, streamPos)));
    streams.push({
      objectId,
      dictText,
      data: bytes.subarray(dataStart, Math.max(dataStart, dataEnd)),
    });

    cursor = endStreamPos + ENDSTREAM_KEYWORD.length;
  }

  return {
    structuralText: structuralChunks.join('\n'),
    streams,
  };
}

function getStreamFilters(dictText: string): string[] {
  const arrayMatch = dictText.match(/\/Filter\s*\[([^\]]+)\]/);
  if (arrayMatch) {
    return [...arrayMatch[1].matchAll(/\/([A-Za-z0-9_]+)/g)].map((m) => m[1]);
  }
  const singleMatch = dictText.match(/\/Filter\s*\/([A-Za-z0-9_]+)/);
  return singleMatch ? [singleMatch[1]] : [];
}

function shouldSkipStreamForText(dictText: string, filters: string[]): boolean {
  if (
    /\/Subtype\s*\/(?:Image|Type1C|CIDFontType0C|OpenType|XML)\b/.test(dictText) ||
    /\/Type\s*\/(?:Metadata|XRef)\b/.test(dictText)
  ) {
    return true;
  }
  return filters.some((f) =>
    ['DCTDecode', 'JPXDecode', 'JBIG2Decode', 'CCITTFaxDecode', 'DCT', 'CCF'].includes(f)
  );
}

async function runDecompressionStream(
  compressed: Uint8Array,
  format: 'deflate' | 'deflate-raw'
): Promise<Uint8Array | null> {
  if (typeof DecompressionStream !== 'function') {
    return null;
  }

  try {
    const ds = new DecompressionStream(format);
    const writer = ds.writable.getWriter();
    const copy = new Uint8Array(compressed.byteLength);
    copy.set(compressed);
    void writer.write(copy).then(
      () => writer.close(),
      () => undefined
    );

    const reader = ds.readable.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > MAX_PDF_DECOMPRESSED_STREAM_BYTES) {
          await reader.cancel();
          return null;
        }
        chunks.push(value);
      }
    }

    const output = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      output.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return output;
  } catch {
    return null;
  }
}

async function decompressFlateBytes(data: Uint8Array): Promise<Uint8Array | null> {
  if (data.byteLength === 0) return null;
  const zlibResult = await runDecompressionStream(data, 'deflate');
  if (zlibResult) return zlibResult;
  return runDecompressionStream(data, 'deflate-raw');
}

function decodePdfLiteralString(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }

    i += 1;
    if (i >= raw.length) break;
    const esc = raw[i];

    switch (esc) {
      case 'n':
        out += '\n';
        break;
      case 'r':
        out += '\r';
        break;
      case 't':
        out += '\t';
        break;
      case 'b':
        out += '\b';
        break;
      case 'f':
        out += '\f';
        break;
      case '(':
      case ')':
      case '\\':
        out += esc;
        break;
      case '\r':
        if (raw[i + 1] === '\n') i += 1;
        break;
      case '\n':
        break;
      default: {
        if (esc >= '0' && esc <= '7') {
          let oct = esc;
          if (raw[i + 1] >= '0' && raw[i + 1] <= '7') {
            oct += raw[i + 1];
            i += 1;
            if (raw[i + 1] >= '0' && raw[i + 1] <= '7') {
              oct += raw[i + 1];
              i += 1;
            }
          }
          const code = Number.parseInt(oct, 8);
          if (code >= 0x80 && code <= 0x9f) {
            out += WIN_ANSI_HIGH[code] ?? String.fromCharCode(code);
          } else {
            out += String.fromCharCode(code);
          }
        } else {
          out += esc;
        }
      }
    }
  }
  return out;
}

function decodePdfHexString(hexRaw: string): string {
  const clean = hexRaw.replace(/[^0-9a-fA-F]/g, '');
  if (clean.length === 0) return '';
  const padded = clean.length % 2 === 1 ? `${clean}0` : clean;
  const bytes = new Uint8Array(padded.length / 2);
  for (let i = 0; i < padded.length; i += 2) {
    bytes[i / 2] = Number.parseInt(padded.slice(i, i + 2), 16);
  }

  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let utf16 = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      const code = (bytes[i] << 8) | bytes[i + 1];
      if (code !== 0) {
        utf16 += String.fromCharCode(code);
      }
    }
    return utf16;
  }

  return decodeWinAnsiBytes(bytes);
}

function readBalancedParentheses(input: string, openIdx: number): {
  raw: string;
  nextIndex: number;
} {
  let depth = 0;
  let i = openIdx;
  let content = '';
  while (i < input.length) {
    const ch = input[i];
    if (ch === '\\') {
      content += ch;
      if (i + 1 < input.length) {
        content += input[i + 1];
        i += 2;
        continue;
      }
      i += 1;
      continue;
    }
    if (ch === '(') {
      if (depth > 0) content += ch;
      depth += 1;
    } else if (ch === ')') {
      depth -= 1;
      if (depth === 0) {
        return { raw: content, nextIndex: i + 1 };
      }
      content += ch;
    } else {
      content += ch;
    }
    i += 1;
  }
  return { raw: content, nextIndex: input.length };
}

function extractTextFromTjArray(arrayContent: string): string {
  let out = '';
  let i = 0;
  while (i < arrayContent.length) {
    const ch = arrayContent[i];
    if (ch === '(') {
      const { raw, nextIndex } = readBalancedParentheses(arrayContent, i);
      out += decodePdfLiteralString(raw);
      i = nextIndex;
      continue;
    }
    if (ch === '<') {
      const closeIdx = arrayContent.indexOf('>', i + 1);
      if (closeIdx !== -1) {
        out += decodePdfHexString(arrayContent.slice(i + 1, closeIdx));
        i = closeIdx + 1;
        continue;
      }
    }
    if (ch === '-' || (ch >= '0' && ch <= '9')) {
      const numMatch = arrayContent.slice(i).match(/^(-?\d+(?:\.\d+)?)/);
      if (numMatch) {
        const kerning = Number.parseFloat(numMatch[1]);
        if (kerning <= -110 && out.length > 0 && !out.endsWith(' ') && !out.endsWith('\n')) {
          out += ' ';
        }
        i += numMatch[1].length;
        continue;
      }
    }
    i += 1;
  }
  return out;
}

function extractTextFromContentStream(streamText: string): {
  text: string;
  hasImages: boolean;
} {
  const hasImages =
    /\/[A-Za-z0-9_.-]+\s+Do\b/.test(streamText) ||
    /(?:^|\s)BI\s[\s\S]{1,120}\sID\s/.test(streamText);

  const btBlocks = [...streamText.matchAll(/\bBT\b([\s\S]*?)\bET\b/g)];
  const scopes = btBlocks.length > 0 ? btBlocks.map((m) => m[1]) : [streamText];

  const segments: string[] = [];

  for (const scope of scopes) {
    let i = 0;
    let lastLiteralOrHex: string | null = null;
    let lastArray: string | null = null;
    const numericStack: number[] = [];

    while (i < scope.length) {
      const ch = scope[i];

      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n' || ch === '\f') {
        i += 1;
        continue;
      }

      if (ch === '%') {
        const eol = scope.indexOf('\n', i);
        i = eol === -1 ? scope.length : eol + 1;
        continue;
      }

      if (ch === '(') {
        const { raw, nextIndex } = readBalancedParentheses(scope, i);
        lastLiteralOrHex = decodePdfLiteralString(raw);
        lastArray = null;
        i = nextIndex;
        continue;
      }

      if (ch === '<' && scope[i + 1] !== '<') {
        const closeIdx = scope.indexOf('>', i + 1);
        if (closeIdx !== -1) {
          lastLiteralOrHex = decodePdfHexString(scope.slice(i + 1, closeIdx));
          lastArray = null;
          i = closeIdx + 1;
          continue;
        }
      }

      if (ch === '[') {
        let depth = 1;
        let j = i + 1;
        let inParen = false;
        while (j < scope.length && depth > 0) {
          const c = scope[j];
          if (c === '\\' && inParen) {
            j += 2;
            continue;
          }
          if (c === '(') inParen = true;
          else if (c === ')') inParen = false;
          else if (!inParen && c === '[') depth += 1;
          else if (!inParen && c === ']') depth -= 1;
          j += 1;
        }
        lastArray = scope.slice(i + 1, Math.max(i + 1, j - 1));
        lastLiteralOrHex = null;
        i = j;
        continue;
      }

      if (ch === '\'' || ch === '"') {
        if (lastLiteralOrHex !== null) {
          segments.push(`\n${lastLiteralOrHex}`);
          lastLiteralOrHex = null;
        }
        numericStack.length = 0;
        i += 1;
        continue;
      }

      const numMatch = scope.slice(i).match(/^([+-]?(?:\d+\.?\d*|\.\d+))(?=$|[\s[\]()<>/%])/);
      if (numMatch) {
        numericStack.push(Number.parseFloat(numMatch[1]));
        if (numericStack.length > 8) numericStack.shift();
        i += numMatch[1].length;
        continue;
      }

      const wordMatch = scope.slice(i).match(/^([A-Za-z*]+)(?=$|[\s[\]()<>/%])/);
      if (wordMatch) {
        const op = wordMatch[1];
        if (op === 'Tj' && lastLiteralOrHex !== null) {
          segments.push(lastLiteralOrHex);
          lastLiteralOrHex = null;
        } else if (op === 'TJ' && lastArray !== null) {
          segments.push(extractTextFromTjArray(lastArray));
          lastArray = null;
        } else if (op === 'T*') {
          segments.push('\n');
        } else if ((op === 'Td' || op === 'TD') && numericStack.length >= 2) {
          const dy = numericStack[numericStack.length - 1];
          if (Math.abs(dy) > 0.5) {
            segments.push('\n');
          } else {
            const dx = numericStack[numericStack.length - 2];
            if (Math.abs(dx) > 4) segments.push(' ');
          }
        } else if (op === 'Tm' && numericStack.length >= 6) {
          segments.push('\n');
        }
        numericStack.length = 0;
        i += op.length;
        continue;
      }

      i += 1;
    }

    if (btBlocks.length > 0) {
      segments.push('\n');
    }
  }

  return {
    text: normalizeExtractedText(segments.join('')),
    hasImages,
  };
}

function normalizeExtractedText(raw: string): string {
  return raw
    .replace(/\u0000/g, '')
    .replace(/\uFB00/g, 'ff')
    .replace(/\uFB01/g, 'fi')
    .replace(/\uFB02/g, 'fl')
    .replace(/\uFB03/g, 'ffi')
    .replace(/\uFB04/g, 'ffl')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function countPdfPages(
  structuralAndObjStmText: string,
  parsedPagesCount: number
): number {
  let rootPagesCount = 0;
  let maxPagesCount = 0;

  const dictMatches = structuralAndObjStmText.matchAll(
    /<<[\s\S]{0,1200}?\/Type\s*\/Pages\b[\s\S]{0,1200}?>>/g
  );
  for (const match of dictMatches) {
    const dict = match[0];
    const countMatch = dict.match(/\/Count\s+(\d+)/);
    if (!countMatch) continue;
    const count = Number.parseInt(countMatch[1], 10);
    if (!Number.isFinite(count) || count <= 0) continue;
    if (count > maxPagesCount) maxPagesCount = count;
    if (!/\/Parent\s+\d+\s+\d+\s+R/.test(dict) && count > rootPagesCount) {
      rootPagesCount = count;
    }
  }

  if (rootPagesCount === 0 && maxPagesCount === 0) {
    const fallbackPagesCounts = structuralAndObjStmText.matchAll(
      /\/Type\s*\/Pages\b[\s\S]{0,600}?\/Count\s+(\d+)/g
    );
    for (const match of fallbackPagesCounts) {
      const count = Number.parseInt(match[1], 10);
      if (Number.isFinite(count) && count > maxPagesCount) {
        maxPagesCount = count;
      }
    }
  }

  const uniquePageObjIds = new Set<number>();
  for (const match of structuralAndObjStmText.matchAll(
    /(\d+)\s+\d+\s+obj\b[\s\S]{0,1600}?\/Type\s*\/Page(?![A-Za-z0-9_])/g
  )) {
    uniquePageObjIds.add(Number.parseInt(match[1], 10));
  }

  const rawLeafPageCount =
    uniquePageObjIds.size > 0
      ? uniquePageObjIds.size
      : (structuralAndObjStmText.match(/\/Type\s*\/Page(?![A-Za-z0-9_])/g) ?? []).length;

  let linearizedCount = 0;
  const linMatch = structuralAndObjStmText.match(/\/Linearized\b[\s\S]{0,400}?\/N\s+(\d+)/);
  if (linMatch) {
    linearizedCount = Number.parseInt(linMatch[1], 10) || 0;
  }

  if (rootPagesCount > 0) return rootPagesCount;
  if (maxPagesCount > 0) return maxPagesCount;
  if (rawLeafPageCount > 0) return rawLeafPageCount;
  if (linearizedCount > 0) return linearizedCount;
  return Math.max(1, parsedPagesCount);
}

function parsePageObjects(structuralAndObjStmText: string): ParsedPageObject[] {
  const pageMap = new Map<number, ParsedPageObject>();
  const objRegex = /(\d+)\s+\d+\s+obj\b([\s\S]{0,3000}?)endobj/g;

  for (const match of structuralAndObjStmText.matchAll(objRegex)) {
    const objectId = Number.parseInt(match[1], 10);
    const body = match[2];
    if (!/\/Type\s*\/Page(?![A-Za-z0-9_])/.test(body)) {
      continue;
    }

    const contentIds: number[] = [];
    const arrayMatch = body.match(/\/Contents\s*\[([^\]]+)\]/);
    if (arrayMatch) {
      for (const ref of arrayMatch[1].matchAll(/(\d+)\s+\d+\s+R/g)) {
        contentIds.push(Number.parseInt(ref[1], 10));
      }
    } else {
      const singleMatch = body.match(/\/Contents\s+(\d+)\s+\d+\s+R/);
      if (singleMatch) {
        contentIds.push(Number.parseInt(singleMatch[1], 10));
      }
    }

    const hasImageResource =
      /\/XObject\b/.test(body) || /\/Subtype\s*\/Image\b/.test(body);

    pageMap.set(objectId, {
      objectId,
      contentIds,
      hasImageResource,
    });
  }

  return [...pageMap.values()];
}

function extractFallbackReadableTokens(structuralText: string): string {
  const matches = structuralText.match(/\(([^()\\]{4,})\)/g);
  if (!matches || matches.length === 0) return '';

  const cleaned = matches
    .map((m) => decodePdfLiteralString(m.slice(1, -1)).trim())
    .filter((s) => /[a-zA-ZÀ-ÿ]{3,}/.test(s))
    .join(' ');

  return normalizeExtractedText(cleaned);
}

/**
 * Extracts text, real page count, and explicit scanned/encrypted/too_large/invalid status
 * from a client-side PDF buffer.
 */
export async function extractPdfDocument(
  input: ArrayBuffer | Uint8Array
): Promise<PdfExtractionResult> {
  const bytes = toUint8Array(input);
  const warnings: string[] = [];

  if (bytes.byteLength > MAX_PDF_FILE_BYTES) {
    return {
      status: 'too_large',
      text: '',
      pageCount: 0,
      pagesWithTextCount: 0,
      imageOnlyPageCount: 0,
      imageObjectCount: 0,
      wordCount: 0,
      charCount: 0,
      alnumCharCount: 0,
      charsPerPage: 0,
      isScanned: false,
      isEncrypted: false,
      usedFlateDecompression: false,
      pages: [],
      warnings: ['pdf_too_large'],
    };
  }

  if (bytes.byteLength < 16 || findAsciiBytes(bytes, PDF_HEADER_BYTES, 0, 1024) === -1) {
    return {
      status: 'invalid',
      text: '',
      pageCount: 0,
      pagesWithTextCount: 0,
      imageOnlyPageCount: 0,
      imageObjectCount: 0,
      wordCount: 0,
      charCount: 0,
      alnumCharCount: 0,
      charsPerPage: 0,
      isScanned: false,
      isEncrypted: false,
      usedFlateDecompression: false,
      pages: [],
      warnings: ['missing_pdf_header'],
    };
  }

  const { structuralText, streams } = extractPdfObjectsAndStreams(bytes);
  const isEncrypted = /\/Encrypt\s+(?:\d+\s+\d+\s+R|<<)/.test(structuralText);

  const decodedStreamByObjId = new Map<number, { text: string; hasImages: boolean }>();
  const orderedContentStreams: Array<{ text: string; hasImages: boolean }> = [];
  const objStmTexts: string[] = [];
  let usedFlateDecompression = false;

  for (const stream of streams) {
    const filters = getStreamFilters(stream.dictText);
    if (shouldSkipStreamForText(stream.dictText, filters)) {
      continue;
    }

    let decodedBytes: Uint8Array | null = stream.data;
    if (filters.some((f) => f === 'FlateDecode' || f === 'Fl')) {
      decodedBytes = await decompressFlateBytes(stream.data);
      if (decodedBytes) {
        usedFlateDecompression = true;
      } else {
        warnings.push('flate_decompression_failed');
        continue;
      }
    } else if (filters.length > 0) {
      warnings.push(`unsupported_filter:${filters.join(',')}`);
      continue;
    }

    const decodedText = decodeWinAnsiBytes(decodedBytes);
    if (/\/Type\s*\/ObjStm\b/.test(stream.dictText)) {
      objStmTexts.push(decodedText);
      continue;
    }

    const parsed = extractTextFromContentStream(decodedText);
    if (stream.objectId !== null) {
      decodedStreamByObjId.set(stream.objectId, parsed);
    }
    if (parsed.text.length > 0 || parsed.hasImages) {
      orderedContentStreams.push(parsed);
    }
  }

  const combinedStructure =
    objStmTexts.length > 0
      ? `${structuralText}\n${objStmTexts.join('\n')}`
      : structuralText;

  const pageObjects = parsePageObjects(combinedStructure);
  const pageCount = countPdfPages(combinedStructure, orderedContentStreams.length);
  const imageXObjectCount = (combinedStructure.match(/\/Subtype\s*\/Image\b/g) ?? []).length;

  let pages: PdfPageContent[] = [];
  const mappedAllPageContents =
    pageObjects.length > 0 && pageObjects.some((p) => p.contentIds.length > 0);

  if (mappedAllPageContents) {
    pages = pageObjects.map((pageObj, index) => {
      const pageParts: string[] = [];
      let hasImages = pageObj.hasImageResource;

      for (const contentId of pageObj.contentIds) {
        const streamParsed = decodedStreamByObjId.get(contentId);
        if (streamParsed) {
          if (streamParsed.text) pageParts.push(streamParsed.text);
          if (streamParsed.hasImages) hasImages = true;
        }
      }

      const pageText = normalizeExtractedText(pageParts.join('\n'));
      return {
        pageNumber: index + 1,
        text: pageText,
        charCount: pageText.length,
        hasImages,
      };
    });
  } else if (orderedContentStreams.length > 0) {
    pages = orderedContentStreams.map((streamParsed, index) => ({
      pageNumber: index + 1,
      text: streamParsed.text,
      charCount: streamParsed.text.length,
      hasImages: streamParsed.hasImages,
    }));
  }

  const nonEmptyPages = pages.filter((p) => p.text.length > 0);
  let fullText =
    pages.length > 1 && nonEmptyPages.length > 0
      ? pages
          .map((p) => p.text.trim())
          .join('\f')
          .replace(/^\f+|\f+$/g, '')
      : (nonEmptyPages[0]?.text ?? '');

  if (fullText.length < MIN_PDF_TEXT_LENGTH && !isEncrypted && imageXObjectCount === 0) {
    const fallback = extractFallbackReadableTokens(combinedStructure);
    if (fallback.length > fullText.length) {
      fullText = fallback;
      if (pages.length === 0 && fallback.length > 0) {
        pages = [
          {
            pageNumber: 1,
            text: fallback,
            charCount: fallback.length,
            hasImages: false,
          },
        ];
      }
    }
  }

  if (fullText.length > MAX_PDF_EXTRACTED_TEXT_LENGTH) {
    fullText = fullText.slice(0, MAX_PDF_EXTRACTED_TEXT_LENGTH).trim();
    warnings.push('text_truncated');
  }

  const charCount = fullText.length;
  const alnumCharCount = countAlnumChars(fullText);
  const wordCount = countWords(fullText);
  const charsPerPage = pageCount > 0 ? Math.round(charCount / pageCount) : charCount;
  const streamImageCount = pages.filter((p) => p.hasImages).length;
  const imageObjectCount = Math.max(imageXObjectCount, streamImageCount);
  const hasImageSignals = imageObjectCount > 0;

  if (isEncrypted && charCount < MIN_PDF_TEXT_LENGTH) {
    return {
      status: 'encrypted',
      text: '',
      pageCount,
      pagesWithTextCount: 0,
      imageOnlyPageCount: 0,
      imageObjectCount,
      wordCount: 0,
      charCount: 0,
      alnumCharCount: 0,
      charsPerPage: 0,
      isScanned: false,
      isEncrypted: true,
      usedFlateDecompression,
      pages: [],
      warnings: [...warnings, 'pdf_encrypted'],
    };
  }

  const isLowDensityScanned =
    pageCount > 0 &&
    hasImageSignals &&
    alnumCharCount / pageCount < 25 &&
    charCount / pageCount < 40;

  const isScanned =
    charCount < MIN_PDF_TEXT_LENGTH ||
    alnumCharCount < MIN_PDF_ALNUM_CHARS ||
    isLowDensityScanned;

  const pagesWithTextCount = isScanned
    ? 0
    : mappedAllPageContents
      ? pages.filter((p) => p.charCount >= 20).length
      : Math.min(
          pageCount,
          Math.max(
            pages.filter((p) => p.charCount >= 20).length,
            charCount >= MIN_PDF_TEXT_LENGTH ? pageCount : 0
          )
        );

  const imageOnlyPageCount = isScanned
    ? pageCount
    : mappedAllPageContents
      ? Math.max(
          pages.filter((p) => p.charCount < 20).length,
          pageCount - pagesWithTextCount
        )
      : Math.max(0, pageCount - pagesWithTextCount);

  if (isScanned) {
    warnings.push('scanned_pdf_detected');
  } else if (imageOnlyPageCount > 0) {
    warnings.push('partial_scanned_pages');
  }

  return {
    status: isScanned ? 'scanned' : 'success',
    text: isScanned ? '' : fullText,
    pageCount,
    pagesWithTextCount,
    imageOnlyPageCount,
    imageObjectCount,
    wordCount: isScanned ? 0 : wordCount,
    charCount: isScanned ? 0 : charCount,
    alnumCharCount,
    charsPerPage: isScanned ? 0 : charsPerPage,
    isScanned,
    isEncrypted: false,
    usedFlateDecompression,
    pages,
    warnings,
  };
}
