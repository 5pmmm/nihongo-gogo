import { QuizQuestion } from '../types';
import { formatDateSlash } from './dailyRecordStorage';

export interface SavedQuizResult {
  id: string;
  timestamp: number;
  date: string; // YYYY/MM/DD
  totalQuestions: number;
  correctCount: number;
  scorePercentage: number;
  testedTerms: string[];
}

const QUIZ_HISTORY_KEY = 'nihongo_gogo_quiz_history_v1';
export const QUIZ_HISTORY_UPDATED_EVENT = 'nihongo_quiz_history_updated';

const emitQuizHistoryUpdated = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(QUIZ_HISTORY_UPDATED_EVENT));
  }
};

// Helper predicate functions supporting both category and subType
export const isListeningQuestion = (q: QuizQuestion): boolean =>
  q.type === 'LISTENING' || q.type === 'listening' || q.subType === 'listening';

export const isVocabQuestion = (q: QuizQuestion): boolean =>
  q.type === 'VOCAB' || q.type === 'vocab' || q.subType === 'vocab';

export const isGrammarReadingQuestion = (q: QuizQuestion): boolean =>
  q.type === 'GRAMMAR_READING' ||
  q.type === 'grammar' ||
  q.type === 'ordering' ||
  q.type === 'reading' ||
  q.subType === 'grammar' ||
  q.subType === 'ordering' ||
  q.subType === 'reading';

export const saveQuizResult = (result: Omit<SavedQuizResult, 'id' | 'timestamp'>): SavedQuizResult => {
  const all = getQuizHistory();
  const now = Date.now();
  const normalizedDate = result.date
    ? result.date.replace(/-/g, '/')
    : formatDateSlash(now);

  const newEntry: SavedQuizResult = {
    ...result,
    date: normalizedDate,
    id: `quiz-res-${now}`,
    timestamp: now,
  };
  all.unshift(newEntry);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(QUIZ_HISTORY_KEY, JSON.stringify(all));
    } catch (e) {
      console.error('Failed to save quiz result:', e);
    }
  }
  emitQuizHistoryUpdated();
  return newEntry;
};

export const getQuizHistory = (): SavedQuizResult[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(QUIZ_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item: any) => {
        const ts = typeof item?.timestamp === 'number' ? item.timestamp : Date.now();
        const rawDate = typeof item?.date === 'string' ? item.date.replace(/-/g, '/') : formatDateSlash(ts);
        return {
          ...item,
          timestamp: ts,
          date: /^[0-9]{4}\/[0-9]{2}\/[0-9]{2}$/.test(rawDate) ? rawDate : formatDateSlash(ts),
        };
      })
      .sort((a, b) => b.timestamp - a.timestamp);
  } catch (e) {
    console.error('Failed to read quiz history:', e);
    return [];
  }
};
