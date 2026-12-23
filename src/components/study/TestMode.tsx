import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Brain,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Minus,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  X,
  XCircle,
} from 'lucide-react';
import {
  describeFsrsSyncFeedback,
  previewSchedule,
  sortCardsByFsrsPriority,
} from '../../engine/fsrs';
import { stopSpeaking } from '../../engine/ipaAudio';
import {
  generateComprehensiveTest,
  gradeComprehensiveTest,
  type ComprehensiveTest,
  type ComprehensiveTestResult,
  type MatchTestQuestion,
  type TestAnswerMap,
  type TestConfig,
  type TestQuestion,
  type TestQuestionType,
} from '../../engine/studyLogic';
import type {
  Accent,
  FsrsCardState,
  FsrsSyncFeedback,
  Rating,
  StudyModeId,
  UserSettings,
  VocabCard,
} from '../../types/vocab';
import { AudioIpaBar } from './AudioIpaBar';
import type { StudyProgressInfo } from './FlashcardMode';
import { PosBadge } from './PosBadge';
import { StudyCardImage } from './StudyCardImage';
import './study-modes.css';

export interface TestModeProps {
  cards: VocabCard[];
  accent: Accent;
  settings: UserSettings;
  syncFsrs?: boolean;
  onChangeAccent: (accent: Accent) => void;
  onRecordReview: (
    cardId: string,
    rating: Rating,
    mode: StudyModeId,
    responseMs: number,
  ) => FsrsCardState | void;
  onProgressChange?: (progress: StudyProgressInfo) => void;
}

const OPTION_KEYS = ['A', 'B', 'C', 'D'] as const;

const TYPE_LABEL_VI: Record<TestQuestionType, string> = {
  choice: 'Trắc nghiệm ABCD',
  written: 'Gõ đáp án tự luận',
  'true-false': 'Đúng / Sai',
  match: 'Nối cặp',
};

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function isQuestionAnswered(q: TestQuestion, answers: TestAnswerMap): boolean {
  const val = answers[q.id];
  if (q.type === 'choice') return typeof val === 'string' && val.length > 0;
  if (q.type === 'written') return typeof val === 'string' && val.trim().length > 0;
  if (q.type === 'true-false') return typeof val === 'boolean';
  if (q.type === 'match') {
    return Boolean(val && typeof val === 'object' && Object.keys(val).length === q.pairs.length);
  }
  return false;
}

export const TestMode: React.FC<TestModeProps> = ({
  cards,
  accent,
  settings,
  syncFsrs = true,
  onChangeAccent,
  onRecordReview,
  onProgressChange,
}) => {
  const maxCount = Math.max(1, cards.length);
  const [phase, setPhase] = useState<'config' | 'taking' | 'results'>('config');

  // Exam configuration state
  const [questionCount, setQuestionCount] = useState<number>(() =>
    Math.min(10, maxCount),
  );
  const [enabledTypes, setEnabledTypes] = useState<Record<TestQuestionType, boolean>>({
    choice: cards.length >= 2,
    written: true,
    'true-false': cards.length >= 2,
    match: cards.length >= 3,
  });
  const [direction, setDirection] = useState<TestConfig['direction']>('mixed');
  const [prioritizeWeak, setPrioritizeWeak] = useState(true);
  const [timerEnabled, setTimerEnabled] = useState(false);
  const [timerMinutes, setTimerMinutes] = useState<number>(5);

  // Active exam state
  const [activeTest, setActiveTest] = useState<ComprehensiveTest | null>(null);
  const [answers, setAnswers] = useState<TestAnswerMap>({});
  const [selectedMatchTerm, setSelectedMatchTerm] = useState<Record<string, string | null>>({});
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [confirmUnanswered, setConfirmUnanswered] = useState(false);
  const [result, setResult] = useState<ComprehensiveTestResult | null>(null);
  const [fsrsFeedbackByCard, setFsrsFeedbackByCard] = useState<
    Record<string, FsrsSyncFeedback>
  >({});

  const startedAtRef = useRef<number>(Date.now());
  const confirmRef = useRef<HTMLDivElement | null>(null);
  const cardsMap = useMemo(() => {
    const map = new Map<string, VocabCard>();
    for (const c of cards) map.set(c.id, c);
    return map;
  }, [cards]);

  // Clamp questionCount & disable impossible types when deck size changes
  useEffect(() => {
    setQuestionCount((prev) => Math.max(1, Math.min(prev, maxCount)));
    setEnabledTypes((prev) => ({
      ...prev,
      choice: cards.length >= 2 ? prev.choice : false,
      'true-false': cards.length >= 2 ? prev['true-false'] : false,
      written: cards.length < 2 ? true : prev.written,
      match: cards.length >= 3 ? prev.match : false,
    }));
  }, [cards.length, maxCount]);

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  const isTypeAvailable = useCallback(
    (type: TestQuestionType, poolSize: number) => {
      if (type === 'match') return poolSize >= 3;
      if (type === 'choice' || type === 'true-false') return poolSize >= 2;
      return true;
    },
    [],
  );

  const selectedTypesList = useMemo(
    () =>
      (Object.keys(enabledTypes) as TestQuestionType[]).filter(
        (t) => enabledTypes[t] && isTypeAvailable(t, cards.length),
      ),
    [cards.length, enabledTypes, isTypeAvailable],
  );

  const toggleType = (type: TestQuestionType) => {
    if (!isTypeAvailable(type, cards.length)) return;
    setEnabledTypes((prev) => {
      const next = { ...prev, [type]: !prev[type] };
      const activeCount = (Object.keys(next) as TestQuestionType[]).filter(
        (t) => next[t] && isTypeAvailable(t, cards.length),
      ).length;
      if (activeCount === 0) return prev; // Always keep at least 1 question type enabled
      return next;
    });
  };

  const launchExam = useCallback(
    (sourceCards: VocabCard[], customCount?: number) => {
      stopSpeaking();
      const count = Math.max(
        1,
        Math.min(customCount ?? questionCount, sourceCards.length),
      );
      const validTypes: TestQuestionType[] =
        selectedTypesList.length > 0
          ? selectedTypesList.filter((t) =>
              t === 'match' ? sourceCards.length >= 3 : isTypeAvailable(t, cards.length),
            )
          : cards.length >= 2
            ? ['choice', 'written']
            : ['written'];

      const config: TestConfig = {
        questionCount: count,
        types: validTypes.length > 0 ? validTypes : ['written'],
        direction,
        timeLimitSeconds: timerEnabled ? timerMinutes * 60 : null,
      };

      // When prioritizing weak/due/new cards, pre-select the top `count` FSRS-priority cards
      // while always passing the full deck `cards` as distractorPool so ABCD/T-F stay rich
      const examSource = prioritizeWeak
        ? sortCardsByFsrsPriority(sourceCards).slice(0, count)
        : sourceCards;

      const generated = generateComprehensiveTest(examSource, config, undefined, cards);
      setActiveTest(generated);
      setAnswers({});
      setSelectedMatchTerm({});
      setConfirmUnanswered(false);
      setResult(null);
      setFsrsFeedbackByCard({});
      setElapsedSeconds(0);
      setSecondsLeft(config.timeLimitSeconds ?? null);
      startedAtRef.current = Date.now();
      setPhase('taking');
    },
    [
      cards,
      direction,
      isTypeAvailable,
      prioritizeWeak,
      questionCount,
      selectedTypesList,
      timerEnabled,
      timerMinutes,
    ],
  );

  const submitExam = useCallback(() => {
    if (!activeTest) return;
    stopSpeaking();
    setConfirmUnanswered(false);
    const graded = gradeComprehensiveTest(activeTest, answers);
    const now = Date.now();
    const totalElapsedMs = Math.max(1000, now - startedAtRef.current);
    setElapsedSeconds(Math.round(totalElapsedMs / 1000));
    setResult(graded);
    setPhase('results');

    // Sync tested cards to FSRS once on submit when syncFsrs is active
    const feedbackMap: Record<string, FsrsSyncFeedback> = {};
    if (syncFsrs) {
      const testedCards = new Map<string, { correct: boolean; isWritten: boolean }>();
      for (const q of activeTest.questions) {
        const res = graded.results.find((r) => r.questionId === q.id);
        if (!res) continue;
        if (q.type === 'match') {
          const rawMap =
            answers[q.id] && typeof answers[q.id] === 'object'
              ? (answers[q.id] as Record<string, string>)
              : {};
          for (const pair of q.pairs) {
            const ok = rawMap[pair.cardId] === pair.cardId;
            testedCards.set(pair.cardId, { correct: ok, isWritten: false });
          }
        } else {
          testedCards.set(q.cardId, {
            correct: res.isCorrect,
            isWritten: q.type === 'written',
          });
        }
      }

      const avgMs = Math.round(totalElapsedMs / Math.max(1, testedCards.size));
      testedCards.forEach((outcome, cardId) => {
        const card = cardsMap.get(cardId);
        const rating: Rating = !outcome.correct
          ? 1
          : outcome.isWritten
            ? 3
            : card && card.fsrs.state === 'review'
              ? 2
              : 3;
        const returned = onRecordReview(cardId, rating, 'test', avgMs);
        const nextState =
          returned ??
          (card
            ? previewSchedule(card, now, settings.desiredRetention)[rating].nextState
            : undefined);
        if (nextState) {
          feedbackMap[cardId] = describeFsrsSyncFeedback(cardId, rating, nextState, now);
        }
      });
    }
    setFsrsFeedbackByCard(feedbackMap);
  }, [
    activeTest,
    answers,
    cardsMap,
    onRecordReview,
    settings.desiredRetention,
    syncFsrs,
  ]);

  const submitExamRef = useRef(submitExam);
  submitExamRef.current = submitExam;

  // Stable countdown interval that never resets while the user types answers
  const timerActive = phase === 'taking' && secondsLeft !== null && secondsLeft > 0;
  useEffect(() => {
    if (!timerActive) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev === null) return null;
        if (prev <= 1) return 0;
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerActive]);

  useEffect(() => {
    if (phase === 'taking' && secondsLeft === 0) {
      submitExamRef.current();
    }
  }, [phase, secondsLeft]);

  // Calculate answered count for progress bar
  const answeredCount = useMemo(() => {
    if (!activeTest) return 0;
    let count = 0;
    for (const q of activeTest.questions) {
      if (isQuestionAnswered(q, answers)) count++;
    }
    return count;
  }, [activeTest, answers]);

  const handleRequestSubmit = useCallback(() => {
    if (!activeTest) return;
    if (answeredCount < activeTest.questions.length) {
      setConfirmUnanswered(true);
      window.setTimeout(() => {
        confirmRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 30);
      return;
    }
    submitExam();
  }, [activeTest, answeredCount, submitExam]);

  useEffect(() => {
    if (activeTest && answeredCount === activeTest.questions.length && confirmUnanswered) {
      setConfirmUnanswered(false);
    }
  }, [activeTest, answeredCount, confirmUnanswered]);

  useEffect(() => {
    if (!onProgressChange) return;
    if (phase === 'config') {
      onProgressChange({ completed: 0, total: 1, label: 'Thiết lập đề' });
    } else if (phase === 'taking' && activeTest) {
      onProgressChange({
        completed: answeredCount,
        total: activeTest.questions.length,
        label: `Đã làm ${answeredCount}/${activeTest.questions.length}`,
      });
    } else if (phase === 'results' && result) {
      onProgressChange({
        completed: result.earnedPoints,
        total: result.totalPoints,
        label: `Điểm ${result.percentage}%`,
      });
    }
  }, [activeTest, answeredCount, onProgressChange, phase, result]);

  const handleMatchSelectLeft = (qId: string, termCardId: string) => {
    const currentMap =
      answers[qId] && typeof answers[qId] === 'object'
        ? { ...(answers[qId] as Record<string, string>) }
        : {};

    // Clicking an already-paired left item unpairs it cleanly
    if (currentMap[termCardId]) {
      delete currentMap[termCardId];
      setAnswers((prev) => ({ ...prev, [qId]: currentMap }));
      setSelectedMatchTerm((prev) => ({ ...prev, [qId]: null }));
      return;
    }

    setSelectedMatchTerm((prev) => ({
      ...prev,
      [qId]: prev[qId] === termCardId ? null : termCardId,
    }));
  };

  const handleMatchSelectRight = (q: MatchTestQuestion, defCardId: string) => {
    const activeLeft = selectedMatchTerm[q.id];
    const currentMap =
      answers[q.id] && typeof answers[q.id] === 'object'
        ? { ...(answers[q.id] as Record<string, string>) }
        : {};

    // If no left term is selected and this right definition is already paired, clicking it unpairs cleanly
    if (!activeLeft) {
      const existingOwner = Object.keys(currentMap).find(
        (key) => currentMap[key] === defCardId,
      );
      if (existingOwner) {
        delete currentMap[existingOwner];
        setAnswers((prev) => ({ ...prev, [q.id]: currentMap }));
        return;
      }
    }

    let targetTermId = activeLeft;
    if (!targetTermId) {
      // Pick first unpaired left term automatically for frictionless UX
      targetTermId =
        q.leftTerms.find((item) => !currentMap[item.cardId])?.cardId ?? null;
    }
    if (!targetTermId) return;

    // Remove previous term that used this same definition to keep 1-to-1 bijection
    for (const key of Object.keys(currentMap)) {
      if (currentMap[key] === defCardId) {
        delete currentMap[key];
      }
    }
    currentMap[targetTermId] = defCardId;

    setAnswers((prev) => ({ ...prev, [q.id]: currentMap }));
    setSelectedMatchTerm((prev) => ({ ...prev, [q.id]: null }));
  };

  if (cards.length === 0) {
    return (
      <div className="sf-empty-state">
        <h2 className="sf-empty-state__title">Bộ thẻ chưa có từ vựng để kiểm tra</h2>
        <p className="sf-empty-state__desc">
          Thêm từ vựng vào bộ thẻ rồi quay lại tạo bài Kiểm tra tổng hợp.
        </p>
      </div>
    );
  }

  /* ===================== PHASE 1: CONFIG SHEET ===================== */
  if (phase === 'config') {
    const quickCounts = Array.from(
      new Set([5, 10, 15, 20, maxCount].filter((n) => n <= maxCount)),
    ).sort((a, b) => a - b);

    return (
      <>
        <div className="sf-toolbar-row">
          <div>
            <h1 className="t-title-2" style={{ margin: '0 0 4px' }}>
              Thiết lập bài kiểm tra tổng hợp
            </h1>
            <p className="t-subhead t-secondary" style={{ margin: 0 }}>
              Tùy chỉnh số câu, dạng bài và thời gian phù hợp với mục tiêu ôn tập của bạn.
            </p>
          </div>
        </div>

        <div className="sf-config-list" role="region" aria-label="Cấu hình đề kiểm tra">
          {/* Question Count + Quick Presets Merged */}
          <div className="sf-config-row sf-config-row--stack">
            <div className="sf-config-row__top">
              <div className="sf-config-row__info">
                <span className="sf-config-row__label">Số lượng câu hỏi</span>
                <span className="sf-config-row__sub">
                  Tối đa {maxCount} thẻ trong bộ này
                </span>
              </div>
              <div className="sf-stepper">
                <button
                  type="button"
                  className="sf-icon-btn sf-icon-btn--tinted"
                  aria-label="Giảm số câu hỏi"
                  disabled={questionCount <= 1}
                  onClick={() => setQuestionCount((c) => Math.max(1, c - 1))}
                >
                  <Minus size={16} strokeWidth={2} aria-hidden="true" />
                </button>
                <span className="sf-counter" style={{ minWidth: 32, textAlign: 'center' }}>
                  {questionCount}
                </span>
                <button
                  type="button"
                  className="sf-icon-btn sf-icon-btn--tinted"
                  aria-label="Tăng số câu hỏi"
                  disabled={questionCount >= maxCount}
                  onClick={() => setQuestionCount((c) => Math.min(maxCount, c + 1))}
                >
                  <Plus size={16} strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
            </div>

            {quickCounts.length > 1 && (
              <div className="sf-segmented" role="group" aria-label="Chọn nhanh số câu hỏi">
                {quickCounts.map((n) => (
                  <button
                    key={n}
                    type="button"
                    className="sf-segmented__btn"
                    aria-pressed={questionCount === n}
                    onClick={() => setQuestionCount(n)}
                  >
                    {n === maxCount ? `Tất cả (${n})` : `${n}`}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Direction */}
          <div className="sf-config-row sf-config-row--stack-mobile">
            <div className="sf-config-row__info">
              <span className="sf-config-row__label">Chiều câu hỏi</span>
              <span className="sf-config-row__sub">
                Chọn chiều hỏi từ nghĩa sang từ Anh hoặc kết hợp cả hai
              </span>
            </div>
            <div className="sf-segmented" role="group" aria-label="Chiều câu hỏi kiểm tra">
              <button
                type="button"
                className="sf-segmented__btn"
                aria-pressed={direction === 'mixed'}
                onClick={() => setDirection('mixed')}
              >
                Hỗn hợp
              </button>
              <button
                type="button"
                className="sf-segmented__btn"
                aria-pressed={direction === 'meaning-to-term'}
                onClick={() => setDirection('meaning-to-term')}
              >
                Nghĩa → Từ
              </button>
              <button
                type="button"
                className="sf-segmented__btn"
                aria-pressed={direction === 'term-to-meaning'}
                onClick={() => setDirection('term-to-meaning')}
              >
                Từ → Nghĩa
              </button>
            </div>
          </div>

          {/* Question Types */}
          {(
            [
              {
                type: 'choice' as const,
                label: 'Trắc nghiệm ABCD',
                sub:
                  cards.length >= 2
                    ? '4 phương án gây nhiễu cùng từ loại'
                    : 'Cần tối thiểu 2 thẻ để tạo phương án nhiễu',
              },
              {
                type: 'written' as const,
                label: 'Gõ đáp án tự luận',
                sub: 'Chủ động viết lại từ/nghĩa với chấm mờ thông minh',
              },
              {
                type: 'true-false' as const,
                label: 'Đúng / Sai',
                sub:
                  cards.length >= 2
                    ? 'Đánh giá nhanh cặp thuật ngữ và định nghĩa'
                    : 'Cần tối thiểu 2 thẻ để bật dạng Đúng / Sai',
              },
              {
                type: 'match' as const,
                label: 'Nối cặp từ – nghĩa',
                sub:
                  cards.length >= 3
                    ? 'Ghép nhóm từ tiếng Anh với nghĩa tiếng Việt'
                    : 'Cần tối thiểu 3 thẻ trong bộ để bật dạng nối cặp',
              },
            ] as const
          ).map((item) => {
            const disabled = !isTypeAvailable(item.type, cards.length);
            const checked = !disabled && enabledTypes[item.type];
            return (
              <div key={item.type} className="sf-config-row">
                <div className="sf-config-row__info">
                  <span className="sf-config-row__label">{item.label}</span>
                  <span className="sf-config-row__sub">{item.sub}</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  className="sf-switch"
                  disabled={disabled}
                  aria-checked={checked}
                  aria-label={`Bật hoặc tắt dạng câu hỏi ${item.label}`}
                  onClick={() => toggleType(item.type)}
                />
              </div>
            );
          })}

          {/* FSRS Priority Selection */}
          <div className="sf-config-row">
            <div className="sf-config-row__info">
              <span className="sf-config-row__label">Ưu tiên từ cần ôn / yếu</span>
              <span className="sf-config-row__sub">
                {syncFsrs
                  ? 'Chọn trước các từ đến hạn, hay quên hoặc mới — kết quả tự động cập nhật lộ trình FSRS-5'
                  : 'Chọn trước các từ đến hạn, hay quên hoặc mới (đang tắt đồng bộ FSRS trong Tùy chọn)'}
              </span>
            </div>
            <button
              type="button"
              role="switch"
              className="sf-switch"
              aria-checked={prioritizeWeak}
              aria-label="Ưu tiên câu hỏi từ các thẻ cần ôn hoặc yếu theo FSRS"
              onClick={() => setPrioritizeWeak((v) => !v)}
            />
          </div>

          {/* Optional Timer */}
          <div className="sf-config-row">
            <div className="sf-config-row__info">
              <span className="sf-config-row__label">Đồng hồ đếm ngược</span>
              <span className="sf-config-row__sub">
                Tự động nộp bài khi hết thời gian làm bài
              </span>
            </div>
            <button
              type="button"
              role="switch"
              className="sf-switch"
              aria-checked={timerEnabled}
              aria-label="Bật hoặc tắt đồng hồ đếm ngược"
              onClick={() => setTimerEnabled((v) => !v)}
            />
          </div>

          {timerEnabled && (
            <div className="sf-config-row">
              <span className="sf-config-row__label">Thời lượng giới hạn</span>
              <div className="sf-segmented" role="group" aria-label="Chọn thời lượng làm bài">
                {[2, 5, 10].map((m) => (
                  <button
                    key={m}
                    type="button"
                    className="sf-segmented__btn"
                    aria-pressed={timerMinutes === m}
                    onClick={() => setTimerMinutes(m)}
                  >
                    {m} phút
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="sf-actions-row">
          <button
            type="button"
            className="sf-btn sf-btn--primary"
            onClick={() => launchExam(cards)}
          >
            <ClipboardCheck size={18} strokeWidth={2} aria-hidden="true" />
            <span>Bắt đầu kiểm tra ({questionCount} câu)</span>
          </button>
        </div>
      </>
    );
  }

  /* ===================== PHASE 2: TAKING EXAM ===================== */
  if (phase === 'taking' && activeTest) {
    return (
      <>
        <div className="sf-exam-header">
          <div className="sf-toolbar-group">
            <span className="sf-stat-pill sf-stat-pill--neutral">
              Đã trả lời {answeredCount}/{activeTest.questions.length} phần
            </span>
            {secondsLeft !== null && (
              <span
                className={[
                  'sf-stat-pill',
                  secondsLeft <= 30
                    ? 'sf-stat-pill--learning'
                    : 'sf-stat-pill--new',
                ].join(' ')}
                role="timer"
                aria-label={`Thời gian còn lại ${formatClock(secondsLeft)}`}
              >
                <Clock size={14} strokeWidth={2} aria-hidden="true" />
                <span>{formatClock(secondsLeft)}</span>
              </span>
            )}
          </div>

          <div className="sf-toolbar-group">
            <button
              type="button"
              className="sf-btn sf-btn--ghost sf-btn--sm"
              onClick={() => {
                stopSpeaking();
                setPhase('config');
              }}
            >
              <SlidersHorizontal size={15} strokeWidth={2} aria-hidden="true" />
              <span>Đổi cấu hình</span>
            </button>

            <button
              type="button"
              className="sf-btn sf-btn--primary sf-btn--sm"
              onClick={handleRequestSubmit}
            >
              Nộp bài kiểm tra
            </button>
          </div>
        </div>

        {confirmUnanswered && answeredCount < activeTest.questions.length && (
          <div
            ref={confirmRef}
            className="sf-exam-confirm"
            role="alert"
            aria-live="assertive"
          >
            <span className="sf-exam-confirm__text">
              <AlertCircle size={18} strokeWidth={2} aria-hidden="true" />
              <span>
                Còn {activeTest.questions.length - answeredCount} phần chưa trả lời.
                Bạn muốn làm tiếp hay nộp bài ngay?
              </span>
            </span>
            <div className="sf-toolbar-group">
              <button
                type="button"
                className="sf-btn sf-btn--secondary sf-btn--sm"
                onClick={() => setConfirmUnanswered(false)}
              >
                Tiếp tục làm
              </button>
              <button
                type="button"
                className="sf-btn sf-btn--primary sf-btn--sm"
                onClick={submitExam}
              >
                Nộp bài ngay
              </button>
            </div>
          </div>
        )}

        <div className="sf-exam-section">
          {activeTest.questions.map((q: TestQuestion, qIdx: number) => {
            const qAnswered = isQuestionAnswered(q, answers);
            const showUnansweredMark = confirmUnanswered && !qAnswered;

            return (
              <div
                key={q.id}
                className={[
                  'sf-exam-question',
                  showUnansweredMark ? 'sf-exam-question--unanswered' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <div className="sf-exam-question__top">
                  <span className="sf-exam-question__num">
                    Câu {qIdx + 1} · {TYPE_LABEL_VI[q.type]}
                  </span>
                  <div className="sf-toolbar-group">
                    {showUnansweredMark && (
                      <span className="sf-stat-pill sf-stat-pill--learning">
                        <AlertCircle size={12} strokeWidth={2} aria-hidden="true" />
                        <span>Chưa trả lời</span>
                      </span>
                    )}
                    {q.type !== 'match' && settings.showPosBadge && (
                      <PosBadge pos={q.card.pos} size="sm" />
                    )}
                  </div>
                </div>

                {/* CHOICE */}
                {q.type === 'choice' && (
                  <>
                    <div>
                      <span className="sf-prompt-kicker">
                        {q.direction === 'meaning-to-term'
                          ? 'Chọn từ tiếng Anh tương ứng'
                          : 'Chọn nghĩa tiếng Việt đúng'}
                      </span>
                      <h2 className="t-title-3" style={{ margin: '4px 0 0' }}>
                        {q.prompt}
                      </h2>
                    </div>
                    {q.direction === 'meaning-to-term' && (
                      <StudyCardImage
                        src={q.card.imageDataUrl}
                        alt={`Minh họa cho câu ${qIdx + 1}`}
                      />
                    )}
                    <div className="sf-choice-grid" role="radiogroup" aria-label={`Câu ${qIdx + 1}`}>
                      {q.options.map((opt, oIdx) => {
                        const isSelected = answers[q.id] === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            className={[
                              'sf-choice-option',
                              isSelected ? 'sf-choice-option--selected' : '',
                            ]
                              .filter(Boolean)
                              .join(' ')}
                            onClick={() =>
                              setAnswers((prev) => ({ ...prev, [q.id]: opt.id }))
                            }
                          >
                            <span className="sf-choice-option__key" aria-hidden="true">
                              {OPTION_KEYS[oIdx] ?? oIdx + 1}
                            </span>
                            <span className="sf-choice-option__text">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}

                {/* WRITTEN */}
                {q.type === 'written' && (
                  <>
                    <div>
                      <span className="sf-prompt-kicker">
                        {q.direction === 'meaning-to-term'
                          ? 'Viết thuật ngữ tiếng Anh'
                          : 'Viết nghĩa tiếng Việt'}
                      </span>
                      <h2 className="t-title-3" style={{ margin: '4px 0 0' }}>
                        {q.prompt}
                      </h2>
                    </div>
                    {q.direction === 'meaning-to-term' && (
                      <StudyCardImage
                        src={q.card.imageDataUrl}
                        alt={`Minh họa cho câu ${qIdx + 1}`}
                      />
                    )}
                    <label htmlFor={`sf-exam-written-${q.id}`} className="visually-hidden">
                      Đáp án cho câu {qIdx + 1}
                    </label>
                    <input
                      id={`sf-exam-written-${q.id}`}
                      type="text"
                      className="sf-input"
                      value={typeof answers[q.id] === 'string' ? (answers[q.id] as string) : ''}
                      onChange={(e) =>
                        setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                      }
                      placeholder={
                        q.direction === 'meaning-to-term'
                          ? 'Nhập từ tiếng Anh...'
                          : 'Nhập nghĩa tiếng Việt...'
                      }
                      autoComplete="off"
                      autoCorrect="off"
                      spellCheck={false}
                    />
                  </>
                )}

                {/* TRUE / FALSE */}
                {q.type === 'true-false' && (
                  <>
                    <div className="sf-feedback__comparison">
                      <div className="sf-feedback__col">
                        <span className="sf-feedback__col-label">Thuật ngữ</span>
                        <span className="sf-feedback__col-val">{q.promptTerm}</span>
                      </div>
                      <div className="sf-feedback__col">
                        <span className="sf-feedback__col-label">Nghĩa gợi ý</span>
                        <span className="sf-feedback__col-val">{q.shownDefinition}</span>
                      </div>
                    </div>
                    <div className="sf-exam-tf-row" role="radiogroup" aria-label={`Câu đúng sai ${qIdx + 1}`}>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={answers[q.id] === true}
                        className={[
                          'sf-choice-option',
                          answers[q.id] === true ? 'sf-choice-option--selected' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        onClick={() =>
                          setAnswers((prev) => ({ ...prev, [q.id]: true }))
                        }
                      >
                        <span className="sf-choice-option__key" aria-hidden="true">
                          <Check size={15} strokeWidth={2.2} />
                        </span>
                        <span className="sf-choice-option__text">Đúng</span>
                      </button>

                      <button
                        type="button"
                        role="radio"
                        aria-checked={answers[q.id] === false}
                        className={[
                          'sf-choice-option',
                          answers[q.id] === false ? 'sf-choice-option--selected' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        onClick={() =>
                          setAnswers((prev) => ({ ...prev, [q.id]: false }))
                        }
                      >
                        <span className="sf-choice-option__key" aria-hidden="true">
                          <X size={15} strokeWidth={2.2} />
                        </span>
                        <span className="sf-choice-option__text">Sai</span>
                      </button>
                    </div>
                  </>
                )}

                {/* MATCHING */}
                {q.type === 'match' && (() => {
                  const pairMap =
                    answers[q.id] && typeof answers[q.id] === 'object'
                      ? (answers[q.id] as Record<string, string>)
                      : {};
                  const activeLeft = selectedMatchTerm[q.id] ?? null;

                  return (
                    <>
                      <p className="t-footnote t-secondary" style={{ margin: 0 }}>
                        Chọn một thuật ngữ bên trái, rồi chọn nghĩa tương ứng bên phải để ghép cặp. Nhấn lại mục đã ghép để bỏ ghép.
                      </p>
                      <div className="sf-exam-match-wrap">
                        <div className="sf-exam-match-col">
                          {q.leftTerms.map((left, lIdx) => {
                            const assignedDefId = pairMap[left.cardId];
                            const isSelected = activeLeft === left.cardId;
                            return (
                              <button
                                key={left.cardId}
                                type="button"
                                className={[
                                  'sf-exam-match-item',
                                  isSelected ? 'sf-exam-match-item--active' : '',
                                  assignedDefId && !isSelected
                                    ? 'sf-exam-match-item--paired'
                                    : '',
                                ]
                                  .filter(Boolean)
                                  .join(' ')}
                                aria-pressed={isSelected}
                                title={
                                  assignedDefId
                                    ? `Đã ghép cặp #${lIdx + 1} — nhấn để bỏ ghép`
                                    : `Chọn thuật ngữ #${lIdx + 1} để ghép`
                                }
                                onClick={() => handleMatchSelectLeft(q.id, left.cardId)}
                              >
                                <span>
                                  <strong>{lIdx + 1}.</strong> {left.term}
                                </span>
                                {assignedDefId && (
                                  <span className="sf-stat-pill sf-stat-pill--new">
                                    #{lIdx + 1} · Bỏ ghép
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>

                        <div className="sf-exam-match-col">
                          {q.rightDefinitions.map((right) => {
                            const linkedIndex = q.leftTerms.findIndex(
                              (l) => pairMap[l.cardId] === right.cardId,
                            );
                            return (
                              <button
                                key={right.id}
                                type="button"
                                className={[
                                  'sf-exam-match-item',
                                  linkedIndex >= 0 ? 'sf-exam-match-item--paired' : '',
                                ]
                                  .filter(Boolean)
                                  .join(' ')}
                                title={
                                  linkedIndex >= 0
                                    ? `Đã ghép với #${linkedIndex + 1} — nhấn để bỏ ghép`
                                    : 'Chọn để ghép với thuật ngữ bên trái'
                                }
                                onClick={() => handleMatchSelectRight(q, right.cardId)}
                              >
                                <span>{right.definition}</span>
                                {linkedIndex >= 0 && (
                                  <span className="sf-stat-pill sf-stat-pill--new">
                                    #{linkedIndex + 1}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>
            );
          })}
        </div>

        <div className="sf-actions-row">
          <button
            type="button"
            className="sf-btn sf-btn--primary"
            onClick={handleRequestSubmit}
          >
            <ClipboardCheck size={18} strokeWidth={2} aria-hidden="true" />
            <span>Nộp bài kiểm tra</span>
          </button>
        </div>
      </>
    );
  }

  /* ===================== PHASE 3: GRADED RESULTS ===================== */
  if (phase === 'results' && activeTest && result) {
    const missedCards = result.missedCardIds
      .map((id) => cardsMap.get(id))
      .filter((c): c is VocabCard => Boolean(c));

    return (
      <>
        <div className="sf-summary-card" role="status" aria-live="polite">
          <CheckCircle2
            size={46}
            strokeWidth={1.75}
            color={
              result.percentage >= 80
                ? 'var(--green-text)'
                : result.percentage >= 50
                  ? 'var(--orange-text)'
                  : 'var(--red-text)'
            }
            aria-hidden="true"
          />

          <div>
            <span className="sf-summary-score">{result.percentage}%</span>
            <h1 className="t-title-2" style={{ margin: '6px 0' }}>
              Kết quả bài kiểm tra tổng hợp
            </h1>
            <p className="sf-empty-state__desc">
              Đạt {result.earnedPoints}/{result.totalPoints} điểm trong{' '}
              {formatClock(elapsedSeconds)}.
            </p>
          </div>

          {(() => {
            const entries = Object.values(fsrsFeedbackByCard);
            if (entries.length === 0) {
              return (
                <div className="sf-fsrs-summary-line">
                  <span>Chế độ tự do (không lưu lịch FSRS)</span>
                </div>
              );
            }
            const relearnCount = entries.filter((f) => f.tone === 'relearn').length;
            const extendedCount = entries.length - relearnCount;
            return (
              <div className="sf-fsrs-summary-line sf-fsrs-summary-line--positive">
                <Brain size={15} strokeWidth={2} aria-hidden="true" />
                <span>
                  Đã đồng bộ FSRS cho {entries.length} từ · {extendedCount} từ kéo dài lịch ôn ·{' '}
                  {relearnCount} từ đưa về ôn ngay
                </span>
              </div>
            );
          })()}

          <div className="sf-summary-grid">
            {result.breakdownByType.map((b) => (
              <div key={b.type} className="sf-summary-stat">
                <span className="sf-summary-stat__val">
                  {b.earned}/{b.total}
                </span>
                <span className="sf-summary-stat__label">
                  {TYPE_LABEL_VI[b.type]} ({b.percentage}%)
                </span>
              </div>
            ))}
          </div>

          <div className="sf-actions-row">
            {missedCards.length > 0 && (
              <button
                type="button"
                className="sf-btn sf-btn--primary"
                onClick={() => launchExam(missedCards, missedCards.length)}
              >
                <RotateCcw size={17} strokeWidth={2} aria-hidden="true" />
                <span>Ôn lại các câu sai ({missedCards.length})</span>
              </button>
            )}
            <button
              type="button"
              className={
                missedCards.length === 0
                  ? 'sf-btn sf-btn--primary'
                  : 'sf-btn sf-btn--secondary'
              }
              onClick={() => launchExam(cards)}
            >
              <span>Làm đề mới</span>
            </button>
            <button
              type="button"
              className="sf-btn sf-btn--ghost"
              onClick={() => setPhase('config')}
            >
              <span>Đổi cấu hình đề</span>
            </button>
          </div>
        </div>

        {/* Full Question-by-Question Review with Audio Playback */}
        <div className="sf-review-list">
          <h2 className="sf-exam-section__title">
            Chi tiết từng câu hỏi ({result.results.length})
          </h2>
          {result.results.map((item, idx) => {
            const q = activeTest.questions.find((qq) => qq.id === item.questionId);
            const primaryCard = cardsMap.get(item.cardId);

            return (
              <div
                key={item.questionId}
                className={[
                  'sf-review-item',
                  item.isCorrect
                    ? 'sf-review-item--correct'
                    : 'sf-review-item--wrong',
                ].join(' ')}
              >
                <div className="sf-toolbar-row">
                  <span className="sf-exam-question__num">
                    Câu {idx + 1} · {TYPE_LABEL_VI[item.type]} ({item.earnedPoints}/
                    {item.maxPoints})
                  </span>
                  <span
                    className={[
                      'sf-stat-pill',
                      item.isCorrect
                        ? item.isAlmost
                          ? 'sf-stat-pill--learning'
                          : 'sf-stat-pill--review'
                        : 'sf-stat-pill--learning',
                    ].join(' ')}
                    style={
                      !item.isCorrect
                        ? { background: 'var(--red-tint)', color: 'var(--red-text)' }
                        : undefined
                    }
                  >
                    {item.isCorrect ? (
                      item.isAlmost ? (
                        <>
                          <AlertCircle size={13} strokeWidth={2} aria-hidden="true" />
                          <span>Gần đúng</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 size={13} strokeWidth={2} aria-hidden="true" />
                          <span>Đúng</span>
                        </>
                      )
                    ) : (
                      <>
                        <XCircle size={13} strokeWidth={2} aria-hidden="true" />
                        <span>Chưa đúng</span>
                      </>
                    )}
                  </span>
                </div>

                {q && q.type !== 'match' && primaryCard && (
                  <>
                    <div className="sf-toolbar-row">
                      <div className="sf-toolbar-group">
                        <strong>{primaryCard.term}</strong>
                        <PosBadge pos={primaryCard.pos} size="sm" />
                      </div>
                      {fsrsFeedbackByCard[primaryCard.id] && (
                        <span
                          className={`sf-fsrs-sync-note sf-fsrs-sync-note--${fsrsFeedbackByCard[primaryCard.id].tone}`}
                        >
                          <Brain size={13} strokeWidth={2} aria-hidden="true" />
                          <span>{fsrsFeedbackByCard[primaryCard.id].summaryVi}</span>
                        </span>
                      )}
                    </div>
                    <span className="t-subhead">{primaryCard.definition}</span>
                    <div className="sf-feedback__comparison">
                      <div className="sf-feedback__col">
                        <span className="sf-feedback__col-label">Câu trả lời của bạn</span>
                        <span className="sf-feedback__col-val">
                          {item.userAnswerDisplay}
                        </span>
                      </div>
                      <div className="sf-feedback__col">
                        <span className="sf-feedback__col-label">Đáp án chuẩn</span>
                        <span className="sf-feedback__col-val">
                          {item.correctAnswerDisplay}
                        </span>
                      </div>
                    </div>
                    <AudioIpaBar
                      term={primaryCard.term}
                      ipaUk={primaryCard.ipaUk}
                      ipaUs={primaryCard.ipaUs}
                      audioUkUrl={primaryCard.audioUkUrl}
                      audioUsUrl={primaryCard.audioUsUrl}
                      accent={accent}
                      onChangeAccent={onChangeAccent}
                      speechRate={settings.speechRate}
                      compact
                    />
                  </>
                )}

                {q && q.type === 'match' && (
                  <>
                    <span className="t-subhead">{item.feedbackVi}</span>
                    <div className="sf-review-list">
                      {q.pairs.map((pair) => {
                        const card = cardsMap.get(pair.cardId);
                        const pairFb = fsrsFeedbackByCard[pair.cardId];
                        return (
                          <div
                            key={pair.cardId}
                            className="sf-feedback__col"
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 6,
                            }}
                          >
                            <div className="sf-toolbar-row">
                              <div>
                                <strong>{pair.term}</strong> — {pair.definition}
                              </div>
                              {pairFb && (
                                <span
                                  className={`sf-fsrs-sync-note sf-fsrs-sync-note--${pairFb.tone}`}
                                >
                                  <Brain size={12} strokeWidth={2} aria-hidden="true" />
                                  <span>{pairFb.summaryVi}</span>
                                </span>
                              )}
                            </div>
                            {card && (
                              <AudioIpaBar
                                term={card.term}
                                ipaUk={card.ipaUk}
                                ipaUs={card.ipaUs}
                                audioUkUrl={card.audioUkUrl}
                                audioUsUrl={card.audioUsUrl}
                                accent={accent}
                                onChangeAccent={onChangeAccent}
                                speechRate={settings.speechRate}
                                compact
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </>
    );
  }

  return null;
};
