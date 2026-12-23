import { describe, expect, it } from 'vitest';
import { detectPos, stripInlinePosMarker } from './posDetector';

describe('Automatic POS & Phrase Detector', () => {
  it('strips optional inline POS markers cleanly and preserves explicit POS', () => {
    expect(stripInlinePosMarker('resilient (adj)')).toEqual({
      cleanTerm: 'resilient',
      explicitPos: 'adjective',
      rawMarker: 'adj',
    });

    expect(stripInlinePosMarker('give up [phr.v]')).toEqual({
      cleanTerm: 'give up',
      explicitPos: 'phrasal-verb',
      rawMarker: 'phr.v',
    });

    expect(stripInlinePosMarker('(n.) accomplishment')).toEqual({
      cleanTerm: 'accomplishment',
      explicitPos: 'noun',
      rawMarker: 'n.',
    });

    expect(stripInlinePosMarker('break the ice (idiom)')).toEqual({
      cleanTerm: 'break the ice',
      explicitPos: 'idiom',
      rawMarker: 'idiom',
    });

    const detected = detectPos('mitigate (v.)', 'làm giảm nhẹ');
    expect(detected.cleanTerm).toBe('mitigate');
    expect(detected.pos).toBe('verb');
    expect(detected.explicitMarker).toBe(true);
    expect(detected.confidence).toBe('high');
  });

  it('auto-detects single-word POS accurately WITHOUT any user markers', () => {
    expect(detectPos('ubiquitous', 'phổ biến khắp nơi').pos).toBe('adjective');
    expect(detectPos('resilient', 'kiên cường').pos).toBe('adjective');
    expect(detectPos('mitigate', 'làm giảm nhẹ').pos).toBe('verb');
    expect(detectPos('deploy', 'triển khai').pos).toBe('verb');
    expect(detectPos('bottleneck', 'nút thắt cổ chai').pos).toBe('noun');
    expect(detectPos('consequently', 'do đó').pos).toBe('adverb');
    expect(detectPos('despite', 'mặc dù').pos).toBe('preposition');
    expect(detectPos('although', 'mặc dù').pos).toBe('conjunction');
  });

  it('auto-detects multi-word phrasal verbs, idioms, noun/verb/prepositional phrases WITHOUT markers', () => {
    expect(detectPos('put off', 'trì hoãn').pos).toBe('phrasal-verb');
    expect(detectPos('figure out', 'tìm ra cách giải quyết').pos).toBe('phrasal-verb');
    expect(detectPos('come up with', 'nghĩ ra ý tưởng').pos).toBe('phrasal-verb');
    expect(detectPos('look forward to', 'mong chờ').pos).toBe('phrasal-verb');
    expect(detectPos('back out of', 'rút lui khỏi thỏa thuận').pos).toBe('phrasal-verb');
    expect(detectPos('let sb down', 'làm ai đó thất vọng').pos).toBe('phrasal-verb');
    expect(detectPos('put sth off', 'trì hoãn việc gì đó').pos).toBe('phrasal-verb');

    expect(detectPos('climate change', 'biến đổi khí hậu').pos).toBe('noun-phrase');
    expect(detectPos('cognitive load', 'tải lượng nhận thức').pos).toBe('noun-phrase');
    expect(detectPos('artificial intelligence', 'trí tuệ nhân tạo').pos).toBe('noun-phrase');
    expect(detectPos('solar panel', 'tấm pin mặt trời').pos).toBe('noun-phrase');

    expect(detectPos('take for granted', 'xem là điều hiển nhiên').pos).toBe('idiom');
    expect(detectPos('break the ice', 'phá vỡ không khí ngại ngùng').pos).toBe('idiom');
    expect(detectPos('once in a blue moon', 'hiếm khi xảy ra').pos).toBe('idiom');
    expect(detectPos('bite the bullet', 'cắn răng chịu đựng').pos).toBe('idiom');

    expect(detectPos('in terms of', 'xét về mặt').pos).toBe('prepositional-phrase');
    expect(detectPos('on behalf of', 'thay mặt cho').pos).toBe('prepositional-phrase');
    expect(detectPos('under strict conditions', 'trong điều kiện nghiêm ngặt').pos).toBe(
      'prepositional-phrase',
    );

    expect(detectPos('meet a deadline', 'hoàn thành đúng hạn').pos).toBe('verb-phrase');
    expect(detectPos('make a decision', 'đưa ra quyết định').pos).toBe('verb-phrase');
    expect(detectPos('raise awareness', 'nâng cao nhận thức').pos).toBe('verb-phrase');
  });

  it('handles English morphological suffix exceptions and Vietnamese definition clues for unseen words', () => {
    expect(detectPos('friendly').pos).toBe('adjective');
    expect(detectPos('accurate').pos).toBe('adjective');
    expect(detectPos('modernize').pos).toBe('verb');
    expect(detectPos('harmonious').pos).toBe('adjective');
    expect(detectPos('modernization').pos).toBe('noun');
    expect(detectPos('effortlessly').pos).toBe('adverb');

    // Unseen root word disambiguated by Vietnamese meaning
    const glorp = detectPos('glorp', 'sự phát sáng kỳ lạ');
    expect(glorp.pos).toBe('noun');
    expect(glorp.confidence).toBe('medium');
    expect(detectPos('blorf', 'làm sạch bề mặt nhanh chóng').pos).toBe('verb');
    expect(detectPos('plim', 'thuộc về thiên văn học').pos).toBe('adjective');
    expect(detectPos('zint', 'một cách nhẹ nhàng').pos).toBe('adverb');

    // API POS list disambiguated by Vietnamese definition
    expect(detectPos('conduct', 'thực hiện nghiên cứu', ['noun', 'verb']).pos).toBe('verb');
    expect(detectPos('conduct', 'sự ứng xử', ['verb', 'noun']).pos).toBe('noun');
  });
});
