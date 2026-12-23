import { lookupOfflineLexicon } from '../data/offlineLexicon';
import type { PosCategory, PosConfidence } from '../types/vocab';

export interface StrippedTermResult {
  cleanTerm: string;
  explicitPos: PosCategory | null;
  rawMarker: string | null;
}

export interface PosDetectionResult {
  pos: PosCategory;
  confidence: PosConfidence;
  reason: string;
  cleanTerm: string;
  explicitMarker: boolean;
}

const MARKER_TO_POS: Record<string, PosCategory> = {
  n: 'noun',
  noun: 'noun',
  dt: 'noun',
  'danh từ': 'noun',
  'danh tu': 'noun',
  v: 'verb',
  verb: 'verb',
  vt: 'verb',
  vi: 'verb',
  đt: 'verb',
  'động từ': 'verb',
  'dong tu': 'verb',
  adj: 'adjective',
  a: 'adjective',
  adjective: 'adjective',
  tt: 'adjective',
  'tính từ': 'adjective',
  'tinh tu': 'adjective',
  adv: 'adverb',
  adverb: 'adverb',
  trt: 'adverb',
  'trạng từ': 'adverb',
  'trang tu': 'adverb',
  'phr.v': 'phrasal-verb',
  'phr v': 'phrasal-verb',
  phrv: 'phrasal-verb',
  pv: 'phrasal-verb',
  'phrasal verb': 'phrasal-verb',
  'cụm động từ': 'phrasal-verb',
  'cum dong tu': 'phrasal-verb',
  'cụm đt': 'phrasal-verb',
  'n.p': 'noun-phrase',
  'n.phr': 'noun-phrase',
  np: 'noun-phrase',
  'noun phrase': 'noun-phrase',
  'cụm danh từ': 'noun-phrase',
  'cum danh tu': 'noun-phrase',
  'v.p': 'verb-phrase',
  'v.phr': 'verb-phrase',
  vp: 'verb-phrase',
  'verb phrase': 'verb-phrase',
  collocation: 'verb-phrase',
  colloc: 'verb-phrase',
  'prep.phr': 'prepositional-phrase',
  'prep phr': 'prepositional-phrase',
  'prep.p': 'prepositional-phrase',
  'prepositional phrase': 'prepositional-phrase',
  'cụm giới từ': 'prepositional-phrase',
  'cum gioi tu': 'prepositional-phrase',
  idm: 'idiom',
  idiom: 'idiom',
  'thành ngữ': 'idiom',
  'thanh ngu': 'idiom',
  prep: 'preposition',
  preposition: 'preposition',
  'giới từ': 'preposition',
  conj: 'conjunction',
  conjunction: 'conjunction',
  'liên từ': 'conjunction',
  interj: 'interjection',
  int: 'interjection',
  interjection: 'interjection',
  'thán từ': 'interjection',
  pron: 'pronoun',
  pronoun: 'pronoun',
  'đại từ': 'pronoun',
};

function parseMarkerToken(raw: string): PosCategory | null {
  const normalized = raw
    .trim()
    .toLowerCase()
    .replace(/\.+$/g, '')
    .replace(/\s+/g, ' ');
  if (MARKER_TO_POS[normalized]) return MARKER_TO_POS[normalized];
  // Handle compound markers like "v/n" or "n, v" by using the primary tag first
  const primary = normalized.split(/[/,;]/)[0]?.trim().replace(/\.+$/g, '');
  if (primary && MARKER_TO_POS[primary]) return MARKER_TO_POS[primary];
  return null;
}

/**
 * Extracts optional inline POS markers such as `resilient (adj)`, `give up [phr.v]`,
 * or `(n.) accomplishment`, returning the clean term and parsed PosCategory if present.
 */
export function stripInlinePosMarker(rawTerm: string): StrippedTermResult {
  const trimmed = rawTerm.trim();
  if (!trimmed) {
    return { cleanTerm: '', explicitPos: null, rawMarker: null };
  }

  // Trailing marker: "resilient (adj.)" or "give up [phr.v]"
  const trailingMatch = trimmed.match(/^(.*?)\s*[([]([^()[\]]{1,24})[)\]]\s*$/);
  if (trailingMatch) {
    const candidateTerm = trailingMatch[1].trim();
    const candidateMarker = trailingMatch[2].trim();
    const parsed = parseMarkerToken(candidateMarker);
    if (parsed && candidateTerm.length > 0) {
      return {
        cleanTerm: candidateTerm,
        explicitPos: parsed,
        rawMarker: candidateMarker,
      };
    }
  }

  // Leading marker: "(n.) accomplishment" or "[phr.v] put off"
  const leadingMatch = trimmed.match(/^[([]([^()[\]]{1,24})[)\]]\s+(.+)$/);
  if (leadingMatch) {
    const candidateMarker = leadingMatch[1].trim();
    const candidateTerm = leadingMatch[2].trim();
    const parsed = parseMarkerToken(candidateMarker);
    if (parsed && candidateTerm.length > 0) {
      return {
        cleanTerm: candidateTerm,
        explicitPos: parsed,
        rawMarker: candidateMarker,
      };
    }
  }

  return { cleanTerm: trimmed, explicitPos: null, rawMarker: null };
}

const KNOWN_IDIOMS = new Set([
  'take for granted',
  'piece of cake',
  'a piece of cake',
  'break the ice',
  'break a leg',
  'once in a blue moon',
  'bite the bullet',
  'under the weather',
  'hit the nail on the head',
  'cost an arm and a leg',
  'burn the midnight oil',
  'cut corners',
  'get out of hand',
  'on the same page',
  'a blessing in disguise',
  'blessing in disguise',
  'beat around the bush',
  'spill the beans',
  'call it a day',
  'miss the boat',
  'by and large',
  'far and wide',
  'in the long run',
  'out of the blue',
  'rule of thumb',
  'the ball is in your court',
  'add insult to injury',
  'back to the drawing board',
  'barking up the wrong tree',
  'better late than never',
  'cut somebody some slack',
  'easy does it',
  'every cloud has a silver lining',
  'hang in there',
  'hit the sack',
  'it is not rocket science',
  'kill two birds with one stone',
  'let the cat out of the bag',
  'make a long story short',
  'no pain no gain',
  'pull yourself together',
  'so far so good',
  'speak of the devil',
  'the best of both worlds',
  'time flies',
  'wrap your head around',
  'think outside the box',
  'read between the lines',
  'at the drop of a hat',
  'burn bridges',
  'jump on the bandwagon',
  'learn the ropes',
  'see eye to eye',
  'sit on the fence',
  'throw in the towel',
]);

const KNOWN_PREPOSITIONAL_PHRASES = new Set([
  'in terms of',
  'on behalf of',
  'in charge of',
  'at the expense of',
  'by means of',
  'in spite of',
  'in addition to',
  'with regard to',
  'in regard to',
  'with respect to',
  'on the verge of',
  'for the sake of',
  'in accordance with',
  'in compliance with',
  'in contrast to',
  'in contrast',
  'in favor of',
  'in favour of',
  'in light of',
  'in place of',
  'in response to',
  'in line with',
  'in person',
  'on account of',
  'on top of',
  'on display',
  'at stake',
  'at random',
  'at first sight',
  'at ease',
  'at risk',
  'at length',
  'at large',
  'at your convenience',
  'at no extra charge',
  'by chance',
  'by accident',
  'by heart',
  'by far',
  'by nature',
  'behind schedule',
  'for good',
  'for instance',
  'for example',
  'in advance',
  'in vain',
  'in brief',
  'in detail',
  'in general',
  'in particular',
  'in practice',
  'in theory',
  'in effect',
  'in essence',
  'in fact',
  'in progress',
  'on purpose',
  'on average',
  'on time',
  'on schedule',
  'on balance',
  'under pressure',
  'under control',
  'under construction',
  'under maintenance',
  'out of date',
  'out of order',
  'out of stock',
  'out of touch',
  'until further notice',
  'regardless of',
  'instead of',
  'apart from',
  'except for',
  'thanks to',
  'ahead of',
  'ahead of time',
  'prior to',
  'contrary to',
  'pursuant to',
  'subject to',
  'owing to',
  'due to',
  'because of',
  'as of',
  'according to',
  'as a result of',
  'as a consequence of',
]);

const KNOWN_MULTIWORD_CONJUNCTIONS = new Set([
  'even though',
  'even if',
  'provided that',
  'providing that',
  'as long as',
  'so long as',
  'in case',
  'only if',
  'as soon as',
  'by the time',
  'so that',
  'in order that',
  'now that',
  'not only ... but also',
  'either ... or',
  'neither ... nor',
  'both ... and',
]);

const PREPOSITION_STARTERS = new Set([
  'in',
  'on',
  'at',
  'by',
  'for',
  'from',
  'with',
  'without',
  'under',
  'over',
  'into',
  'onto',
  'through',
  'throughout',
  'beyond',
  'despite',
  'within',
  'toward',
  'towards',
  'between',
  'among',
  'against',
  'beside',
  'besides',
  'beneath',
  'upon',
  'regarding',
  'concerning',
]);

const PHRASAL_PARTICLES = new Set([
  'up',
  'down',
  'out',
  'off',
  'in',
  'on',
  'away',
  'back',
  'over',
  'through',
  'around',
  'about',
  'along',
  'apart',
  'aside',
  'forth',
  'forward',
  'together',
  'across',
  'into',
  'after',
  'for',
  'with',
  'against',
  'upon',
  'by',
  'from',
  'to',
  'of',
]);

const COMMON_PHRASAL_VERBS_BASE = new Set([
  'act', 'add', 'ask', 'back', 'bear', 'blow', 'branch', 'break', 'bring', 'brush',
  'build', 'burn', 'call', 'calm', 'care', 'carry', 'catch', 'check', 'cheer', 'chip',
  'clean', 'clear', 'close', 'come', 'comply', 'cope', 'count', 'cross', 'cut', 'deal',
  'depend', 'derive', 'die', 'dig', 'do', 'drag', 'draw', 'dress', 'drift', 'drop',
  'eat', 'end', 'engage', 'face', 'fall', 'fend', 'figure', 'fill', 'find', 'focus',
  'follow', 'get', 'give', 'go', 'grow', 'hand', 'hang', 'head', 'hold', 'iron',
  'join', 'jot', 'keep', 'kick', 'knock', 'lay', 'lead', 'lean', 'leave', 'let',
  'line', 'live', 'log', 'look', 'make', 'map', 'mix', 'move', 'narrow', 'opt',
  'pass', 'pay', 'phase', 'pick', 'play', 'plug', 'point', 'pull', 'push', 'put',
  'reach', 'read', 'refer', 'rely', 'result', 'roll', 'rule', 'run', 'scale', 'see',
  'send', 'set', 'settle', 'show', 'shut', 'sign', 'single', 'sit', 'slow', 'sort',
  'spark', 'speak', 'speed', 'spell', 'split', 'stand', 'start', 'stay', 'stem', 'step',
  'stick', 'stop', 'sum', 'switch', 'take', 'talk', 'tear', 'think', 'throw', 'tie',
  'touch', 'track', 'try', 'turn', 'use', 'wait', 'wake', 'walk', 'ward', 'warm',
  'wash', 'watch', 'wear', 'weed', 'wind', 'wipe', 'work', 'wrap', 'write', 'zero',
  'abstain', 'account', 'adhere', 'apologize', 'approve', 'belong', 'benefit', 'consist',
  'contribute', 'insist', 'invest', 'object', 'participate', 'recover', 'refrain',
  'specialize', 'succeed', 'suffer',
]);

const COLLOCATION_VERBS = new Set([
  'make', 'take', 'do', 'have', 'give', 'pay', 'keep', 'get', 'set', 'hold',
  'draw', 'reach', 'meet', 'raise', 'play', 'bear', 'cast', 'gain', 'lose', 'pose',
  'strike', 'exert', 'foster', 'bridge', 'curb', 'tackle', 'address', 'launch', 'conduct',
  'implement', 'deliver', 'achieve', 'attain', 'pursue', 'undergo', 'yield', 'spark',
  'trigger', 'boost', 'cut', 'build', 'form', 'break', 'catch', 'save', 'spend', 'waste',
  'run', 'drive', 'open', 'close', 'solve', 'create', 'develop', 'maintain', 'ensure',
  'enhance', 'reduce', 'increase', 'improve', 'promote', 'support', 'provide', 'offer',
  'express', 'share', 'follow', 'accept', 'reject', 'avoid', 'prevent', 'cause', 'bring',
  'change', 'turn', 'move', 'put', 'leave', 'feel', 'find', 'show', 'use', 'learn',
  'study', 'read', 'write', 'speak', 'listen', 'work', 'mitigate', 'alleviate', 'boost',
  'manage', 'handle', 'overcome', 'face', 'earn', 'win', 'seek', 'adopt', 'apply',
]);

const SINGLE_PREPOSITIONS = new Set([
  'about', 'above', 'across', 'after', 'against', 'along', 'amid', 'among', 'around',
  'as', 'at', 'before', 'behind', 'below', 'beneath', 'beside', 'besides', 'between',
  'beyond', 'by', 'concerning', 'despite', 'during', 'except', 'for', 'from', 'in',
  'inside', 'into', 'like', 'near', 'notwithstanding', 'of', 'off', 'on', 'onto',
  'opposite', 'outside', 'over', 'per', 'regarding', 'since', 'through', 'throughout',
  'till', 'to', 'toward', 'towards', 'under', 'underneath', 'unlike', 'until', 'unto',
  'upon', 'versus', 'via', 'with', 'within', 'without',
]);

const SINGLE_CONJUNCTIONS = new Set([
  'and', 'or', 'but', 'nor', 'so', 'yet', 'although', 'though', 'whereas', 'while',
  'because', 'since', 'unless', 'until', 'whenever', 'wherever', 'whether', 'if',
  'provided', 'lest', 'albeit',
]);

const SINGLE_PRONOUNS = new Set([
  'i', 'you', 'he', 'she', 'it', 'we', 'they', 'me', 'him', 'her', 'us', 'them',
  'myself', 'yourself', 'himself', 'herself', 'itself', 'ourselves', 'themselves',
  'mine', 'yours', 'his', 'hers', 'ours', 'theirs', 'who', 'whom', 'whose', 'which',
  'whoever', 'whichever', 'someone', 'somebody', 'something', 'anyone', 'anybody',
  'anything', 'everyone', 'everybody', 'everything', 'nobody', 'nothing', 'none',
]);

const SINGLE_INTERJECTIONS = new Set([
  'alas', 'bravo', 'cheers', 'eureka', 'hey', 'hooray', 'oh', 'oops', 'ouch',
  'phew', 'uh', 'ugh', 'whoa', 'wow', 'yay', 'yikes',
]);

const SINGLE_ADVERBS = new Set([
  'however', 'moreover', 'furthermore', 'nevertheless', 'nonetheless', 'meanwhile',
  'therefore', 'consequently', 'instead', 'otherwise', 'instead', 'almost', 'always',
  'never', 'often', 'seldom', 'rarely', 'barely', 'hardly', 'already', 'still', 'yet',
  'soon', 'here', 'there', 'everywhere', 'nowhere', 'abroad', 'ahead', 'apart', 'aside',
  'away', 'together', 'indeed', 'perhaps', 'maybe', 'quite', 'rather', 'very', 'too',
  'enough', 'somewhat', 'hence', 'thus', 'thereby', 'nowadays', 'afterwards',
]);

const ADJECTIVES_ENDING_IN_LY = new Set([
  'friendly', 'lonely', 'lovely', 'lively', 'likely', 'unlikely', 'daily', 'weekly',
  'monthly', 'yearly', 'early', 'elderly', 'deadly', 'costly', 'timely', 'untimely',
  'silly', 'ugly', 'holy', 'chilly', 'curly', 'oily', 'orderly', 'scholarly', 'worldly',
  'manly', 'womanly', 'brotherly', 'motherly', 'fatherly', 'heavenly', 'earthly',
  'ghostly', 'ghastly', 'stately', 'leisurely', 'cowardly', 'miserly', 'niggardly',
]);

const ADJECTIVES_ENDING_IN_ATE = new Set([
  'accurate', 'inaccurate', 'adequate', 'inadequate', 'appropriate', 'inappropriate',
  'deliberate', 'intimate', 'private', 'ultimate', 'immediate', 'passionate',
  'compassionate', 'desperate', 'fortunate', 'unfortunate', 'moderate', 'separate',
  'legitimate', 'illegitimate', 'elaborate', 'intricate', 'obstinate', 'affectionate',
  'considerate', 'literate', 'illiterate', 'subordinate', 'proportionate',
]);

function mapApiPos(apiPos: string): PosCategory | null {
  const norm = apiPos.trim().toLowerCase();
  if (norm === 'noun') return 'noun';
  if (norm === 'verb') return 'verb';
  if (norm === 'adjective') return 'adjective';
  if (norm === 'adverb') return 'adverb';
  if (norm === 'preposition') return 'preposition';
  if (norm === 'conjunction') return 'conjunction';
  if (norm === 'interjection') return 'interjection';
  if (norm === 'pronoun') return 'pronoun';
  return null;
}

function inferPosFromVietnameseDefinition(definition?: string): PosCategory | null {
  if (!definition) return null;
  const def = definition.trim().toLowerCase();
  if (!def) return null;

  // NOTE: Do NOT use ASCII \b after Vietnamese diacritics — use explicit Unicode boundary lookahead.
  if (
    /^(một cách|tuy nhiên|hơn nữa|do đó|vì vậy|đồng thời|dần dần|liên tục|hoàn toàn|khá|hầu như)(?=\s|$|[.,;:/()-])/.test(
      def,
    )
  ) {
    return 'adverb';
  }
  if (
    /^(sự|việc|cái|chiếc|con|người|nhà|tính|hệ thống|quá trình|khả năng|trạng thái|cơ hội|vấn đề|nguyên nhân|kết quả|mục tiêu|chiến lược|giải pháp|hiện tượng|môi trường|nút thắt|điểm nghẽn|chuỗi|lĩnh vực|khía cạnh|yếu tố|bản chất|kiến thức|thông tin|dữ liệu|phương pháp|công cụ|sản phẩm|dịch vụ|tổ chức|cộng đồng|bước ngoặt|tiêu chuẩn|quy trình|tải lượng|trí tuệ|biến đổi|năng lượng|tư duy|nợ kỹ thuật|trải nghiệm|đường cong)(?=\s|$|[.,;:/()-])/.test(
      def,
    )
  ) {
    return 'noun';
  }
  if (
    /^(làm|thực hiện|giảm|tăng|tạo|xây dựng|phát triển|hiểu|giải quyết|triển khai|áp dụng|sử dụng|phân tích|đánh giá|tối ưu|cải thiện|duy trì|thúc đẩy|ngăn chặn|tránh|chấp nhận|từ chối|khám phá|tìm ra|tìm hiểu|trì hoãn|bỏ cuộc|vượt qua|gây ra|dẫn đến|phụ thuộc|tập trung|đạt được|đảm bảo|cung cấp|hỗ trợ|chia sẻ|trao đổi|giao tiếp|trình bày|giải thích|chứng minh|xác định|kiểm tra|so sánh|kết hợp|chuyển đổi|thay đổi|mở rộng|thu hẹp|cắt giảm|nghĩ ra|mong chờ|tiếp quản|thiết lập|cân bằng|lặp lại|tinh gọn|ưu tiên|tận dụng|đàm phán|hợp tác|ủy quyền)(?=\s|$|[.,;:/()-])/.test(
      def,
    )
  ) {
    return 'verb';
  }
  if (
    /^(thuộc về|mang tính|có tính|có khả năng|có thể|dễ|khó|phổ biến|bền bỉ|kiên cường|linh hoạt|hiệu quả|quan trọng|cần thiết|thiết yếu|đáng kể|rõ ràng|chính xác|phức tạp|đơn giản|hiện đại|truyền thống|bền vững|tiềm năng|khả thi|minh bạch|toàn diện|chuyên sâu|sâu sắc|tích cực|tiêu cực|chủ động|thụ động|ổn định|nghiêm trọng|cấp bách|chưa từng có|mơ hồ|mạch lạc|thực nghiệm|tất yếu|hợp lý|đa năng|hùng biện|ngắn ngủi|tinh vi|tỉ mỉ|lỗi thời|lan rộng|bấp bênh|thịnh hành|dư thừa|nghiêm ngặt|khan hiếm|trì trệ|hữu hình|dễ bị tổn thương|thực dụng|có thể mở rộng)(?=\s|$|[.,;:/()-])/.test(
      def,
    )
  ) {
    return 'adjective';
  }
  return null;
}

function classifyMultiWordPhrase(
  cleanTerm: string,
  definition?: string,
): { pos: PosCategory; confidence: PosConfidence; reason: string } {
  const normalized = cleanTerm
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[.,!?;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (KNOWN_MULTIWORD_CONJUNCTIONS.has(normalized)) {
    return { pos: 'conjunction', confidence: 'high', reason: 'matched multi-word conjunction lexicon' };
  }
  if (KNOWN_IDIOMS.has(normalized)) {
    return { pos: 'idiom', confidence: 'high', reason: 'matched idiom lexicon' };
  }
  if (KNOWN_PREPOSITIONAL_PHRASES.has(normalized)) {
    return { pos: 'prepositional-phrase', confidence: 'high', reason: 'matched prepositional phrase lexicon' };
  }

  const tokens = normalized.split(' ').filter(Boolean);
  const first = tokens[0];
  const second = tokens[1];
  const third = tokens[2];

  // Phrasal verbs: 2-word (verb + particle), 3-word (verb + particle + particle),
  // or separable object-placeholder forms like "put sth off" / "let sb down"
  const objectPlaceholders = new Set(['sb', 'sth', 'someone', 'something', 'somebody', 'oneself']);
  if (tokens.length === 2 && COMMON_PHRASAL_VERBS_BASE.has(first) && PHRASAL_PARTICLES.has(second)) {
    return { pos: 'phrasal-verb', confidence: 'high', reason: 'verb + particle pattern' };
  }
  if (
    tokens.length === 3 &&
    COMMON_PHRASAL_VERBS_BASE.has(first) &&
    ((PHRASAL_PARTICLES.has(second) && PHRASAL_PARTICLES.has(third)) ||
      (objectPlaceholders.has(second) && PHRASAL_PARTICLES.has(third)))
  ) {
    return { pos: 'phrasal-verb', confidence: 'high', reason: '3-word phrasal verb pattern' };
  }

  // Prepositional phrases starting with preposition
  if (PREPOSITION_STARTERS.has(first)) {
    return { pos: 'prepositional-phrase', confidence: 'medium', reason: 'leading preposition' };
  }

  // Verb phrases / collocations: starts with "to <verb>" or common collocation verb
  if (first === 'to' && tokens.length >= 2) {
    if (tokens.length >= 3 && COMMON_PHRASAL_VERBS_BASE.has(second) && PHRASAL_PARTICLES.has(third)) {
      return { pos: 'phrasal-verb', confidence: 'high', reason: 'infinitive phrasal verb' };
    }
    return { pos: 'verb-phrase', confidence: 'medium', reason: 'infinitive verb phrase' };
  }
  if (COLLOCATION_VERBS.has(first)) {
    // Distinguish compound noun like "work life balance" or "change management" when def looks like noun
    const defHint = inferPosFromVietnameseDefinition(definition);
    if (defHint === 'noun' && !['a', 'an', 'the'].includes(second)) {
      return { pos: 'noun-phrase', confidence: 'medium', reason: 'noun definition override on compound' };
    }
    return { pos: 'verb-phrase', confidence: 'medium', reason: 'collocation verb opener' };
  }

  // Idiom heuristic: Vietnamese definition explicitly mentions thành ngữ / nghĩa bóng
  if (definition && /thành ngữ|nghĩa bóng|ví von/i.test(definition)) {
    return { pos: 'idiom', confidence: 'medium', reason: 'Vietnamese idiom clue' };
  }

  // Default for multi-word terms (Adj + Noun, Noun + Noun, Det + Adj + Noun)
  return { pos: 'noun-phrase', confidence: 'medium', reason: 'multi-word nominal phrase' };
}

function classifySingleWordByMorphology(word: string): { pos: PosCategory; confidence: PosConfidence; reason: string } | null {
  const lower = word.toLowerCase();

  if (SINGLE_PREPOSITIONS.has(lower)) {
    return { pos: 'preposition', confidence: 'high', reason: 'closed-class preposition' };
  }
  if (SINGLE_CONJUNCTIONS.has(lower)) {
    return { pos: 'conjunction', confidence: 'high', reason: 'closed-class conjunction' };
  }
  if (SINGLE_PRONOUNS.has(lower)) {
    return { pos: 'pronoun', confidence: 'high', reason: 'closed-class pronoun' };
  }
  if (SINGLE_INTERJECTIONS.has(lower)) {
    return { pos: 'interjection', confidence: 'high', reason: 'closed-class interjection' };
  }
  if (SINGLE_ADVERBS.has(lower)) {
    return { pos: 'adverb', confidence: 'high', reason: 'common adverb lexicon' };
  }
  if (ADJECTIVES_ENDING_IN_LY.has(lower)) {
    return { pos: 'adjective', confidence: 'high', reason: '-ly adjective exception' };
  }
  if (ADJECTIVES_ENDING_IN_ATE.has(lower)) {
    return { pos: 'adjective', confidence: 'high', reason: '-ate adjective exception' };
  }

  // High-confidence adverb suffix
  if (lower.length >= 5 && lower.endsWith('ly')) {
    return { pos: 'adverb', confidence: 'high', reason: '-ly adverb suffix' };
  }

  // High-confidence noun suffixes
  if (
    lower.length >= 5 &&
    /(tion|sion|ment|ness|ity|ance|ence|ism|ist|ship|hood|dom|logy|graphy|cracy|tude|phobia)$/.test(lower)
  ) {
    return { pos: 'noun', confidence: 'high', reason: 'English noun suffix' };
  }

  // High-confidence verb suffixes
  if (lower.length >= 5 && /(ize|ise|ify|fy)$/.test(lower)) {
    return { pos: 'verb', confidence: 'high', reason: 'English verb suffix' };
  }
  if (lower.length >= 6 && lower.endsWith('ate')) {
    return { pos: 'verb', confidence: 'medium', reason: '-ate verb suffix' };
  }

  // High-confidence adjective suffixes
  if (
    lower.length >= 5 &&
    /(ous|ious|eous|ive|ful|less|able|ible|ical|ic|ish|esque|worthy|proof)$/.test(lower)
  ) {
    return { pos: 'adjective', confidence: 'high', reason: 'English adjective suffix' };
  }
  if (lower.length >= 6 && /(al|ary|ory|ant|ent)$/.test(lower)) {
    return { pos: 'adjective', confidence: 'medium', reason: 'English adjective suffix' };
  }

  // Common verb bases
  if (COMMON_PHRASAL_VERBS_BASE.has(lower) || COLLOCATION_VERBS.has(lower)) {
    return { pos: 'verb', confidence: 'medium', reason: 'common verb lexicon' };
  }

  return null;
}

/**
 * Multi-layer automatic POS & Phrase detector.
 * Users NEVER have to type `(n)`, `(v)`, or `(phr.v)` — yet if they do, inline markers
 * are gracefully extracted and respected.
 */
export function detectPos(
  rawTerm: string,
  definition?: string,
  apiPosList?: string[],
): PosDetectionResult {
  const { cleanTerm, explicitPos } = stripInlinePosMarker(rawTerm);
  if (!cleanTerm) {
    return {
      pos: 'other',
      confidence: 'low',
      reason: 'empty term',
      cleanTerm: '',
      explicitMarker: false,
    };
  }

  // Layer 1: User-provided inline marker
  if (explicitPos) {
    return {
      pos: explicitPos,
      confidence: 'high',
      reason: 'explicit inline marker',
      cleanTerm,
      explicitMarker: true,
    };
  }

  // Layer 2: Curated offline lexicon exact match (disambiguated when API provides multiple POS + Vietnamese clue!)
  const offlineHit = lookupOfflineLexicon(cleanTerm);
  if (offlineHit) {
    if (apiPosList && apiPosList.length > 1) {
      const mappedApi = apiPosList
        .map(mapApiPos)
        .filter((p): p is PosCategory => p !== null);
      const viHint = inferPosFromVietnameseDefinition(definition);
      if (viHint && mappedApi.includes(viHint)) {
        return {
          pos: viHint,
          confidence: 'high',
          reason: 'dictionary API + Vietnamese clue',
          cleanTerm,
          explicitMarker: false,
        };
      }
    }
    return {
      pos: offlineHit.pos,
      confidence: 'high',
      reason: 'offline curated lexicon',
      cleanTerm,
      explicitMarker: false,
    };
  }

  const wordCount = cleanTerm.split(/\s+/).filter(Boolean).length;

  // Layer 3: Multi-word phrase classification
  if (wordCount >= 2) {
    const phraseResult = classifyMultiWordPhrase(cleanTerm, definition);
    return {
      ...phraseResult,
      cleanTerm,
      explicitMarker: false,
    };
  }

  // Layer 4: Dictionary API POS list (disambiguated by Vietnamese definition clue if multiple)
  if (apiPosList && apiPosList.length > 0) {
    const mapped = apiPosList
      .map(mapApiPos)
      .filter((p): p is PosCategory => p !== null);
    if (mapped.length > 0) {
      const viHint = inferPosFromVietnameseDefinition(definition);
      if (viHint && mapped.includes(viHint)) {
        return {
          pos: viHint,
          confidence: 'high',
          reason: 'dictionary API + Vietnamese clue',
          cleanTerm,
          explicitMarker: false,
        };
      }
      return {
        pos: mapped[0],
        confidence: 'high',
        reason: 'dictionary API',
        cleanTerm,
        explicitMarker: false,
      };
    }
  }

  // Layer 5: Single-word morphology + Vietnamese meaning clues
  const morphResult = classifySingleWordByMorphology(cleanTerm);
  const viHint = inferPosFromVietnameseDefinition(definition);

  if (morphResult && morphResult.confidence === 'high') {
    return {
      ...morphResult,
      cleanTerm,
      explicitMarker: false,
    };
  }

  if (viHint) {
    return {
      pos: viHint,
      confidence: morphResult && morphResult.pos === viHint ? 'high' : 'medium',
      reason: morphResult && morphResult.pos === viHint
        ? 'morphology + Vietnamese clue'
        : 'Vietnamese definition clue',
      cleanTerm,
      explicitMarker: false,
    };
  }

  if (morphResult) {
    return {
      ...morphResult,
      cleanTerm,
      explicitMarker: false,
    };
  }

  // Fallback for unknown single English words (most imported single words are nouns)
  return {
    pos: 'noun',
    confidence: 'low',
    reason: 'default single-word nominal fallback',
    cleanTerm,
    explicitMarker: false,
  };
}
