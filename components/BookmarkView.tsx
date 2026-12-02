import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  BookmarkItem,
  getBookmarks,
  toggleBookmark,
  clearAllBookmarks,
  BOOKMARKS_UPDATED_EVENT,
} from '../services/bookmarkStorage';
import {
  DailySearchItem,
  getDailyRecords,
  deleteDailyRecord,
  formatDateTimeDisplay,
  formatDateWithWeekday,
  getRelativeDateBadge,
  getTodayDateString,
  RECORDS_UPDATED_EVENT,
} from '../services/dailyRecordStorage';
import {
  SavedQuizResult,
  getQuizHistory,
  QUIZ_HISTORY_UPDATED_EVENT,
} from '../services/quizStorage';
import { WordDefinition, GrammarDefinition, ReadingMaterial } from '../types';
import { WordCard } from './WordCard';
import { GrammarCard } from './GrammarCard';
import { ReadingView } from './ReadingView';

type SubTab = 'BOOKMARKS' | 'HISTORY' | 'QUIZ_HISTORY';
type DateRangeFilter = 'ALL' | 'TODAY' | 'WEEK' | 'MONTH' | 'OLDER';

interface BookmarkViewProps {
  onStartQuizWithBookmarks?: (words: WordDefinition[], grammar: GrammarDefinition[]) => void;
}

const matchesDateRange = (timestamp: number, dateStr: string, range: DateRangeFilter): boolean => {
  if (range === 'ALL') return true;
  const normalizedDate = dateStr.replace(/-/g, '/');
  const today = getTodayDateString();
  if (range === 'TODAY') return normalizedDate === today;

  const now = Date.now();
  const diffDays = (now - timestamp) / (24 * 60 * 60 * 1000);
  if (range === 'WEEK') return diffDays <= 7;
  if (range === 'MONTH') return diffDays <= 30;
  if (range === 'OLDER') return diffDays > 30;
  return true;
};

export const BookmarkView: React.FC<BookmarkViewProps> = ({
  onStartQuizWithBookmarks,
}) => {
  const [subTab, setSubTab] = useState<SubTab>('BOOKMARKS');
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [records, setRecords] = useState<DailySearchItem[]>([]);
  const [quizHistory, setQuizHistory] = useState<SavedQuizResult[]>([]);

  // Filters (default ALL: display complete history newest-to-oldest)
  const [bookmarkTypeFilter, setBookmarkTypeFilter] = useState<'ALL' | 'WORD' | 'GRAMMAR'>('ALL');
  const [recordTypeFilter, setRecordTypeFilter] = useState<'ALL' | 'WORD' | 'GRAMMAR' | 'READING'>('ALL');
  const [dateRange, setDateRange] = useState<DateRangeFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmClearBookmarks, setConfirmClearBookmarks] = useState(false);

  // Review detail modal for historical study records
  const [reviewRecord, setReviewRecord] = useState<DailySearchItem | null>(null);

  const loadAllData = () => {
    setBookmarks(getBookmarks());
    setRecords(getDailyRecords());
    setQuizHistory(getQuizHistory());
  };

  useEffect(() => {
    loadAllData();
    window.addEventListener(BOOKMARKS_UPDATED_EVENT, loadAllData);
    window.addEventListener(RECORDS_UPDATED_EVENT, loadAllData);
    window.addEventListener(QUIZ_HISTORY_UPDATED_EVENT, loadAllData);
    return () => {
      window.removeEventListener(BOOKMARKS_UPDATED_EVENT, loadAllData);
      window.removeEventListener(RECORDS_UPDATED_EVENT, loadAllData);
      window.removeEventListener(QUIZ_HISTORY_UPDATED_EVENT, loadAllData);
    };
  }, []);

  const handleToggleBookmarkItem = (item: BookmarkItem) => {
    toggleBookmark({
      type: item.type,
      title: item.title,
      data: item.data,
    });
    loadAllData();
  };

  const handleClearAllBookmarks = () => {
    clearAllBookmarks();
    setConfirmClearBookmarks(false);
    loadAllData();
  };

  const handleDeleteRecord = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    deleteDailyRecord(id);
    if (reviewRecord?.id === id) {
      setReviewRecord(null);
    }
    loadAllData();
  };

  // Filtered Bookmarks (newest to oldest)
  const filteredBookmarks = useMemo(() => {
    return bookmarks.filter((b) => {
      if (bookmarkTypeFilter !== 'ALL' && b.type !== bookmarkTypeFilter) return false;
      if (!matchesDateRange(b.savedAt, b.savedDate, dateRange)) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const qSlash = q.replace(/-/g, '/');
        const matchTitle = b.title.toLowerCase().includes(q);
        const matchMeaning = ((b.data as any)?.meaning || '').toLowerCase().includes(q);
        const matchReading = ((b.data as any)?.reading || '').toLowerCase().includes(q);
        const matchDate = b.savedDate.includes(qSlash);
        return matchTitle || matchMeaning || matchReading || matchDate;
      }
      return true;
    });
  }, [bookmarks, bookmarkTypeFilter, dateRange, searchQuery]);

  // Group Bookmarks by savedDate descending
  const groupedBookmarks = useMemo(() => {
    const groups = new Map<string, BookmarkItem[]>();
    for (const b of filteredBookmarks) {
      const key = b.savedDate || '未知日期';
      const arr = groups.get(key) || [];
      arr.push(b);
      groups.set(key, arr);
    }
    return Array.from(groups.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [filteredBookmarks]);

  // Filtered Study Records (newest to oldest)
  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (recordTypeFilter !== 'ALL' && r.type !== recordTypeFilter) return false;
      if (!matchesDateRange(r.timestamp, r.date, dateRange)) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const qSlash = q.replace(/-/g, '/');
        return (
          r.term.toLowerCase().includes(q) ||
          r.summary.toLowerCase().includes(q) ||
          r.date.includes(qSlash)
        );
      }
      return true;
    });
  }, [records, recordTypeFilter, dateRange, searchQuery]);

  // Group Records by date descending
  const groupedRecords = useMemo(() => {
    const groups = new Map<string, DailySearchItem[]>();
    for (const r of filteredRecords) {
      const key = r.date || '未知日期';
      const arr = groups.get(key) || [];
      arr.push(r);
      groups.set(key, arr);
    }
    return Array.from(groups.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [filteredRecords]);

  // Earliest saved date across bookmarks & history
  const oldestRecordDate = useMemo(() => {
    const allDates = [
      ...bookmarks.map((b) => b.savedDate),
      ...records.map((r) => r.date),
    ].filter((d) => /^[0-9]{4}\/[0-9]{2}\/[0-9]{2}$/.test(d));
    if (allDates.length === 0) return null;
    return allDates.sort()[0];
  }, [bookmarks, records]);

  return (
    <div className="w-full max-w-5xl mx-auto space-y-6">
      {/* Main Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-[#E9ECEF]">
        <div>
          <h2 className="text-[20px] font-bold text-[#2B303A] tracking-tight">
            收藏庫與完整學習紀錄
          </h2>
          <p className="text-sm text-[#6C757D] mt-1">
            永久儲存於瀏覽器 localStorage（由新到舊排列）：收藏 {bookmarks.length} 項・歷史查詢 {records.length} 筆
            {oldestRecordDate ? `（最早紀錄：${oldestRecordDate}）` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onStartQuizWithBookmarks && (bookmarks.length > 0 || records.length > 0) && (
            <button
              type="button"
              onClick={() => onStartQuizWithBookmarks([], [])}
              className="text-sm text-white bg-[#4F6375] hover:bg-[#3D4F5F] font-bold transition-all px-4 py-1.5 rounded-lg active:scale-[0.98] shadow-xs cursor-pointer"
            >
              前往複習測驗
            </button>
          )}

          {subTab === 'BOOKMARKS' && bookmarks.length > 0 && (
            confirmClearBookmarks ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleClearAllBookmarks}
                  className="text-xs text-white bg-[#8B4848] hover:bg-[#6F3232] font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                >
                  確定清空全部收藏
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearBookmarks(false)}
                  className="text-xs text-[#6C757D] hover:text-[#2B303A] px-2.5 py-1.5 rounded-lg border border-[#E9ECEF] cursor-pointer"
                >
                  取消
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearBookmarks(true)}
                className="text-sm text-[#8B4848] hover:text-[#6F3232] font-medium transition-colors px-3 py-1.5 rounded-lg border border-[#E9ECEF] hover:bg-[#F1F3F5] cursor-pointer"
              >
                清空收藏
              </button>
            )
          )}
        </div>
      </div>

      {/* Sub-tab Switcher */}
      <div className="inline-flex items-center p-1 bg-[#E9ECEF]/80 rounded-xl flex-wrap gap-1">
        {[
          { id: 'BOOKMARKS' as SubTab, label: `我的收藏 (${bookmarks.length})` },
          { id: 'HISTORY' as SubTab, label: `全部查詢紀錄 (${records.length})` },
          { id: 'QUIZ_HISTORY' as SubTab, label: `測驗紀錄 (${quizHistory.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setSubTab(tab.id);
              setConfirmClearBookmarks(false);
            }}
            className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
              subTab === tab.id
                ? 'bg-white text-[#2B303A] shadow-xs'
                : 'text-[#6C757D] hover:text-[#2B303A]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filter and Search Bar (shared across Bookmarks & History) */}
      {subTab !== 'QUIZ_HISTORY' && (
        <div className="space-y-3">
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            {/* Type filter */}
            {subTab === 'BOOKMARKS' ? (
              <div className="inline-flex items-center p-1 bg-[#E9ECEF]/70 rounded-xl self-start">
                {[
                  { id: 'ALL', label: '全部' },
                  { id: 'WORD', label: '單字' },
                  { id: 'GRAMMAR', label: '文法' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setBookmarkTypeFilter(tab.id as any)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-all cursor-pointer ${
                      bookmarkTypeFilter === tab.id
                        ? 'bg-white text-[#2B303A] shadow-xs'
                        : 'text-[#6C757D] hover:text-[#2B303A]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="inline-flex items-center p-1 bg-[#E9ECEF]/70 rounded-xl self-start">
                {[
                  { id: 'ALL', label: '全部' },
                  { id: 'WORD', label: '單字' },
                  { id: 'GRAMMAR', label: '文法' },
                  { id: 'READING', label: '文章' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRecordTypeFilter(tab.id as any)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-all cursor-pointer ${
                      recordTypeFilter === tab.id
                        ? 'bg-white text-[#2B303A] shadow-xs'
                        : 'text-[#6C757D] hover:text-[#2B303A]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            {/* Search input */}
            <div className="relative flex-1 md:max-w-xs">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜尋單字、文法、中文或日期 (如 2026/11)..."
                className="w-full px-3.5 py-2 bg-white border border-[#CED4DA] rounded-xl text-sm text-[#2B303A] placeholder-[#ADB5BD] outline-none focus:border-[#4F6375] transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-[#ADB5BD] hover:text-[#6C757D] cursor-pointer"
                >
                  清除
                </button>
              )}
            </div>
          </div>

          {/* Date Range Filter */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs text-[#6C757D] font-medium mr-1">時間篩選：</span>
            {[
              { id: 'ALL' as DateRangeFilter, label: '全部時間' },
              { id: 'TODAY' as DateRangeFilter, label: '今天' },
              { id: 'WEEK' as DateRangeFilter, label: '近 7 天' },
              { id: 'MONTH' as DateRangeFilter, label: '近 30 天' },
              { id: 'OLDER' as DateRangeFilter, label: '一個月以上' },
            ].map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setDateRange(r.id)}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  dateRange === r.id
                    ? 'bg-[#2B303A] text-white'
                    : 'bg-white border border-[#E9ECEF] text-[#6C757D] hover:text-[#2B303A]'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ==========================================
          SUB-TAB 1: BOOKMARKS (GROUPED BY SAVED DATE YYYY/MM/DD)
         ========================================== */}
      {subTab === 'BOOKMARKS' && (
        <>
          {groupedBookmarks.length === 0 ? (
            <div className="p-12 text-center bg-white border border-[#E9ECEF] rounded-2xl">
              <p className="text-base font-medium text-[#6C757D]">
                {bookmarks.length === 0
                  ? '尚無收藏項目。在解析結果卡片右上角點擊星號即可永久收藏。'
                  : '在目前時間區間或搜尋條件下，沒有符合的收藏項目。'}
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {groupedBookmarks.map(([dateKey, items]) => (
                <div key={dateKey} className="space-y-3">
                  {/* Date Section Header */}
                  <div className="flex items-center justify-between px-1 pb-1.5 border-b border-[#E9ECEF]">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-[#2B303A]">
                        {formatDateWithWeekday(dateKey)}
                      </span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#4F6375]/10 text-[#3D4F5F]">
                        {getRelativeDateBadge(dateKey)}
                      </span>
                    </div>
                    <span className="text-xs text-[#6C757D]">{items.length} 項收藏</span>
                  </div>

                  {/* Cards Grid */}
                  <div className="grid gap-4 sm:grid-cols-2 items-start">
                    <AnimatePresence>
                      {items.map((item) => {
                        const isWord = item.type === 'WORD';
                        const wordData = isWord ? (item.data as WordDefinition) : null;
                        const grammarData = !isWord ? (item.data as GrammarDefinition) : null;
                        const isExpanded = expandedId === item.id;

                        return (
                          <motion.div
                            key={item.id}
                            layout
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95 }}
                            transition={{ duration: 0.2 }}
                            className={`bg-white border rounded-2xl p-5 hover:border-[#CED4DA] hover:shadow-xs transition-all flex flex-col h-fit relative group ${
                              isExpanded
                                ? 'sm:col-span-2 border-[#4F6375]/40 shadow-xs'
                                : 'border-[#E9ECEF]'
                            }`}
                          >
                            {/* Top Bar: Type label, Pitch & Star button */}
                            <div className="flex items-start justify-between gap-3 mb-2">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span
                                  className={`text-xs px-2 py-0.5 rounded font-medium ${
                                    isWord
                                      ? 'bg-[#4F6375]/10 text-[#3D4F5F]'
                                      : 'bg-[#5A6959]/10 text-[#435242]'
                                  }`}
                                >
                                  {isWord ? '單字' : '文法'}
                                </span>
                                {isWord && wordData?.pitchAccent && (
                                  <span className="text-xs text-[#7A6856] bg-[#7A6856]/10 px-2 py-0.5 rounded font-medium">
                                    {wordData.pitchAccent}
                                  </span>
                                )}
                                {isWord && wordData?.partOfSpeech && (
                                  <span className="text-xs text-[#6C757D]">
                                    {wordData.partOfSpeech}
                                  </span>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() => handleToggleBookmarkItem(item)}
                                title="取消收藏"
                                className="p-1.5 text-[#E69D45] hover:text-[#C8822B] hover:scale-110 active:scale-90 transition-all rounded-lg cursor-pointer shrink-0"
                              >
                                <svg
                                  xmlns="http://www.w3.org/2000/svg"
                                  viewBox="0 0 24 24"
                                  fill="currentColor"
                                  className="w-5 h-5"
                                >
                                  <path
                                    fillRule="evenodd"
                                    d="M10.788 3.21c.448-1.077 1.976-1.077 2.424 0l2.082 5.006 5.404.434c1.164.093 1.636 1.545.749 2.305l-4.117 3.527 1.257 5.273c.271 1.136-.964 2.033-1.96 1.425L12 18.354 7.373 21.18c-.996.608-2.231-.29-1.96-1.425l1.257-5.273-4.117-3.527c-.887-.76-.415-2.212.749-2.305l5.404-.434 2.082-5.005Z"
                                    clipRule="evenodd"
                                  />
                                </svg>
                              </button>
                            </div>

                            {/* Main Headings */}
                            <div className="mb-2">
                              <h3 className="text-[19px] font-bold text-[#2B303A] tracking-tight font-jp">
                                {item.title}
                              </h3>
                              {isWord && wordData?.reading && (
                                <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                  <p className="text-sm text-[#6C757D] font-medium font-jp">
                                    {wordData.reading}
                                  </p>
                                  {wordData.romaji && (
                                    <span className="text-xs text-[#868E96] font-mono tracking-wide">
                                      [{wordData.romaji}]
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Saved Date Timestamp */}
                            <div className="mb-3 text-[11px] text-[#868E96]">
                              儲存日期：{formatDateTimeDisplay(item.savedAt)}
                            </div>

                            {/* Connection rule for grammar */}
                            {!isWord && grammarData?.connection && (
                              <div className="mb-3 p-2.5 bg-[#F8F9FA] border border-[#E9ECEF] rounded-xl text-xs text-[#435242] font-jp font-medium">
                                <span className="text-[#6C757D] mr-1">接續：</span>
                                {grammarData.connection}
                              </div>
                            )}

                            {/* Meaning */}
                            <div className="mb-4">
                              <p className="text-sm sm:text-base text-[#2B303A] font-medium leading-relaxed">
                                {isWord ? wordData?.meaning : grammarData?.meaning}
                              </p>
                              {!isWord && grammarData?.explanation && (
                                <p className="text-xs text-[#6C757D] mt-1 leading-relaxed">
                                  {grammarData.explanation}
                                </p>
                              )}
                            </div>

                            {/* Examples Toggle / Display */}
                            <div className="pt-3 border-t border-[#F1F3F5]">
                              <button
                                type="button"
                                onClick={() => setExpandedId(isExpanded ? null : item.id)}
                                className="text-xs font-medium text-[#4F6375] hover:text-[#3D4F5F] flex items-center justify-between w-full cursor-pointer"
                              >
                                <span>{isExpanded ? '收起例句' : '查看例句'}</span>
                                <svg
                                  xmlns="http://www.w3.org/2000/svg"
                                  fill="none"
                                  viewBox="0 0 24 24"
                                  strokeWidth={2}
                                  stroke="currentColor"
                                  className={`w-3.5 h-3.5 transition-transform ${
                                    isExpanded ? 'rotate-180' : ''
                                  }`}
                                >
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d="M19.5 8.25l-7.5 7.5-7.5-7.5"
                                  />
                                </svg>
                              </button>

                              <AnimatePresence>
                                {isExpanded && (
                                  <motion.div
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: 'auto', opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    transition={{ duration: 0.2 }}
                                    className="overflow-hidden mt-3 space-y-3"
                                  >
                                    {isWord && wordData?.examples && wordData.examples.length > 0 ? (
                                      wordData.examples.map((ex, idx) => (
                                        <div
                                          key={idx}
                                          className="p-3 bg-[#F8F9FA] rounded-xl text-xs space-y-1"
                                        >
                                          <p className="font-bold text-[#2B303A] font-jp leading-relaxed">
                                            {ex.sentence}
                                          </p>
                                          {ex.reading && (
                                            <p className="text-[#6C757D] font-jp">{ex.reading}</p>
                                          )}
                                          <p className="text-[#495057] italic">{ex.translation}</p>
                                        </div>
                                      ))
                                    ) : isWord && wordData?.exampleSentence ? (
                                      <div className="p-3 bg-[#F8F9FA] rounded-xl text-xs space-y-1">
                                        <p className="font-bold text-[#2B303A] font-jp leading-relaxed">
                                          {wordData.exampleSentence}
                                        </p>
                                        {wordData.exampleReading && (
                                          <p className="text-[#6C757D] font-jp">
                                            {wordData.exampleReading}
                                          </p>
                                        )}
                                        <p className="text-[#495057] italic">
                                          {wordData.exampleTranslation}
                                        </p>
                                      </div>
                                    ) : !isWord &&
                                      grammarData?.examples &&
                                      grammarData.examples.length > 0 ? (
                                      grammarData.examples.map((ex, idx) => (
                                        <div
                                          key={idx}
                                          className="p-3 bg-[#F8F9FA] rounded-xl text-xs space-y-1"
                                        >
                                          <p className="font-bold text-[#2B303A] font-jp leading-relaxed">
                                            {ex.sentence}
                                          </p>
                                          {ex.reading && (
                                            <p className="text-[#6C757D] font-jp">{ex.reading}</p>
                                          )}
                                          <p className="text-[#495057] italic">{ex.translation}</p>
                                        </div>
                                      ))
                                    ) : (
                                      <p className="text-xs text-[#ADB5BD]">暫無詳細例句</p>
                                    )}
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>
                          </motion.div>
                        );
                      })}
                    </AnimatePresence>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* ==========================================
          SUB-TAB 2: ALL HISTORICAL STUDY RECORDS (NEWEST TO OLDEST)
         ========================================== */}
      {subTab === 'HISTORY' && (
        <>
          {groupedRecords.length === 0 ? (
            <div className="p-12 text-center bg-white border border-[#E9ECEF] rounded-2xl">
              <p className="text-base font-medium text-[#6C757D]">
                {records.length === 0
                  ? '尚無查詢紀錄。在「解析」分頁查詢單字、文法或文章後，系統將自動依 YYYY/MM/DD 日期永久保存於此。'
                  : '在目前篩選條件下，沒有符合的歷史紀錄。'}
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {groupedRecords.map(([dateKey, dayItems]) => (
                <div key={dateKey} className="space-y-2.5">
                  <div className="flex items-center justify-between px-1 pb-1.5 border-b border-[#E9ECEF]">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-[#2B303A]">
                        {formatDateWithWeekday(dateKey)}
                      </span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#4F6375]/10 text-[#3D4F5F]">
                        {getRelativeDateBadge(dateKey)}
                      </span>
                    </div>
                    <span className="text-xs text-[#6C757D]">{dayItems.length} 筆查詢</span>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    {dayItems.map((rec) => (
                      <div
                        key={rec.id}
                        onClick={() => setReviewRecord(rec)}
                        role="button"
                        tabIndex={0}
                        className="p-4 bg-white border border-[#E9ECEF] rounded-2xl hover:border-[#4F6375]/50 hover:shadow-xs transition-all cursor-pointer flex items-start justify-between gap-3 group"
                      >
                        <div className="min-w-0 space-y-1 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                                rec.type === 'WORD'
                                  ? 'bg-[#4F6375]/10 text-[#3D4F5F]'
                                  : rec.type === 'GRAMMAR'
                                  ? 'bg-[#7A6856]/10 text-[#635343]'
                                  : 'bg-[#5A6959]/10 text-[#354334]'
                              }`}
                            >
                              {rec.type === 'WORD' ? '單字' : rec.type === 'GRAMMAR' ? '文法' : '文章'}
                            </span>
                            <span className="text-[11px] text-[#868E96]">
                              儲存日期：{formatDateTimeDisplay(rec.timestamp)}
                            </span>
                          </div>
                          <h4 className="text-[16px] font-bold text-[#2B303A] font-jp truncate group-hover:text-[#4F6375] transition-colors">
                            {rec.term}
                          </h4>
                          {rec.summary && (
                            <p className="text-xs text-[#6C757D] line-clamp-2 leading-relaxed">
                              {rec.summary}
                            </p>
                          )}
                          <span className="inline-block text-[11px] font-medium text-[#4F6375] pt-0.5">
                            點擊查看完整字卡與複習
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => handleDeleteRecord(e, rec.id)}
                          title="刪除此筆紀錄"
                          className="p-1.5 text-[#CED4DA] hover:text-[#8B4848] rounded-lg transition-colors cursor-pointer shrink-0"
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            fill="none"
                            viewBox="0 0 24 24"
                            strokeWidth={1.75}
                            stroke="currentColor"
                            className="w-4 h-4"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M6 18L18 6M6 6l12 12"
                            />
                          </svg>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* ==========================================
          SUB-TAB 3: QUIZ COMPLETION HISTORY
         ========================================== */}
      {subTab === 'QUIZ_HISTORY' && (
        <>
          {quizHistory.length === 0 ? (
            <div className="p-12 text-center bg-white border border-[#E9ECEF] rounded-2xl">
              <p className="text-base font-medium text-[#6C757D]">
                尚無測驗完成紀錄。完成測驗後會自動在此記錄日期與成績。
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {quizHistory.map((qh) => (
                <div
                  key={qh.id}
                  className="bg-white border border-[#E9ECEF] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-[#2B303A]">
                        {formatDateWithWeekday(qh.date)}
                      </span>
                      <span className="text-[11px] text-[#868E96]">
                        {formatDateTimeDisplay(qh.timestamp)}
                      </span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#4F6375]/10 text-[#3D4F5F]">
                        {getRelativeDateBadge(qh.date)}
                      </span>
                    </div>
                    {qh.testedTerms && qh.testedTerms.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                        <span className="text-xs text-[#6C757D]">測驗項目：</span>
                        {qh.testedTerms.slice(0, 8).map((term, idx) => (
                          <span
                            key={idx}
                            className="text-xs px-2 py-0.5 rounded bg-[#F8F9FA] border border-[#E9ECEF] text-[#495057] font-jp"
                          >
                            {term}
                          </span>
                        ))}
                        {qh.testedTerms.length > 8 && (
                          <span className="text-xs text-[#868E96]">
                            等 {qh.testedTerms.length} 項
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right">
                      <div className="text-base font-bold text-[#2B303A]">
                        {qh.correctCount} / {qh.totalQuestions} 題
                      </div>
                      <div className="text-xs text-[#6C757D]">正確率 {qh.scorePercentage}%</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* ==========================================
          MODAL: FULL REVIEW VIEW FOR HISTORICAL STUDY RECORD
         ========================================== */}
      <AnimatePresence>
        {reviewRecord && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setReviewRecord(null)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/40 backdrop-blur-xs"
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0, y: 8 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.96, opacity: 0, y: 8 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-[#F8F9FA] border border-[#E9ECEF] rounded-2xl w-full max-w-3xl max-h-[88vh] overflow-y-auto p-5 sm:p-7 space-y-4 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-4 pb-3 border-b border-[#E9ECEF]">
                <div>
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className="text-xs font-semibold px-2 py-0.5 rounded bg-[#4F6375]/10 text-[#3D4F5F]">
                      歷史複習
                    </span>
                    <span className="text-xs text-[#6C757D]">
                      儲存日期：{formatDateTimeDisplay(reviewRecord.timestamp)}（
                      {getRelativeDateBadge(reviewRecord.date)}）
                    </span>
                  </div>
                  <h3 className="text-[19px] font-bold text-[#2B303A] font-jp">
                    {reviewRecord.term}
                  </h3>
                </div>

                <button
                  type="button"
                  onClick={() => setReviewRecord(null)}
                  className="p-2 rounded-xl text-[#6C757D] hover:text-[#2B303A] hover:bg-white transition-colors cursor-pointer"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth={2}
                    stroke="currentColor"
                    className="w-5 h-5"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              {reviewRecord.type === 'WORD' && Array.isArray(reviewRecord.data) && (
                <div className="grid gap-4 sm:grid-cols-2 items-start">
                  {(reviewRecord.data as WordDefinition[]).map((w, i) => (
                    <WordCard key={w.id || i} data={w} onBookmarkChange={loadAllData} />
                  ))}
                </div>
              )}

              {reviewRecord.type === 'GRAMMAR' && Array.isArray(reviewRecord.data) && (
                <div className="grid gap-4 sm:grid-cols-2 items-start">
                  {(reviewRecord.data as GrammarDefinition[]).map((g, i) => (
                    <GrammarCard key={g.id || i} data={g} onBookmarkChange={loadAllData} />
                  ))}
                </div>
              )}

              {reviewRecord.type === 'READING' &&
                reviewRecord.data &&
                !Array.isArray(reviewRecord.data) && (
                  <ReadingView material={reviewRecord.data as ReadingMaterial} />
                )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
