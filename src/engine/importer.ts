import { createEmptyFsrsState } from './fsrs';
import { getInstantEnrichment } from './ipaAudio';
import { detectPos } from './posDetector';
import type {
  Deck,
  IpaSource,
  LexiFolioBackup,
  PosCategory,
  PosConfidence,
  PosSource,
  VocabCard,
} from '../types/vocab';

export type TermDelimiterPreset = 'auto' | '\t' | ' - ' | ' : ' | ' | ' | ',' | ';' | 'custom';
export type CardDelimiterPreset = 'auto' | '\n' | '\n\n' | ';' | 'custom';

export interface ParseImportOptions {
  termDelimiter?: TermDelimiterPreset;
  customTermDelimiter?: string;
  cardDelimiter?: CardDelimiterPreset;
  customCardDelimiter?: string;
  swapSides?: boolean;
}

export interface ParsedImportItem {
  tempId: string;
  rawLine: string;
  term: string;
  definition: string;
  example?: string;
  pos: PosCategory;
  posConfidence: PosConfidence;
  posSource: PosSource;
  ipaUk: string;
  ipaUs: string;
  ipaSource: IpaSource;
  imageDataUrl?: string;
  warning?: string;
}

export interface ParsedImportResult {
  items: ParsedImportItem[];
  detectedTermDelimiter: string;
  detectedCardDelimiter: string;
  skippedLines: number;
}

export interface DetectedDelimiters {
  termDelimiter: string;
  cardDelimiter: string;
}

const CANDIDATE_TERM_DELIMITERS = ['\t', ' - ', ' — ', ' – ', ' : ', ' | ', ';', ','];

function unquoteCsvCell(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replace(/""/g, '"').trim();
  }
  return trimmed;
}

function splitDelimitedRow(line: string, delimiter: string): string[] {
  // Handle RFC-style quoted CSV/TSV cells cleanly
  if (delimiter === ',' || delimiter === '\t' || delimiter === ';') {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (!inQuotes && ch === delimiter) {
        cells.push(unquoteCsvCell(current));
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(unquoteCsvCell(current));
    return cells;
  }

  // Multi-character delimiters like ' - ', ' : ', ' | '
  const idx = line.indexOf(delimiter);
  if (idx === -1) return [line.trim()];
  const first = line.slice(0, idx).trim();
  const rest = line.slice(idx + delimiter.length).trim();
  // Check if there's an optional third column (example sentence) using the same delimiter
  const secondIdx = rest.indexOf(delimiter);
  if (secondIdx !== -1 && delimiter !== ',' && delimiter !== ';') {
    return [
      first,
      rest.slice(0, secondIdx).trim(),
      rest.slice(secondIdx + delimiter.length).trim(),
    ];
  }
  return [first, rest];
}

/**
 * Automatically detects the most likely card and term-definition delimiters
 * from pasted Quizlet, Excel, Google Sheets, CSV, or plain-text vocabulary lists.
 */
export function detectDelimiters(raw: string): DetectedDelimiters {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) {
    return { termDelimiter: '\t', cardDelimiter: '\n' };
  }

  // Detect double-newline separated blocks only when blocks have multiple non-empty lines
  const doubleBlocks = normalized.split(/\n{2,}/).filter((b) => b.trim().length > 0);
  const singleLines = normalized.split('\n').filter((l) => l.trim().length > 0);

  let cardDelimiter = '\n';
  if (
    doubleBlocks.length >= 2 &&
    doubleBlocks.every((b) => b.split('\n').filter((x) => x.trim()).length === 2) &&
    !singleLines.some((l) => l.includes('\t'))
  ) {
    // Classic 2-line alternating blocks separated by blank line
    return { termDelimiter: '\n', cardDelimiter: '\n\n' };
  }

  let bestDelimiter = '\t';
  let bestScore = -1;

  for (const delim of CANDIDATE_TERM_DELIMITERS) {
    let matchedLines = 0;
    for (const line of singleLines) {
      if (line.includes(delim)) {
        const parts = splitDelimitedRow(line, delim);
        if (parts.length >= 2 && parts[0].trim() && parts[1].trim()) {
          matchedLines++;
        }
      }
    }
    const coverage = singleLines.length > 0 ? matchedLines / singleLines.length : 0;
    // Slight preference for explicit structural delimiters (Tab > ' - ' > ' : ' > '|' > ';' > ',')
    const priorityBoost =
      delim === '\t'
        ? 0.25
        : delim === ' - ' || delim === ' — ' || delim === ' – '
          ? 0.18
          : delim === ' : ' || delim === ' | '
            ? 0.14
            : delim === ';'
              ? 0.06
              : 0;
    const score = matchedLines > 0 ? coverage + priorityBoost : -1;
    if (score > bestScore) {
      bestScore = score;
      bestDelimiter = delim;
    }
  }

  // Fallback for tight "word: meaning" or "word-meaning" without leading space
  if (bestScore < 0) {
    if (singleLines.some((l) => /^[^:]+:\s+.+/.test(l))) {
      bestDelimiter = ':';
    } else if (singleLines.some((l) => /^[^-]+-\s+.+/.test(l))) {
      bestDelimiter = '-';
    }
  }

  return { termDelimiter: bestDelimiter, cardDelimiter };
}

/**
 * Parses pasted Quizlet / TSV / CSV / plain-text vocabulary lists into instant preview items
 * complete with automatic POS & phrase classification and immediate UK/US IPA previews.
 */
export function parseQuizletText(
  raw: string,
  options: ParseImportOptions = {},
): ParsedImportResult {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (!normalized.trim()) {
    return {
      items: [],
      detectedTermDelimiter: '\t',
      detectedCardDelimiter: '\n',
      skippedLines: 0,
    };
  }

  const auto = detectDelimiters(normalized);

  const cardDelimiter =
    !options.cardDelimiter || options.cardDelimiter === 'auto'
      ? auto.cardDelimiter
      : options.cardDelimiter === 'custom'
        ? options.customCardDelimiter || '\n'
        : options.cardDelimiter;

  const termDelimiter =
    !options.termDelimiter || options.termDelimiter === 'auto'
      ? auto.termDelimiter
      : options.termDelimiter === 'custom'
        ? options.customTermDelimiter || '\t'
        : options.termDelimiter;

  const rawEntries =
    cardDelimiter === '\n\n'
      ? normalized.split(/\n{2,}/)
      : normalized.split(cardDelimiter);

  const items: ParsedImportItem[] = [];
  const seenTerms = new Set<string>();
  let skippedLines = 0;

  for (let idx = 0; idx < rawEntries.length; idx++) {
    const rawLine = rawEntries[idx].trim();
    if (!rawLine) continue;

    // Skip obvious CSV/TSV header row
    if (
      idx === 0 &&
      /^(term|word|english|từ vựng|từ)[\t,;|:-]\s*(definition|meaning|vietnamese|nghĩa)/i.test(
        rawLine,
      )
    ) {
      skippedLines++;
      continue;
    }

    let parts: string[];
    if (termDelimiter === '\n') {
      parts = rawLine.split('\n').map((s) => s.trim()).filter(Boolean);
    } else {
      parts = splitDelimitedRow(rawLine, termDelimiter);
      // Graceful per-line fallback when a user mixes " - " and ":" or Tab
      if (parts.length < 2 && (!options.termDelimiter || options.termDelimiter === 'auto')) {
        for (const fallbackDelim of ['\t', ' - ', ' — ', ' : ', ' | ', ': ', ';']) {
          if (rawLine.includes(fallbackDelim)) {
            const candidate = splitDelimitedRow(rawLine, fallbackDelim);
            if (candidate.length >= 2 && candidate[0] && candidate[1]) {
              parts = candidate;
              break;
            }
          }
        }
      }
    }

    if (parts.length < 2) {
      skippedLines++;
      continue;
    }

    const sideA = parts[0]?.trim() ?? '';
    const sideB = parts[1]?.trim() ?? '';
    const rawTerm = options.swapSides ? sideB : sideA;
    const rawDefinition = options.swapSides ? sideA : sideB;
    const rawExample = parts[2]?.trim() || undefined;

    if (!rawTerm || !rawDefinition) {
      skippedLines++;
      continue;
    }

    const posRes = detectPos(rawTerm, rawDefinition);
    const enriched = getInstantEnrichment(rawTerm, rawDefinition);
    const normTermKey = posRes.cleanTerm
      .toLowerCase()
      .replace(/[’‘`]/g, "'")
      .replace(/\s+/g, ' ')
      .trim();
    const isDuplicate = seenTerms.has(normTermKey);
    seenTerms.add(normTermKey);

    items.push({
      tempId: `import-${idx}-${posRes.cleanTerm.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      rawLine,
      term: posRes.cleanTerm,
      definition: rawDefinition,
      example: rawExample || enriched.example,
      pos: posRes.explicitMarker ? posRes.pos : enriched.pos,
      posConfidence: posRes.explicitMarker ? 'high' : enriched.posConfidence,
      posSource: posRes.explicitMarker ? 'manual' : 'auto',
      ipaUk: enriched.ipaUk,
      ipaUs: enriched.ipaUs,
      ipaSource: enriched.ipaSource,
      warning: isDuplicate ? 'Từ bị trùng lặp trong danh sách dán' : undefined,
    });
  }

  return {
    items,
    detectedTermDelimiter: termDelimiter,
    detectedCardDelimiter: cardDelimiter,
    skippedLines,
  };
}

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Converts reviewed/edited import preview items into full `VocabCard[]` ready for storage.
 */
export function buildCardsFromImportItems(
  items: ParsedImportItem[],
  deckId: string,
  now: number = Date.now(),
): VocabCard[] {
  return items
    .filter((item) => item.term.trim() && item.definition.trim())
    .map((item, idx) => ({
      id: generateId('card'),
      deckId,
      term: item.term.trim(),
      definition: item.definition.trim(),
      ipaUk: item.ipaUk.trim(),
      ipaUs: item.ipaUs.trim(),
      ipaSource: item.ipaSource,
      pos: item.pos,
      posConfidence: item.posConfidence,
      posSource: item.posSource,
      example: item.example?.trim() || undefined,
      imageDataUrl: item.imageDataUrl,
      starred: false,
      fsrs: createEmptyFsrsState(now + idx),
      createdAt: now + idx,
      updatedAt: now + idx,
    }));
}

function escapeCsvField(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Exports deck cards into TSV (Quizlet-compatible), CSV, or rich JSON format.
 */
export function exportDeckToText(
  cards: VocabCard[],
  format: 'tsv' | 'csv' | 'json',
  deck?: Deck,
): string {
  if (format === 'json') {
    return JSON.stringify(
      {
        format: 'lexifolio-deck-v1',
        exportedAt: Date.now(),
        deck: deck
          ? {
              title: deck.title,
              description: deck.description,
              tags: deck.tags,
            }
          : undefined,
        cards: cards.map((c) => ({
          term: c.term,
          definition: c.definition,
          ipaUk: c.ipaUk,
          ipaUs: c.ipaUs,
          audioUkUrl: c.audioUkUrl,
          audioUsUrl: c.audioUsUrl,
          ipaSource: c.ipaSource,
          pos: c.pos,
          posConfidence: c.posConfidence,
          posSource: c.posSource,
          example: c.example,
          note: c.note,
          imageDataUrl: c.imageDataUrl,
          starred: c.starred,
        })),
      },
      null,
      2,
    );
  }

  if (format === 'csv') {
    const header = 'term,definition,pos,ipaUk,ipaUs,example';
    const rows = cards.map((c) =>
      [
        escapeCsvField(c.term),
        escapeCsvField(c.definition),
        escapeCsvField(c.pos),
        escapeCsvField(c.ipaUk),
        escapeCsvField(c.ipaUs),
        escapeCsvField(c.example ?? ''),
      ].join(','),
    );
    return [header, ...rows].join('\n');
  }

  // TSV — directly pasteable back into Quizlet
  return cards
    .map((c) => `${c.term.replace(/\t/g, ' ')}\t${c.definition.replace(/\t/g, ' ')}`)
    .join('\n');
}

export interface ImportedJsonDeck {
  deck?: Partial<Deck>;
  cards: ParsedImportItem[];
  fullBackup?: LexiFolioBackup;
}

/**
 * Parses a JSON string exported by LexiFolio (either single deck or full backup).
 */
export function importDeckFromJson(jsonText: string): ImportedJsonDeck {
  const parsed = JSON.parse(jsonText) as Record<string, unknown>;

  if (
    parsed &&
    typeof parsed === 'object' &&
    Array.isArray(parsed.decks) &&
    Array.isArray(parsed.cards) &&
    parsed.settings
  ) {
    const backup = parsed as unknown as LexiFolioBackup;
    return {
      fullBackup: backup,
      cards: backup.cards.map((c, idx) => ({
        tempId: `json-${idx}`,
        rawLine: `${c.term}\t${c.definition}`,
        term: c.term,
        definition: c.definition,
        example: c.example,
        pos: c.pos,
        posConfidence: c.posConfidence,
        posSource: c.posSource,
        ipaUk: c.ipaUk,
        ipaUs: c.ipaUs,
        ipaSource: c.ipaSource,
        imageDataUrl: c.imageDataUrl,
      })),
    };
  }

  const rawCards = Array.isArray(parsed.cards)
    ? parsed.cards
    : Array.isArray(parsed)
      ? parsed
      : [];

  const items: ParsedImportItem[] = [];
  for (let i = 0; i < rawCards.length; i++) {
    const entry = rawCards[i] as Record<string, unknown>;
    const term = typeof entry.term === 'string' ? entry.term.trim() : '';
    const definition = typeof entry.definition === 'string' ? entry.definition.trim() : '';
    if (!term || !definition) continue;

    const fallback = getInstantEnrichment(term, definition);
    items.push({
      tempId: `json-${i}`,
      rawLine: `${term}\t${definition}`,
      term: fallback.term,
      definition,
      example: typeof entry.example === 'string' ? entry.example : fallback.example,
      pos: (typeof entry.pos === 'string' ? entry.pos : fallback.pos) as PosCategory,
      posConfidence: (typeof entry.posConfidence === 'string'
        ? entry.posConfidence
        : fallback.posConfidence) as PosConfidence,
      posSource: (typeof entry.posSource === 'string' ? entry.posSource : 'auto') as PosSource,
      ipaUk: typeof entry.ipaUk === 'string' && entry.ipaUk ? entry.ipaUk : fallback.ipaUk,
      ipaUs: typeof entry.ipaUs === 'string' && entry.ipaUs ? entry.ipaUs : fallback.ipaUs,
      ipaSource: (typeof entry.ipaSource === 'string'
        ? entry.ipaSource
        : fallback.ipaSource) as IpaSource,
      imageDataUrl: typeof entry.imageDataUrl === 'string' ? entry.imageDataUrl : undefined,
    });
  }

  const deck =
    parsed.deck && typeof parsed.deck === 'object'
      ? (parsed.deck as Partial<Deck>)
      : undefined;

  return { deck, cards: items };
}

/**
 * Compresses an uploaded or pasted image File/Blob to a lightweight data URL
 * (max width 640px, JPEG/WebP quality 0.82) for responsive Dual Coding storage.
 */
export async function compressImageFile(
  file: File | Blob,
  maxWidth: number = 640,
  quality: number = 0.82,
): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Không thể đọc tệp hình ảnh.'));
    reader.readAsDataURL(file);
  });

  // Preserve lightweight SVGs without rasterization
  if (file.type === 'image/svg+xml' || dataUrl.startsWith('data:image/svg+xml')) {
    return dataUrl;
  }

  // Fallback in headless/jsdom environments where canvas/image decoding is unavailable
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return dataUrl;
  }

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const ratio = img.width > maxWidth ? maxWidth / img.width : 1;
        const targetW = Math.max(1, Math.round(img.width * ratio));
        const targetH = Math.max(1, Math.round(img.height * ratio));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve(compressed && compressed.length < dataUrl.length ? compressed : dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
