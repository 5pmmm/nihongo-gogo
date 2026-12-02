import { WordDefinition, GrammarDefinition, ReadingMaterial } from '../types';

export interface DailySearchItem {
  id: string;
  date: string; // YYYY/MM/DD
  type: 'WORD' | 'GRAMMAR' | 'READING';
  term: string;
  summary: string;
  timestamp: number;
  data: WordDefinition[] | GrammarDefinition[] | ReadingMaterial;
}

const STORAGE_KEY = 'nihongo_gogo_daily_records_v2';
export const RECORDS_UPDATED_EVENT = 'nihongo_records_updated';

const emitRecordsUpdated = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(RECORDS_UPDATED_EVENT));
  }
};

export const formatDateSlash = (timestamp: number): string => {
  const d = new Date(timestamp);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}/${month}/${day}`;
};

export const getTodayDateString = (): string => {
  return formatDateSlash(Date.now());
};

const normalizeDateStr = (rawDate: unknown, fallbackTs: number): string => {
  if (typeof rawDate === 'string') {
    const slash = rawDate.trim().replace(/-/g, '/');
    if (/^[0-9]{4}\/[0-9]{2}\/[0-9]{2}$/.test(slash)) {
      return slash;
    }
  }
  return formatDateSlash(fallbackTs);
};

const normalizeRecord = (raw: any): DailySearchItem => {
  const ts = typeof raw?.timestamp === 'number' && raw.timestamp > 0 ? raw.timestamp : Date.now();
  const date = normalizeDateStr(raw?.date, ts);
  const type: 'WORD' | 'GRAMMAR' | 'READING' =
    raw?.type === 'GRAMMAR' || raw?.type === 'READING' ? raw.type : 'WORD';
  const term = String(raw?.term || '學習紀錄').trim();
  const id =
    typeof raw?.id === 'string' && raw.id.trim().length > 0
      ? raw.id
      : `rec-${ts}-${Math.random().toString(36).slice(2, 6)}`;

  return {
    id,
    date,
    type,
    term,
    summary: String(raw?.summary || ''),
    timestamp: ts,
    data: raw.data,
  };
};

const persistRecordsLocally = (records: DailySearchItem[]): void => {
  if (typeof window === 'undefined') return;
  const sorted = [...records].sort((a, b) => b.timestamp - a.timestamp);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sorted));
  } catch (e) {
    // If localStorage hits browser quota after months of heavy reading articles,
    // preserve every record, date, summary, and text while compacting old token lists.
    console.warn('localStorage quota reached, compacting older reading token caches:', e);
    try {
      const compacted = sorted.map((rec, idx) => {
        if (idx >= 50 && rec.type === 'READING' && rec.data && !Array.isArray(rec.data)) {
          const mat = rec.data as ReadingMaterial;
          return {
            ...rec,
            data: { ...mat, tokens: mat.tokens ? mat.tokens.slice(0, 12) : [] },
          };
        }
        return rec;
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(compacted));
    } catch (innerErr) {
      console.error('Failed to write study records:', innerErr);
    }
  }
};

export const getDailyRecords = (): DailySearchItem[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && item.term)
      .map(normalizeRecord)
      .sort((a, b) => b.timestamp - a.timestamp);
  } catch (e) {
    console.error('Failed to read study records:', e);
    return [];
  }
};

export const getTodayRecords = (): DailySearchItem[] => {
  const today = getTodayDateString();
  return getDailyRecords().filter((item) => item.date === today);
};

export const getRecordsWithinDays = (days: number): DailySearchItem[] => {
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  return getDailyRecords().filter((item) => item.timestamp >= cutoff);
};

export const saveDailySearchRecord = (
  type: 'WORD' | 'GRAMMAR' | 'READING',
  term: string,
  summary: string,
  data: WordDefinition[] | GrammarDefinition[] | ReadingMaterial
): DailySearchItem => {
  const all = getDailyRecords();
  const now = Date.now();
  const today = formatDateSlash(now);
  const cleanTerm = term.trim() || '學習紀錄';

  // If queried again on the same day, refresh its timestamp and payload;
  // records from different days are always kept separately with their dates.
  const existingIdx = all.findIndex(
    (item) => item.date === today && item.type === type && item.term === cleanTerm
  );

  const newItem: DailySearchItem = {
    id:
      existingIdx >= 0
        ? all[existingIdx].id
        : `rec-${now}-${Math.random().toString(36).slice(2, 6)}`,
    date: today,
    type,
    term: cleanTerm,
    summary,
    timestamp: now,
    data,
  };

  if (existingIdx >= 0) {
    all[existingIdx] = newItem;
  } else {
    all.unshift(newItem);
  }

  persistRecordsLocally(all);
  emitRecordsUpdated();
  return newItem;
};

export const deleteDailyRecord = (id: string): void => {
  const all = getDailyRecords();
  const filtered = all.filter((item) => item.id !== id);
  persistRecordsLocally(filtered);
  emitRecordsUpdated();
};

export const clearTodayRecords = (): void => {
  const today = getTodayDateString();
  const all = getDailyRecords();
  const filtered = all.filter((item) => item.date !== today);
  persistRecordsLocally(filtered);
  emitRecordsUpdated();
};

// Date formatting utilities for review UI
export const formatDateTimeDisplay = (timestamp: number): string => {
  const d = new Date(timestamp);
  const dateStr = formatDateSlash(timestamp);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${dateStr} ${hh}:${mm}`;
};

export const formatDateWithWeekday = (dateStr: string): string => {
  const parts = dateStr.replace(/-/g, '/').split('/').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return dateStr;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
  return `${dateStr.replace(/-/g, '/')}（週${weekdays[d.getDay()]}）`;
};

export const getRelativeDateBadge = (dateStr: string): string => {
  const normalized = dateStr.replace(/-/g, '/');
  const today = getTodayDateString();
  if (normalized === today) return '今天';

  const parts = normalized.split('/').map(Number);
  const todayParts = today.split('/').map(Number);
  if (parts.length !== 3 || todayParts.length !== 3 || parts.some(isNaN)) return normalized;

  const targetMs = new Date(parts[0], parts[1] - 1, parts[2]).getTime();
  const todayMs = new Date(todayParts[0], todayParts[1] - 1, todayParts[2]).getTime();
  const diffDays = Math.round((todayMs - targetMs) / (24 * 60 * 60 * 1000));

  if (diffDays === 1) return '昨天';
  if (diffDays > 1 && diffDays < 7) return `${diffDays} 天前`;
  if (diffDays >= 7 && diffDays < 30) return `${Math.floor(diffDays / 7)} 週前`;
  if (diffDays >= 30 && diffDays < 365) return `${Math.floor(diffDays / 30)} 個月前`;
  if (diffDays >= 365) return `${Math.floor(diffDays / 365)} 年前`;
  return normalized;
};
