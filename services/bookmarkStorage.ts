import { WordDefinition, GrammarDefinition } from '../types';

export interface BookmarkItem {
  id: string;
  type: 'WORD' | 'GRAMMAR';
  title: string;
  data: WordDefinition | GrammarDefinition;
  savedAt: number;
  savedDate: string; // YYYY/MM/DD
}

const STORAGE_KEY = 'nihongo_gogo_bookmarks_v1';
export const BOOKMARKS_UPDATED_EVENT = 'nihongo_bookmarks_updated';

const emitBookmarksUpdated = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(BOOKMARKS_UPDATED_EVENT));
  }
};

export const formatBookmarkDate = (timestamp: number): string => {
  const d = new Date(timestamp);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}/${month}/${day}`;
};

const normalizeDateStr = (rawDate: unknown, fallbackTs: number): string => {
  if (typeof rawDate === 'string') {
    const slash = rawDate.trim().replace(/-/g, '/');
    if (/^[0-9]{4}\/[0-9]{2}\/[0-9]{2}$/.test(slash)) {
      return slash;
    }
  }
  return formatBookmarkDate(fallbackTs);
};

const normalizeBookmark = (raw: any): BookmarkItem => {
  const savedAt = typeof raw?.savedAt === 'number' && raw.savedAt > 0 ? raw.savedAt : Date.now();
  const savedDate = normalizeDateStr(raw?.savedDate, savedAt);
  const type: 'WORD' | 'GRAMMAR' = raw?.type === 'GRAMMAR' ? 'GRAMMAR' : 'WORD';
  const title = String(raw?.title || '').trim();
  const id =
    typeof raw?.id === 'string' && raw.id.trim().length > 0
      ? raw.id
      : `${type.toLowerCase()}-${savedAt}-${Math.random().toString(36).slice(2, 7)}`;

  return {
    id,
    type,
    title,
    data: raw.data,
    savedAt,
    savedDate,
  };
};

export const getBookmarks = (): BookmarkItem[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && item.title)
      .map(normalizeBookmark)
      .sort((a, b) => b.savedAt - a.savedAt);
  } catch (e) {
    console.error('Failed to read bookmarks:', e);
    return [];
  }
};

export const saveBookmarks = (items: BookmarkItem[]): void => {
  if (typeof window === 'undefined') return;
  try {
    const sorted = [...items].sort((a, b) => b.savedAt - a.savedAt);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sorted));
  } catch (e) {
    console.error('Failed to write bookmarks:', e);
  }
};

export const toggleBookmark = (item: {
  type: 'WORD' | 'GRAMMAR';
  title: string;
  data: WordDefinition | GrammarDefinition;
}): boolean => {
  const current = getBookmarks();
  const normalizedTitle = item.title.trim();
  const existingIndex = current.findIndex(
    (b) => b.title.trim() === normalizedTitle && b.type === item.type
  );

  if (existingIndex >= 0) {
    current.splice(existingIndex, 1);
    saveBookmarks(current);
    emitBookmarksUpdated();
    return false;
  } else {
    const now = Date.now();
    const newItem: BookmarkItem = {
      id: `${item.type.toLowerCase()}-${now}-${Math.random().toString(36).slice(2, 7)}`,
      type: item.type,
      title: normalizedTitle,
      data: item.data,
      savedAt: now,
      savedDate: formatBookmarkDate(now),
    };
    current.unshift(newItem);
    saveBookmarks(current);
    emitBookmarksUpdated();
    return true;
  }
};

export const clearAllBookmarks = (): void => {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(STORAGE_KEY);
  }
  emitBookmarksUpdated();
};

export const isItemBookmarked = (title: string, type: 'WORD' | 'GRAMMAR'): boolean => {
  const current = getBookmarks();
  const normalizedTitle = title.trim();
  return current.some((b) => b.title.trim() === normalizedTitle && b.type === type);
};
