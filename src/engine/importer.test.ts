import { describe, expect, it } from 'vitest';
import {
  buildCardsFromImportItems,
  compressImageFile,
  detectDelimiters,
  exportDeckToText,
  importDeckFromJson,
  parseQuizletText,
} from './importer';

describe('Quizlet-Grade Bulk Importer & Exporter', () => {
  it('auto-detects Quizlet tab-separated paste and resolves POS & UK/US IPA instantaneously', () => {
    const raw = [
      'ubiquitous\tphổ biến khắp nơi',
      'put off\ttrì hoãn',
      'climate change\tbiến đổi khí hậu',
      'take for granted\txem là điều hiển nhiên',
      'in terms of\txét về mặt',
    ].join('\n');

    const res = parseQuizletText(raw);
    expect(res.detectedTermDelimiter).toBe('\t');
    expect(res.detectedCardDelimiter).toBe('\n');
    expect(res.items).toHaveLength(5);

    expect(res.items[0].term).toBe('ubiquitous');
    expect(res.items[0].pos).toBe('adjective');
    expect(res.items[0].ipaUk).toBe('/juːˈbɪk.wɪ.təs/');
    expect(res.items[0].ipaUs).toBe('/juːˈbɪk.wə.təs/');

    expect(res.items[1].pos).toBe('phrasal-verb');
    expect(res.items[2].pos).toBe('noun-phrase');
    expect(res.items[3].pos).toBe('idiom');
    expect(res.items[4].pos).toBe('prepositional-phrase');
  });

  it('supports dash, colon, quoted CSV, blank-line blocks, headers, and side swapping', () => {
    const dashRes = parseQuizletText('resilient - kiên cường\nmitigate - làm giảm nhẹ');
    expect(dashRes.detectedTermDelimiter).toBe(' - ');
    expect(dashRes.items).toHaveLength(2);
    expect(dashRes.items[0].term).toBe('resilient');
    expect(dashRes.items[0].definition).toBe('kiên cường');

    const csvRaw = 'Term,Definition\n"bottleneck","nút thắt cổ chai, điểm nghẽn"\n"scalable","có thể mở rộng"';
    const csvRes = parseQuizletText(csvRaw);
    expect(csvRes.items).toHaveLength(2);
    expect(csvRes.skippedLines).toBe(1);
    expect(csvRes.items[0].definition).toBe('nút thắt cổ chai, điểm nghẽn');

    const blockRaw = 'deploy\ntriển khai hệ thống\n\niterate\nlặp lại cải tiến';
    expect(detectDelimiters(blockRaw)).toEqual({ termDelimiter: '\n', cardDelimiter: '\n\n' });
    const blockRes = parseQuizletText(blockRaw);
    expect(blockRes.items).toHaveLength(2);
    expect(blockRes.items[1].term).toBe('iterate');

    const swapped = parseQuizletText('kiên cường\tresilient', { swapSides: true });
    expect(swapped.items[0].term).toBe('resilient');
    expect(swapped.items[0].definition).toBe('kiên cường');
  });

  it('strips inline POS tags if user pasted them while respecting explicit POS', () => {
    const res = parseQuizletText('resilient (adj)\tkiên cường\ngive up [phr.v]\ttừ bỏ');
    expect(res.items[0].term).toBe('resilient');
    expect(res.items[0].pos).toBe('adjective');
    expect(res.items[0].posSource).toBe('manual');

    expect(res.items[1].term).toBe('give up');
    expect(res.items[1].pos).toBe('phrasal-verb');
  });

  it('flags duplicate terms in the same paste with a clear Vietnamese warning', () => {
    const raw = [
      'Resilient\tkiên cường',
      'ubiquitous\tphổ biến khắp nơi',
      'resilient (adj)\tphục hồi nhanh',
      '  UBIQUITOUS  \tcó mặt khắp nơi',
    ].join('\n');

    const res = parseQuizletText(raw);
    expect(res.items).toHaveLength(4);
    expect(res.items[0].warning).toBeUndefined();
    expect(res.items[1].warning).toBeUndefined();
    expect(res.items[2].warning).toBe('Từ bị trùng lặp trong danh sách dán');
    expect(res.items[3].warning).toBe('Từ bị trùng lặp trong danh sách dán');
  });

  it('builds VocabCards and round-trips TSV, CSV, and JSON exports cleanly', () => {
    const parsed = parseQuizletText('ubiquitous\tphổ biến khắp nơi\nput off\ttrì hoãn');
    const cards = buildCardsFromImportItems(parsed.items, 'deck-demo', 1_700_000_000_000);
    expect(cards).toHaveLength(2);
    expect(cards[0].deckId).toBe('deck-demo');
    expect(cards[0].fsrs.state).toBe('new');

    const tsv = exportDeckToText(cards, 'tsv');
    expect(tsv).toContain('ubiquitous\tphổ biến khắp nơi');
    expect(parseQuizletText(tsv).items).toHaveLength(2);

    const csv = exportDeckToText(cards, 'csv');
    expect(csv.startsWith('term,definition,pos,ipaUk,ipaUs,example')).toBe(true);

    const json = exportDeckToText(cards, 'json', {
      id: 'deck-demo',
      title: 'Demo Deck',
      description: 'Test',
      tags: ['IELTS'],
      createdAt: 1,
      updatedAt: 1,
    });
    const reimported = importDeckFromJson(json);
    expect(reimported.deck?.title).toBe('Demo Deck');
    expect(reimported.cards).toHaveLength(2);
    expect(reimported.cards[0].ipaUk).toBe('/juːˈbɪk.wɪ.təs/');
  });

  it('preserves SVG files cleanly in compressImageFile', async () => {
    const svgBlob = new Blob(['<svg xmlns="http://www.w3.org/2000/svg"></svg>'], {
      type: 'image/svg+xml',
    });
    const url = await compressImageFile(svgBlob);
    expect(url.startsWith('data:image/svg+xml')).toBe(true);
  });
});
