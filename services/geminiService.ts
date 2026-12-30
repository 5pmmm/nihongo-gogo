import { GoogleGenAI, Type } from "@google/genai";
import {
  WordDefinition,
  QuizQuestion,
  GrammarDefinition,
  ReadingMaterial,
  DiaryAnalysisResult,
  SentenceWord,
} from "../types";

const PRIMARY_MODEL = "gemini-3.8-flash";
const FALLBACK_MODEL = "gemini-3.5-flash-lite";
const DEFAULT_TIMEOUT_MS = 20000;
const QUIZ_TIMEOUT_MS = 50000;

const QUIZ_SYSTEM_INSTRUCTION = `你是嚴謹的 JLPT 日語出題與校對專家。請在生成測驗題 JSON 時，嚴格遵守以下 6 大鐵則，並對每一題執行「輸出前自我檢查（Self-Check）」，有任何一項不合格必須當場修正後才能輸出：

【六大鐵則】
1. 題幹零破梗：question 與 sentence 內嚴禁出現答案、整句平假名讀音或中文翻譯。
2. 嚴禁破壞原文與硬塞助詞（文法／單字填空題）：
   - 從使用者提供的文章或新聞改寫填空題時，挖空處（___）的答案必須是原句本來就存在且唯一的字詞。
   - 嚴禁把原本只有頓號（、）的地方硬改成「の、」或硬塞不存在的助詞（如原文為「東京、大阪」，不可改成「東京 ___ 、大阪」）。
   - 禁止出現多個選項代入都通順（例如「の」與「に」皆通）的模糊題。
   - 挖空處前後字詞必須與正解嚴格無縫銜接，嚴禁漏字（如「勉強 ___ いる」配「を」缺少「して」）或重複字（如「準備 ___ する必要があります」配「する」）。
3. 星號排序題（①＿＿ ②＿＿ ③★＿＿ ④＿＿）三大死規矩：
   - 4 個選項 100% 必須全部用到：選項是把完整句子切出來的 4 個碎片，絕非干擾項；嚴禁多出未用到的詞彙（如「より」「のに」），也不得遺漏任何一塊。
   - 嚴禁與題幹重複：題幹前後文已出現的動詞、詞幹或字詞（如「買いました」「なくなる」「決めました」），絕不可再次出現在選項中（嚴禁「買って買いました」「亡くなくなる」）。
   - 依自然日文文節切分：助詞與接續詞（なら、たら、から、ので、のに、けど、けれど、ながら、ばかり、だけ、まで、が、を、に、へ、で、と、の、は、も）必須附著在前詞尾端，嚴禁拆開黏到下一個選項開頭（應切為「買うなら」＋「どのような」，不可切為「買う」＋「ならどのような」）。
4. 假名讀音與中文翻譯必須 100% 精準：
   - questionReading 必須與完整還原後的句子逐字嚴格對應，外來語片假名必須忠實轉寫為對應平假名（例如「リチウムイオン電池」必須為「りちうむいおんでんち」，嚴禁錯拼為「りちうみおんできせる」），助詞讀音亦不可誤標（如「か」不可標成「じ」）。
   - questionTranslation 必須為自然流暢的繁體中文，不可生硬直譯或語氣矛盾。
5. 嚴謹詳解規格（絕不可敷衍或遺漏任何選項）：
   - 非排序題（單字、文法填空、閱讀理解）：
     (a) answerKeyPoint（【正解關鍵】）：明確指出正確答案的詞性、接續規則（如動詞普通形／過去式後接什麼、自動詞／他動詞搭配什麼助詞）以及在此句中的核心語意。
     (b) optionAnalysis（【選項逐一檢討】）：必須列出其餘 3 個錯誤選項逐一說明為何不能選（例如「『なのに』雖也表轉折，但前面只能接名詞或な形容詞，不能直接接動詞過去式『あった』」），不可略過任何一個錯誤選項。
     (c) synonymComparison（【補充比較】）：若有近義詞或易混淆表達（如 のに/けれど、から/ので、に/で、ため/ように 等）必填，簡短比較語氣、接續或使用情境差異。
   - 星號排序題：explanation 必填【接續結構詳解】，逐段解釋「為什麼前一段必須接在後一段前面」（修飾關係、助詞與動詞的搭配、接回句尾的原因），絕不可只給中文翻譯，也不要自己填寫選項編號 1~4 或 ★ 格位（系統會統一輸出【完整句子】【整句讀音】【中文翻譯】【正確順序】【★ 正確答案】【接續結構詳解】）。
   - 禁止敷衍模板：嚴禁出現「依句意選擇最適合的答案」、「依修飾語置於被修飾語前判斷」、「其餘選項不符文意」這類沒有實質文法價值的通用廢話。
   - 非排序題的文字欄位嚴禁自行寫「故選 3」「應選 2」「第 1 個選項」等編號（系統會依洗牌結果自動標註正確選項編號）。
6. 輸出前強制自我檢查（Self-Check，每題必做）：
   - 檢查 1：把正確選項填回題幹後，是否為 100% 道地、無重複字、無缺字的日文句子？
   - 檢查 2：（填空題若取材自文章）是否保留原句結構而未硬塞不存在的助詞（如把「、」改成「の、」）？
   - 檢查 3：（排序題）4 個選項是否 100% 全部出現在完整句子裡、依自然文節切分、且與題幹無重複？
   - 檢查 4：questionReading 是否有任何假名拼錯或外來語漏音？
   - 檢查 5：非排序題是否完整填寫 answerKeyPoint 與 3 個錯誤選項的 optionAnalysis，且無敷衍模板與編號矛盾？
   若有任一項不合格，必須當場修正後再輸出最終 JSON。`;

const getGeminiApiKey = (): string => {
  const viteKey =
    (typeof import.meta !== "undefined" && (import.meta as any).env?.VITE_GEMINI_API_KEY) || "";
  if (viteKey && viteKey !== "undefined") return viteKey;
  try {
    const procKey =
      typeof process !== "undefined" ? process.env?.GEMINI_API_KEY || process.env?.API_KEY || "" : "";
    if (procKey && procKey !== "undefined") return procKey;
  } catch {
    // Ignore when process is unavailable in browser
  }
  return "";
};

let globalAiInstance: GoogleGenAI | null = null;
let cachedApiKey = "";

const getAiClient = (): GoogleGenAI => {
  const key = getGeminiApiKey();
  if (!key) {
    throw new Error("尚未設定 Gemini API 金鑰（請確認環境變數 VITE_GEMINI_API_KEY）。");
  }
  if (!globalAiInstance || cachedApiKey !== key) {
    globalAiInstance = new GoogleGenAI({ apiKey: key });
    cachedApiKey = key;
  }
  return globalAiInstance;
};

const withTimeout = async <T>(promise: Promise<T>, timeoutMs: number): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error("GEMINI_TIMEOUT"));
    }, timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

const isAuthError = (err: any): boolean => {
  const status = err?.status || err?.code;
  const rawMsg = String(err?.message || err || "");
  return (
    status === 400 ||
    status === 403 ||
    rawMsg.includes("API_KEY_INVALID") ||
    rawMsg.includes("PERMISSION_DENIED") ||
    rawMsg.includes("金鑰")
  );
};

const mapGeminiError = (err: any, actionLabel: string): Error => {
  if (err?.message === "GEMINI_TIMEOUT") {
    return new Error(`${actionLabel}連線逾時，請稍後再試或檢查網路連線。`);
  }

  const rawMsg = String(err?.message || err || "");
  const status = err?.status || err?.code;

  if (status === 429 || rawMsg.includes("RESOURCE_EXHAUSTED") || rawMsg.includes("quota") || rawMsg.includes("429")) {
    return new Error("目前請求太頻繁，請等 1 分鐘後再試。");
  }
  if (isAuthError(err)) {
    return new Error("Gemini API 金鑰無效或未設定，請確認 VITE_GEMINI_API_KEY。");
  }
  if (status === 404 || rawMsg.includes("NOT_FOUND")) {
    return new Error("無法存取指定的 AI 模型，請稍後再試。");
  }
  if (status === 500 || status === 503 || rawMsg.includes("UNAVAILABLE")) {
    return new Error("AI 伺服器暫時忙碌，請稍後幾秒再試。");
  }

  return new Error(rawMsg ? `${actionLabel}失敗：${rawMsg}` : `${actionLabel}失敗，請稍後再試。`);
};

interface GeminiCallOptions {
  systemInstruction?: string;
  temperature?: number;
}

const generateJsonWithModel = async <T>(
  model: string,
  contents: string,
  responseSchema: any,
  timeoutMs: number,
  options?: GeminiCallOptions
): Promise<T> => {
  const client = getAiClient();
  const config: Record<string, any> = {
    responseMimeType: "application/json",
    responseSchema,
  };
  if (options?.systemInstruction) {
    config.systemInstruction = options.systemInstruction;
  }
  if (typeof options?.temperature === "number") {
    config.temperature = options.temperature;
  }
  const response = await withTimeout(
    client.models.generateContent({
      model,
      contents,
      config,
    }),
    timeoutMs
  );

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new Error("AI 回傳內容為空，請稍後再試。");
  }

  return JSON.parse(rawText) as T;
};

/**
 * 單次請求呼叫 AI：優先使用 gemini-3.8-flash；若遇忙碌、失敗或無回應（非金鑰錯誤），自動單次備援切換至 gemini-3.5-flash-lite。
 */
const callGeminiJson = async <T>(
  contents: string,
  responseSchema: any,
  actionLabel: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
  options?: GeminiCallOptions
): Promise<T> => {
  try {
    return await generateJsonWithModel<T>(PRIMARY_MODEL, contents, responseSchema, timeoutMs, options);
  } catch (primaryErr: any) {
    if (isAuthError(primaryErr)) {
      console.error(`[日本語ごご！] ${actionLabel}驗證失敗:`, primaryErr);
      throw mapGeminiError(primaryErr, actionLabel);
    }

    console.warn(
      `[日本語ごご！] ${PRIMARY_MODEL} ${actionLabel}失敗，自動切換備援模型 ${FALLBACK_MODEL}:`,
      primaryErr
    );

    try {
      return await generateJsonWithModel<T>(FALLBACK_MODEL, contents, responseSchema, timeoutMs, options);
    } catch (fallbackErr: any) {
      console.error(`[日本語ごご！] 備援模型 ${FALLBACK_MODEL} ${actionLabel}亦失敗:`, fallbackErr);
      throw mapGeminiError(fallbackErr, actionLabel);
    }
  }
};

// --- LOCALSTORAGE CACHE HELPERS ---
const readLocalCache = <T>(mode: "WORD" | "GRAMMAR" | "READING", query: string): T | null => {
  if (typeof window === "undefined" || !window.localStorage) return null;
  try {
    const key = `gogo_cache_${mode}_${query.trim()}`;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch (e) {
    console.warn("Failed to read localStorage cache:", e);
    return null;
  }
};

const writeLocalCache = <T>(mode: "WORD" | "GRAMMAR" | "READING", query: string, data: T): void => {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    const key = `gogo_cache_${mode}_${query.trim()}`;
    window.localStorage.setItem(key, JSON.stringify(data));
  } catch (e) {
    console.warn("Failed to write localStorage cache:", e);
  }
};

// --- HEPBURN ROMAJI HELPER ---
export const toHepburnRomaji = (kana: string): string => {
  if (!kana) return "";
  const h = kana.replace(/[\u30a1-\u30f6]/g, (m) => String.fromCharCode(m.charCodeAt(0) - 0x60));

  const digraphs: Record<string, string> = {
    きゃ: "kya", きゅ: "kyu", きょ: "kyo",
    しゃ: "sha", しゅ: "shu", しょ: "sho",
    ちゃ: "cha", ちゅ: "chu", ちょ: "cho",
    にゃ: "nya", にゅ: "nyu", にょ: "nyo",
    ひゃ: "hya", ひゅ: "hyu", ひょ: "hyo",
    みゃ: "mya", みゅ: "myu", みょ: "myo",
    りゃ: "rya", りゅ: "ryu", りょ: "ryo",
    ぎゃ: "gya", ぎゅ: "gyu", ぎょ: "gyo",
    じゃ: "ja", じゅ: "ju", じょ: "jo",
    びゃ: "bya", びゅ: "byu", びょ: "byo",
    ぴゃ: "pya", ぴゅ: "pyu", ぴょ: "pyo",
    しぇ: "she", ちぇ: "che", じぇ: "je",
    てぃ: "ti", でぃ: "di", ふぁ: "fa",
    ふぃ: "fi", ふぇ: "fe", ふぉ: "fo",
    うぃ: "wi", うぇ: "we", うぉ: "wo",
  };

  const monographs: Record<string, string> = {
    あ: "a", い: "i", う: "u", え: "e", お: "o",
    か: "ka", き: "ki", く: "ku", け: "ke", こ: "ko",
    さ: "sa", し: "shi", す: "su", せ: "se", そ: "so",
    た: "ta", ち: "chi", つ: "tsu", て: "te", と: "to",
    な: "na", に: "ni", ぬ: "nu", ね: "ne", の: "no",
    は: "ha", ひ: "hi", ふ: "fu", へ: "he", ほ: "ho",
    ま: "ma", み: "mi", む: "mu", め: "me", も: "mo",
    や: "ya", ゆ: "yu", よ: "yo",
    ら: "ra", り: "ri", る: "ru", れ: "re", ろ: "ro",
    わ: "wa", を: "o", ん: "n",
    が: "ga", ぎ: "gi", ぐ: "gu", げ: "ge", ご: "go",
    ざ: "za", じ: "ji", ず: "zu", ぜ: "ze", ぞ: "zo",
    だ: "da", ぢ: "ji", づ: "zu", で: "de", ど: "do",
    ば: "ba", び: "bi", ぶ: "bu", べ: "be", ぼ: "bo",
    ぱ: "pa", ぴ: "pi", ぷ: "pu", ぺ: "pe", ぽ: "po",
    ぁ: "a", ぃ: "i", ぅ: "u", ぇ: "e", ぉ: "o",
  };

  let result = "";
  let i = 0;
  while (i < h.length) {
    if (i + 1 < h.length) {
      const two = h.slice(i, i + 2);
      if (digraphs[two]) {
        result += digraphs[two];
        i += 2;
        continue;
      }
    }
    if (h[i] === "っ") {
      if (i + 1 < h.length) {
        const nextRomaji =
          (i + 2 < h.length && digraphs[h.slice(i + 1, i + 3)]) || monographs[h[i + 1]] || "";
        if (nextRomaji) {
          result += nextRomaji.startsWith("ch") ? "t" : nextRomaji[0];
        }
      }
      i++;
      continue;
    }
    if (h[i] === "ー") {
      const lastChar = result.slice(-1);
      if (/[aeiou]/.test(lastChar)) {
        result += lastChar;
      }
      i++;
      continue;
    }
    result += monographs[h[i]] || h[i];
    i++;
  }
  return result;
};

const formatPitchAccent = (pitch: string | number | undefined): string => {
  const raw = String(pitch ?? "0").trim();
  if (!raw) return "平板型 [0]";
  if (raw.includes("[")) return raw;
  const numMatch = raw.match(/\d+/);
  const num = numMatch ? numMatch[0] : raw;
  if (num === "0") return "平板型 [0]";
  if (num === "1") return "頭高型 [1]";
  return `中高/尾高 [${num}]`;
};

const normalizeWordDefinition = (raw: any, index: number): WordDefinition => {
  const furigana = String(raw.furigana || raw.reading || "").trim();
  const word = String(raw.word || furigana || "").trim();
  const romaji = String(raw.romaji || toHepburnRomaji(furigana || word)).trim();

  const meaningsArray: string[] = Array.isArray(raw.meanings)
    ? raw.meanings.map((m: any) => String(m).trim()).filter(Boolean)
    : raw.meaning
    ? [String(raw.meaning).trim()]
    : [];
  const meaningText = meaningsArray.join("；");

  const pitchVal = String(raw.pitch ?? raw.pitchAccent ?? "0").trim();
  const pitchAccent = formatPitchAccent(pitchVal);

  const examples = Array.isArray(raw.examples)
    ? raw.examples.slice(0, 2).map((ex: any) => ({
        sentence: String(ex?.sentence || "").trim(),
        reading: String(ex?.reading || "").trim(),
        translation: String(ex?.translation || "").trim(),
      }))
    : raw.exampleSentence
    ? [
        {
          sentence: String(raw.exampleSentence).trim(),
          reading: String(raw.exampleReading || "").trim(),
          translation: String(raw.exampleTranslation || "").trim(),
        },
      ]
    : [];

  return {
    id: raw.id || `w-${Date.now()}-${index}`,
    word,
    reading: furigana,
    furigana,
    romaji,
    pitch: pitchVal.replace(/[^\d]/g, "") || pitchVal,
    pitchAccent,
    partOfSpeech: String(raw.partOfSpeech || "").trim(),
    meanings: meaningsArray,
    meaning: meaningText,
    examples,
    exampleSentence: examples[0]?.sentence || "",
    exampleReading: examples[0]?.reading || "",
    exampleTranslation: examples[0]?.translation || "",
  };
};

// --- SCHEMAS ---
const wordDefinitionSchema = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      word: { type: Type.STRING, description: "漢字或原詞" },
      furigana: { type: Type.STRING, description: "平假名讀音" },
      romaji: { type: Type.STRING, description: "赫本式羅馬拼音" },
      meanings: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description: "繁體中文釋義陣列",
      },
      pitch: { type: Type.STRING, description: "重音數字，例如 0, 1, 2" },
      partOfSpeech: { type: Type.STRING, description: "詞性，例如 名詞、五段動詞" },
      examples: {
        type: Type.ARRAY,
        description: "1至2句實用例句",
        items: {
          type: Type.OBJECT,
          properties: {
            sentence: { type: Type.STRING },
            reading: { type: Type.STRING },
            translation: { type: Type.STRING },
          },
          required: ["sentence", "reading", "translation"],
        },
      },
    },
    required: ["word", "furigana", "romaji", "meanings", "pitch", "examples"],
  },
};

const grammarSchema = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      grammarPoint: { type: Type.STRING, description: "文法句型" },
      connection: { type: Type.STRING, description: "接續方式（繁體中文）" },
      meaning: { type: Type.STRING, description: "核心中文語意" },
      explanation: { type: Type.STRING, description: "簡潔用法說明（繁體中文）" },
      examples: {
        type: Type.ARRAY,
        description: "2句實用例句",
        items: {
          type: Type.OBJECT,
          properties: {
            sentence: { type: Type.STRING },
            reading: { type: Type.STRING },
            translation: { type: Type.STRING },
            breakdown: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  word: { type: Type.STRING },
                  reading: { type: Type.STRING },
                  meaning: { type: Type.STRING },
                },
                required: ["word", "reading", "meaning"],
              },
            },
          },
          required: ["sentence", "reading", "translation"],
        },
      },
    },
    required: ["grammarPoint", "connection", "meaning", "explanation", "examples"],
  },
};

const readingSchema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: "文章標題" },
    content: { type: Type.STRING, description: "日文原文" },
    translation: { type: Type.STRING, description: "繁體中文翻譯" },
    tokens: {
      type: Type.ARRAY,
      description: "重點單字與文法",
      items: {
        type: Type.OBJECT,
        properties: {
          text: { type: Type.STRING },
          dictionaryForm: { type: Type.STRING },
          reading: { type: Type.STRING },
          meaning: { type: Type.STRING },
          type: { type: Type.STRING, enum: ["VOCAB", "GRAMMAR"] },
          jlpt: { type: Type.STRING, enum: ["N5", "N4", "N3", "N2", "N1", "Unknown"] },
          partOfSpeech: { type: Type.STRING },
          pitchAccent: { type: Type.STRING },
          exampleSentence: { type: Type.STRING },
          exampleReading: { type: Type.STRING },
          exampleTranslation: { type: Type.STRING },
        },
        required: [
          "text",
          "dictionaryForm",
          "reading",
          "meaning",
          "type",
          "jlpt",
          "exampleSentence",
          "exampleReading",
          "exampleTranslation",
        ],
      },
    },
  },
  required: ["title", "content", "translation", "tokens"],
};

const quizSchema = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      id: { type: Type.STRING },
      type: { type: Type.STRING, enum: ["vocab", "grammar", "ordering", "reading"] },
      context: { type: Type.STRING, description: "僅 reading 題型填寫 80~120 字獨立日文短文，其餘題型留空字串" },
      instruction: { type: Type.STRING, description: "JLPT 作答指示語" },
      question: { type: Type.STRING, description: "題幹句子（漢字讀音用【漢字】標記底線、填空用 ___ 且底線前後與句中絕不可重複出現 options 內的詞彙或正解、重組用 ①＿＿ ②＿＿ ③★＿＿ ④＿＿）" },
      targetWord: {
        type: Type.STRING,
        description: "僅劃線題（漢字讀音題或下線部語意題）必填：題幹中要畫底線的目標日文詞彙（如「穏やかな」或「性能」），須與題幹內文字完全一致",
      },
      sentence: {
        type: Type.STRING,
        description: "重組題專用：含前置語境 + 緊鄰的「①＿＿ ②＿＿ ③★＿＿ ④＿＿」+ 完整句尾結語。前置語境與句尾結語中的任何字詞／動詞／詞幹（如「なくなる」「決めました」）嚴禁重複出現在 orderedSegments 中（不可出現「亡く」＋「なくなる」）。參考文章時須保留原文章完整句首與句尾，絕不可擅自斷句加上句號，亦不可將選項詞段寫在 ①②③④ 之間或洩漏於 ④ 後方",
      },
      orderedSegments: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description: "僅 ordering 題型必填：依①→②→③→④正確文法順序排列的 4 個互異純詞段。這 4 個詞段是把完整句子切開後的碎片（絕非干擾項），4 個詞段 100% 都必須拼回句子中，不多一字、不少一字；須依自然日文文節切分，助詞與接續詞如 なら、から、ので、けど 等必須附屬於前詞，嚴禁拆開黏到下一個詞段開頭；不可含編號與句尾句號、不可與題幹前後文重複任何詞幹或動詞",
      },
      starSlot: {
        type: Type.INTEGER,
        description: "僅 ordering 題型必填：★ 所在空格編號（1~4 的整數，例如 3 代表 ③★＿＿）",
      },
      scrambleItems: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description: "重組題專用：僅能放入 orderedSegments 打亂後的「同一組」4 個純詞段，嚴禁加入任何多餘干擾詞（如未用到的 より、のに）",
      },
      verifiedFullSentence: {
        type: Type.STRING,
        description: "將正確答案（或4個順序詞段）直接代入題幹後形成的完整日文句，用以確保 4 個詞段 100% 全數用到、無漏字（如缺少して）、無多餘干擾詞、無重複動詞／詞幹（如「買って買いました」「亡くなくなる」）且文法完全正確",
      },
      questionReading: { type: Type.STRING, description: "與完整句子 100% 逐字對應的平假名讀音（片假名外來語須忠實轉寫，如 リチウムイオン電池 → りちうむいおんでんち，嚴禁錯拼、漏音或亂碼）" },
      questionTranslation: { type: Type.STRING, description: "自然流暢、語意無矛盾的完整句子繁體中文翻譯" },
      options: { type: Type.ARRAY, items: { type: Type.STRING }, description: "一般選擇題為 4 個互異純文字選項；重組題（ordering）必須「嚴格等於」orderedSegments 打亂後的 4 個完整句子碎片（100% 全部拼回句子，嚴禁塞入干擾詞），無 A/1 前綴、無結尾句號" },
      correctAnswerIndex: { type: Type.INTEGER, description: "正解索引 0~3" },
      explanation: { type: Type.STRING, description: "繁體中文詳解。排序題必填【接續結構詳解】：逐段說明「為什麼前一段必須接在後一段前面」（修飾關係、助詞與動詞搭配、接回句尾的原因），嚴禁只給翻譯或罐頭廢話，嚴禁寫選項編號 1~4 或 ★；非排序題請搭配 answerKeyPoint、optionAnalysis 與 synonymComparison 完整撰寫" },
      answerKeyPoint: {
        type: Type.STRING,
        description: "僅非排序題（vocab／grammar／reading）必填：【正解關鍵】內容，明確指出正確答案的詞性、接續規則（如動詞普通形／過去式後接什麼、自動詞／他動詞搭配什麼助詞）以及在此句中的核心語意；禁止寫選項編號與罐頭廢話",
      },
      optionAnalysis: {
        type: Type.ARRAY,
        description: "僅非排序題（vocab／grammar／reading）必填：【選項逐一檢討】，必須列出其餘 3 個錯誤選項逐一說明為何不能選（不可遺漏任何一個錯誤選項，禁止敷衍套話）",
        items: {
          type: Type.OBJECT,
          properties: {
            optionText: {
              type: Type.STRING,
              description: "錯誤選項的純文字（須與 options 內文字完全一致，無編號前綴）",
            },
            reason: {
              type: Type.STRING,
              description: "具體說明此選項為何不能選（例如詞性／接續限制／自動詞與他動詞搭配／讀音錯誤／原文事實不符等）",
            },
          },
          required: ["optionText", "reason"],
        },
      },
      synonymComparison: {
        type: Type.STRING,
        description: "選填（若選項或題目含近義詞／易混淆詞如 のに/けれど、から/ので、に/で、ため/ように 時必填）：【補充比較】內容，簡短比較兩者在語氣、接續或使用情境上的細微差異；無則留空字串",
      },
    },
    required: [
      "id",
      "type",
      "instruction",
      "question",
      "verifiedFullSentence",
      "questionReading",
      "questionTranslation",
      "options",
      "correctAnswerIndex",
      "explanation",
    ],
  },
};

// ==========================================
// 1. 單字查詢（LocalStorage 快取 + 單次 AI 解析）
// ==========================================
export const fetchWordDefinitions = async (query: string): Promise<WordDefinition[]> => {
  const queryStr = query.trim();
  if (!queryStr) return [];

  const cached = readLocalCache<WordDefinition[]>("WORD", queryStr);
  if (Array.isArray(cached) && cached.length > 0) {
    return cached.map((item, idx) => normalizeWordDefinition(item, idx));
  }

  const prompt = `解析日文單字：「${queryStr}」。
請用繁體中文精簡輸出：word(原詞)、furigana(平假名)、romaji(羅馬拼音)、meanings(中文釋義陣列)、pitch(重音數字)、partOfSpeech(詞性)、examples(1~2句日文例句含 reading 與繁中 translation)。嚴禁 Emoji。`;

  const rawList = await callGeminiJson<any[]>(prompt, wordDefinitionSchema, "單字解析");
  if (!Array.isArray(rawList) || rawList.length === 0) {
    throw new Error(`找不到「${queryStr}」的日文解析結果，請確認輸入內容後再試。`);
  }

  const formatted = rawList.map((item, idx) => normalizeWordDefinition(item, idx));
  writeLocalCache("WORD", queryStr, formatted);
  return formatted;
};

export const lookupJapanese = fetchWordDefinitions;

// ==========================================
// 2. 文法解析（LocalStorage 快取 + 單次 AI 解析）
// ==========================================
export const fetchGrammarDetails = async (grammarInput: string): Promise<GrammarDefinition[]> => {
  const queryStr = grammarInput.trim();
  if (!queryStr) return [];

  const cached = readLocalCache<GrammarDefinition[]>("GRAMMAR", queryStr);
  if (Array.isArray(cached) && cached.length > 0) {
    return cached;
  }

  const prompt = `解析日文文法：「${queryStr}」。
請以繁體中文精簡提供：grammarPoint(句型)、connection(接續方式)、meaning(核心語意)、explanation(用法說明)、examples(2句例句含 sentence、reading、translation 與 2~3 個 breakdown 重點單字)。嚴禁 Emoji。`;

  const data = await callGeminiJson<any[]>(prompt, grammarSchema, "文法解析");
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error(`找不到「${queryStr}」的文法解析結果，請確認輸入內容後再試。`);
  }

  const formatted: GrammarDefinition[] = data.map((d, i) => ({
    ...d,
    id: d.id || `g-${Date.now()}-${i}`,
  }));

  writeLocalCache("GRAMMAR", queryStr, formatted);
  return formatted;
};

// ==========================================
// 3. 文章解析（LocalStorage 快取 + 單次 AI 解析）
// ==========================================
export const analyzeReadingText = async (input: string): Promise<ReadingMaterial> => {
  const queryStr = input.trim();
  if (!queryStr) {
    throw new Error("請輸入欲解析的日文文章。");
  }

  const cached = readLocalCache<ReadingMaterial>("READING", queryStr);
  if (cached && cached.content) {
    return cached;
  }

  const prompt = `解析以下日文文章（繁體中文、精簡清晰、嚴禁 Emoji）：
「${queryStr}」
提供 title、content(原文)、translation(繁中翻譯)，並萃取重點單字(VOCAB)與文法(GRAMMAR)至 tokens（含 dictionaryForm, reading, meaning, jlpt, partOfSpeech, pitchAccent 及 1 句簡短例句）。`;

  const data = await callGeminiJson<Omit<ReadingMaterial, "id">>(prompt, readingSchema, "文章解析");
  if (!data || !data.content) {
    throw new Error("文章解析回傳格式不完整，請稍後再試。");
  }

  const formatted: ReadingMaterial = {
    ...data,
    id: `r-${Date.now()}`,
  };

  writeLocalCache("READING", queryStr, formatted);
  return formatted;
};

// ==========================================
// 4. 輔助查詢（句中單字、推薦詞彙/文法/文章）
// ==========================================
export const fetchSentenceVocabulary = async (sentence: string): Promise<SentenceWord[]> => {
  const schema = {
    type: Type.ARRAY,
    items: {
      type: Type.OBJECT,
      properties: {
        word: { type: Type.STRING },
        reading: { type: Type.STRING },
        meaning: { type: Type.STRING },
      },
      required: ["word", "reading", "meaning"],
    },
  };
  const prompt = `從日文例句「${sentence.trim()}」萃取 2~5 個重點單字（原形、平假名、繁中釋義，無 Emoji）。`;
  return callGeminiJson<SentenceWord[]>(prompt, schema, "例句詞彙拆解");
};

export const fetchRecommendedWords = async (
  level: string,
  count: number,
  exclude: string[] = [],
  category?: string
): Promise<WordDefinition[]> => {
  const catText = category ? `、主題「${category}」` : "";
  const excludeText = exclude.length > 0 ? `，排除：[${exclude.slice(0, 30).join(",")}]` : "";
  const prompt = `推薦 ${count} 個 JLPT ${level}${catText}實用單字${excludeText}。回傳 word, furigana, romaji, meanings(繁中), pitch, partOfSpeech, examples(1~2句)，無 Emoji。`;
  const rawList = await callGeminiJson<any[]>(prompt, wordDefinitionSchema, "推薦單字");
  return rawList.map((item, idx) => normalizeWordDefinition(item, idx));
};

export const fetchRecommendedGrammar = async (
  level: string,
  count: number,
  exclude: string[]
): Promise<GrammarDefinition[]> => {
  const excludeText = exclude.length > 0 ? `，排除：[${exclude.slice(0, 30).join(",")}]` : "";
  const prompt = `推薦 ${count} 個 JLPT ${level} 實用文法${excludeText}。繁體中文解說與2句例句，無 Emoji。`;
  const data = await callGeminiJson<any[]>(prompt, grammarSchema, "推薦文法");
  return data.map((d, i) => ({ ...d, id: `g-rec-${Date.now()}-${i}` }));
};

export const generateRecommendedReading = async (level: string): Promise<ReadingMaterial> => {
  const prompt = `創作一篇適合 JLPT ${level} 的日文短文（100~150字），附繁中標題、翻譯與重點 tokens，無 Emoji。`;
  const data = await callGeminiJson<Omit<ReadingMaterial, "id">>(prompt, readingSchema, "推薦閱讀");
  return { ...data, id: `r-rec-${Date.now()}` };
};

// ==========================================
// 5. 極簡測驗出題（單次請求直接生成指定題數，避免超時或爆 RPM）
// ==========================================
export interface DailyStudyQuizItem {
  type: "WORD" | "GRAMMAR" | "READING";
  term: string;
  summary?: string;
  detail?: string;
  content?: string;
}

const trimAtSentenceBoundary = (text: string, maxLen: number): string => {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  const slice = clean.slice(0, maxLen);
  const lastEnd = Math.max(
    slice.lastIndexOf("。"),
    slice.lastIndexOf("！"),
    slice.lastIndexOf("？"),
    slice.lastIndexOf("\n")
  );
  if (lastEnd >= Math.floor(maxLen * 0.4)) {
    return slice.slice(0, lastEnd + 1).trim();
  }
  return slice.trim();
};

const buildCompactStudyContext = (
  items: DailyStudyQuizItem[]
): { summaryText: string; articleText: string; articleTexts: string[] } => {
  const terms: string[] = [];
  const articleTexts: string[] = [];

  for (const it of items) {
    if (it.type === "READING" && it.content) {
      const fullClean = it.content.trim();
      if (fullClean) {
        articleTexts.push(fullClean);
      }
      terms.push(`[文章] ${it.term}`);
    } else {
      terms.push(
        `[${it.type === "GRAMMAR" ? "文法" : "單字"}] ${it.term}${it.summary ? `(${it.summary.slice(0, 30)})` : ""}`
      );
    }
  }

  const combinedArticle = articleTexts
    .map((txt) => trimAtSentenceBoundary(txt, 1600))
    .join("\n\n");

  return {
    summaryText: terms.slice(0, 20).join("、"),
    articleText: trimAtSentenceBoundary(combinedArticle, 2400),
    articleTexts,
  };
};

const cleanSegmentText = (text: string): string =>
  String(text || "")
    .replace(/^(?:[A-Da-d1-4][.、):-]|[①②③④])\s*/, "")
    .replace(/[。.\s]+$/, "")
    .trim();

const normalizeOptionCompareKey = (text: string): string =>
  cleanSegmentText(text)
    .replace(/[\s　]+/g, "")
    .replace(/[「」『』【】（）()、,，。．.]/g, "")
    .trim();

const escapeRegExp = (str: string): string =>
  str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const ORDERING_PERMUTATIONS: number[][] = [
  [2, 0, 3, 1],
  [1, 3, 0, 2],
  [3, 0, 1, 2],
  [2, 3, 0, 1],
  [1, 0, 3, 2],
  [3, 2, 0, 1],
];

const OPTION_PERMUTATIONS: number[][] = [
  [1, 2, 3, 0],
  [2, 0, 1, 3],
  [3, 1, 0, 2],
  [0, 3, 2, 1],
  [2, 3, 1, 0],
  [1, 3, 0, 2],
];

const KANA_VOICING_SWAP: Record<string, string[]> = {
  か: ["が"], き: ["ぎ"], く: ["ぐ"], け: ["げ"], こ: ["ご"],
  が: ["か"], ぎ: ["き"], ぐ: ["く"], げ: ["け"], ご: ["こ"],
  さ: ["ざ"], し: ["じ"], す: ["ず"], せ: ["ぜ"], そ: ["ぞ"],
  ざ: ["さ"], じ: ["し"], ず: ["す"], ぜ: ["せ"], ぞ: ["そ"],
  た: ["だ"], ち: ["ぢ", "じ"], つ: ["づ"], て: ["で"], と: ["ど"],
  だ: ["た"], ぢ: ["ち"], づ: ["つ"], で: ["て"], ど: ["と"],
  は: ["ば", "ぱ"], ひ: ["び", "ぴ"], ふ: ["ぶ", "ぷ"], へ: ["べ", "ぺ"], ほ: ["ぼ", "ぽ"],
  ば: ["は", "ぱ"], び: ["ひ", "ぴ"], ぶ: ["ふ", "ぷ"], べ: ["へ", "ぺ"], ぼ: ["ほ", "ぽ"],
  ぱ: ["は", "ば"], ぴ: ["ひ", "び"], ぷ: ["ふ", "ぶ"], ぺ: ["へ", "べ"], ぽ: ["ほ", "ぼ"],
};

const KANA_ROW_NEIGHBORS: Record<string, string[]> = {
  あ: ["お", "い"], い: ["え", "あ"], う: ["お", "あ"], え: ["い", "あ"], お: ["う", "あ"],
  か: ["こ", "く"], き: ["け", "く"], く: ["こ", "か"], け: ["き", "か"], こ: ["く", "か"],
  さ: ["そ", "し"], し: ["せ", "す"], す: ["そ", "し"], せ: ["し", "さ"], そ: ["す", "さ"],
  た: ["と", "ち"], ち: ["て", "し"], つ: ["と", "す"], て: ["ち", "た"], と: ["つ", "た"],
  な: ["の", "に"], に: ["ね", "な"], ぬ: ["の", "ね"], ね: ["に", "な"], の: ["ぬ", "な"],
  は: ["ほ", "ふ"], ひ: ["へ", "ひ"], ふ: ["ほ", "は"], へ: ["ひ", "は"], ほ: ["ふ", "は"],
  ま: ["も", "み"], み: ["め", "ま"], む: ["も", "ま"], め: ["み", "ま"], も: ["む", "ま"],
  ら: ["ろ", "り"], り: ["れ", "ら"], る: ["ろ", "ら"], れ: ["り", "ら"], ろ: ["る", "ら"],
};

const generateKanaDistractorCandidates = (base: string): string[] => {
  const candidates: string[] = [];
  const push = (val: string) => {
    const cleaned = val.trim();
    if (cleaned && cleaned !== base && !candidates.includes(cleaned)) {
      candidates.push(cleaned);
    }
  };

  // 1. 長音與二重母音常見誤讀變化
  const vowelPairs: [RegExp, string][] = [
    [/([こそとのほもよろごぞどぼぽしょじょちょにょひょみょりょ])う/g, "$1"],
    [/([けせてねへめれげぜでべぺ])い/g, "$1"],
    [/([こそとのほもよろごぞどぼぽ])(?!う)/g, "$1う"],
    [/([けせてねへめれげぜでべぺ])(?!い)/g, "$1い"],
    [/しょう/g, "じょう"],
    [/じょう/g, "しょう"],
    [/ちょう/g, "じょう"],
    [/きょう/g, "こう"],
    [/りょう/g, "ろう"],
    [/せい/g, "さい"],
  ];
  for (const [regex, replacement] of vowelPairs) {
    if (regex.test(base)) {
      push(base.replace(regex, replacement));
    }
  }

  // 2. 清濁音・半濁音替換
  const chars = Array.from(base);
  for (let i = 0; i < chars.length; i++) {
    const swaps = KANA_VOICING_SWAP[chars[i]];
    if (swaps) {
      for (const sw of swaps) {
        const next = [...chars];
        next[i] = sw;
        push(next.join(""));
      }
    }
  }

  // 3. 促音（っ）或鼻音（ん）差異
  if (base.includes("っ")) {
    push(base.replace("っ", ""));
  } else if (chars.length >= 3) {
    push(`${chars[0]}っ${chars.slice(1).join("")}`);
  }

  // 4. 五十音同行相鄰假名微調（保底防撞）
  for (let i = 0; i < chars.length; i++) {
    const neighbors = KANA_ROW_NEIGHBORS[chars[i]];
    if (neighbors) {
      for (const nb of neighbors) {
        const next = [...chars];
        next[i] = nb;
        push(next.join(""));
      }
    }
  }

  return candidates;
};

const synthesizeDistinctDistractor = (
  correctText: string,
  questionType: string,
  seenKeys: Set<string>,
  seedIndex: number
): string => {
  const isKanaOnly = /^[\u3040-\u309F\u30A0-\u30FFー]+$/.test(correctText);

  if (isKanaOnly) {
    const kanaCandidates = generateKanaDistractorCandidates(correctText);
    for (const cand of kanaCandidates) {
      const k = normalizeOptionCompareKey(cand);
      if (k && !seenKeys.has(k)) {
        return cand;
      }
    }
    const suffixes = ["く", "き", "し", "ち", "る", "ん", "う"];
    for (let i = 0; i < suffixes.length; i++) {
      const cand = `${correctText}${suffixes[(seedIndex + i) % suffixes.length]}`;
      const k = normalizeOptionCompareKey(cand);
      if (!seenKeys.has(k)) return cand;
    }
  }

  if (questionType === "grammar" || correctText.length <= 3) {
    const particles = [
      "に", "で", "を", "が", "は", "へ", "と", "から", "まで", "より",
      "ので", "のに", "ため", "ほど", "ばかり", "だけ", "しか", "ながら",
    ];
    for (let i = 0; i < particles.length; i++) {
      const p = particles[(seedIndex + i) % particles.length];
      const k = normalizeOptionCompareKey(p);
      if (!seenKeys.has(k)) return p;
    }
  }

  const morphSwaps: [RegExp, string][] = [
    [/ます$/, "ません"],
    [/ません$/, "ました"],
    [/ました$/, "ませんでした"],
    [/ている$/, "てある"],
    [/てある$/, "ている"],
    [/ておく$/, "てみる"],
    [/てみる$/, "てしまう"],
    [/ない$/, "なかった"],
    [/なかった$/, "ない"],
    [/できる$/, "できない"],
    [/べきだ$/, "はずだ"],
    [/はずだ$/, "わけだ"],
    [/のだ$/, "からだ"],
  ];
  for (const [re, rep] of morphSwaps) {
    if (re.test(correctText)) {
      const cand = correctText.replace(re, rep);
      const k = normalizeOptionCompareKey(cand);
      if (k && !seenKeys.has(k)) return cand;
    }
  }

  const fallbackPool = [
    "ことにする", "ようにする", "わけではない", "とは限らない",
    "てしまう", "てみる", "について", "によって",
  ];
  for (let i = 0; i < fallbackPool.length; i++) {
    const cand = fallbackPool[(seedIndex + i) % fallbackPool.length];
    const k = normalizeOptionCompareKey(cand);
    if (!seenKeys.has(k)) return cand;
  }

  return `${correctText}（誤）`;
};

const deduplicateAndShuffleOptions = (
  rawOptions: string[],
  rawCorrectIdx: number,
  questionType: string,
  seed: number
): { options: string[]; correctAnswerIndex: number } => {
  const cleaned = rawOptions.slice(0, 4).map(cleanSegmentText).filter(Boolean);
  const safeIdx = rawCorrectIdx >= 0 && rawCorrectIdx < cleaned.length ? rawCorrectIdx : 0;
  const correctText = cleaned[safeIdx] || cleaned[0] || "該当なし";

  const seenKeys = new Set<string>([normalizeOptionCompareKey(correctText)]);
  const uniqueDistractors: string[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const opt = cleaned[i];
    const key = normalizeOptionCompareKey(opt);
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);
    uniqueDistractors.push(opt);
  }

  let attempts = 0;
  while (uniqueDistractors.length < 3 && attempts < 10) {
    const cand = synthesizeDistinctDistractor(correctText, questionType, seenKeys, seed + attempts);
    const key = normalizeOptionCompareKey(cand);
    if (key && !seenKeys.has(key)) {
      seenKeys.add(key);
      uniqueDistractors.push(cand);
    }
    attempts++;
  }

  const baseFour = [correctText, ...uniqueDistractors.slice(0, 3)];
  if (baseFour.length === 4) {
    const perm = OPTION_PERMUTATIONS[Math.abs(seed) % OPTION_PERMUTATIONS.length];
    const shuffled = perm.map((pIdx) => baseFour[pIdx]);
    return {
      options: shuffled,
      correctAnswerIndex: shuffled.indexOf(correctText),
    };
  }

  return {
    options: baseFour,
    correctAnswerIndex: 0,
  };
};

const detectStarSlotIndex = (sentenceText: string, declaredSlot?: number): number => {
  if (/①\s*★|★\s*①/.test(sentenceText)) return 0;
  if (/②\s*★|★\s*②/.test(sentenceText)) return 1;
  if (/③\s*★|★\s*③/.test(sentenceText)) return 2;
  if (/④\s*★|★\s*④/.test(sentenceText)) return 3;

  if (sentenceText.includes("★")) {
    const markers = ["①", "②", "③", "④"];
    const present = markers.map((m) => sentenceText.includes(m));
    const missingIdx = present.findIndex((has) => !has);
    if (missingIdx !== -1 && present.filter(Boolean).length === 3) {
      return missingIdx;
    }
  }

  if (typeof declaredSlot === "number" && declaredSlot >= 1 && declaredSlot <= 4) {
    return declaredSlot - 1;
  }
  return 2; // 預設第 3 格 ③★＿＿
};

const stripLeakedSegmentFromTail = (tail: string, segments: string[]): string => {
  const trimmed = tail.trim();
  if (!trimmed) return "";
  const matchPunct = trimmed.match(/^([\s\S]*?)([。．.？！?!]*)$/);
  let body = (matchPunct?.[1] || "").trim();
  const punct = matchPunct?.[2] || "";

  let changed = true;
  while (changed && body) {
    changed = false;
    for (const seg of segments) {
      if (!seg) continue;
      if (body === seg) {
        body = "";
        changed = true;
        break;
      }
      if (seg.length >= 2 && body.startsWith(seg)) {
        body = body.slice(seg.length).replace(/^[、,\s]+/, "").trim();
        changed = true;
        break;
      }
      if (seg.length === 1 && body.startsWith(seg) && /^\s/.test(body.slice(1))) {
        body = body.slice(1).trim();
        changed = true;
        break;
      }
    }
  }

  return body ? `${body}${punct}` : punct;
};

const recoverSentenceFromArticles = (
  orderedSegs: string[],
  currentPrefix: string,
  currentSuffix: string,
  articleTexts: string[]
): { prefix: string; suffix: string; matched: boolean } => {
  if (!articleTexts.length || orderedSegs.length !== 4) {
    return { prefix: currentPrefix, suffix: currentSuffix, matched: false };
  }

  const pattern = new RegExp(orderedSegs.map(escapeRegExp).join("[\\s、,，]*"));

  for (const article of articleTexts) {
    if (!article) continue;
    const match = article.match(pattern);
    if (!match || match.index === undefined) continue;

    const matchStart = match.index;
    const matchEnd = matchStart + match[0].length;

    // 往回尋找原文章該句子的起始位置（遇到句號、驚嘆號、問號或換行停止）
    let sentenceStart = 0;
    for (let i = matchStart - 1; i >= 0; i--) {
      if (article[i] === "。" || article[i] === "！" || article[i] === "？" || article[i] === "\n") {
        sentenceStart = i + 1;
        break;
      }
    }

    // 往後尋找原文章該句子的結束位置（包含原句句尾「。」或標點）
    let sentenceEnd = article.length;
    for (let i = matchEnd; i < article.length; i++) {
      if (article[i] === "。" || article[i] === "！" || article[i] === "？") {
        sentenceEnd = i + 1;
        break;
      }
      if (article[i] === "\n") {
        sentenceEnd = i;
        break;
      }
    }

    const origPrefix = article.slice(sentenceStart, matchStart).trim();
    const origSuffix = article.slice(matchEnd, sentenceEnd).trim();

    let nextPrefix = currentPrefix;
    const normCurrentPrefix = currentPrefix.replace(/[、,，\s]/g, "");
    const normOrigPrefix = origPrefix.replace(/[、,，\s]/g, "");

    if (!normCurrentPrefix && origPrefix) {
      nextPrefix = origPrefix;
    } else if (
      origPrefix &&
      normOrigPrefix.includes(normCurrentPrefix) &&
      !currentPrefix.includes("。")
    ) {
      nextPrefix = origPrefix;
    }

    // 只要原文句尾有內容，一律還原原文章完整句尾，避免擅自截斷加上「。」
    const nextSuffix = origSuffix || currentSuffix;
    return { prefix: nextPrefix, suffix: nextSuffix, matched: true };
  }

  return { prefix: currentPrefix, suffix: currentSuffix, matched: false };
};

const recoverSuffixFromExplanation = (
  orderedSegs: string[],
  explanation: string
): string => {
  if (!explanation || orderedSegs.length !== 4) return "";
  const pattern = new RegExp(
    `${orderedSegs.map(escapeRegExp).join("[\\s、,，]*")}([^」』\n]{1,30}[。！？])`
  );
  const m = explanation.match(pattern);
  return m?.[1]?.trim() || "";
};

const assembleOrderingSentence = (
  prefix: string,
  slotsStr: string,
  suffix: string
): string => {
  const parts: string[] = [];
  if (prefix) parts.push(prefix.trim());
  parts.push(slotsStr);
  const cleanSuffix = suffix.trim();
  if (cleanSuffix) {
    if (/^[。．.？！?!]/.test(cleanSuffix)) {
      return `${parts.join(" ")}${cleanSuffix}`;
    }
    parts.push(cleanSuffix);
  }
  return parts.join(" ");
};

const preventOrderingDuplicateVerb = (
  orderedSegs: string[],
  suffix: string
): string => {
  if (orderedSegs.length !== 4 || !suffix) return suffix;
  const s3 = orderedSegs[3];
  let cleanSuffix = suffix.trim();

  // 1. 清除邊界重複助詞（如「を」+「を...」、「に」+「に...」）
  if (
    s3.length > 0 &&
    /[をがにへでとはも]$/.test(s3) &&
    cleanSuffix.startsWith(s3[s3.length - 1])
  ) {
    cleanSuffix = cleanSuffix.slice(1).trim();
  }

  // 1b. 處理特定詞幹重複（如「亡く」＋「なくなる。」→「亡く」＋「なる。」、「無く」＋「なくなる。」→「無く」＋「なる。」）
  if (/(?:亡く|無く|なく)$/.test(s3) && /^なく(な[らりるれろっ])/.test(cleanSuffix)) {
    return cleanSuffix.slice(2).trim();
  }

  // 1c. 處理完全重複的尾端詞段／前綴字串（如「決める」＋「決める。」或「なくなる」＋「なくなる。」）
  if (s3.length >= 2 && cleanSuffix.startsWith(s3)) {
    const rest = cleanSuffix.slice(s3.length).trim();
    return rest || "。";
  }

  // 1d. 處理漢字詞幹重複（如「亡くなる」＋「なくなる。」「決め」＋「決めました。」）
  const s3KanjiPrefix = s3.match(/([\u4E00-\u9FFF々]{1,4})[ぁ-ん]{0,3}$/);
  if (s3KanjiPrefix && s3KanjiPrefix[1]) {
    const k = s3KanjiPrefix[1];
    if (cleanSuffix.startsWith(k) && k.length >= 1) {
      const overlapRe = new RegExp(`^${escapeRegExp(k)}[ぁ-ん]{1,5}([。．.？！?!]*)$`);
      if (overlapRe.test(cleanSuffix) && s3.endsWith(cleanSuffix.replace(/[。．.？！?!]+$/, ""))) {
        const punct = cleanSuffix.match(/[。．.？！?!]+$/)?.[0] || "。";
        return punct;
      }
    }
  }

  // 2. 處理サ變動詞重複（如「勉強して」＋「勉強しています。」→「勉強して」＋「います。」）
  const suruTeMatch = s3.match(/([\u4E00-\u9FFF]{1,4})して$/);
  if (suruTeMatch) {
    const k = suruTeMatch[1];
    if (cleanSuffix.startsWith(`${k}しています`) || cleanSuffix.startsWith(`${k}している`) || cleanSuffix.startsWith(`${k}していた`) || cleanSuffix.startsWith(`${k}していました`)) {
      return cleanSuffix.slice(k.length + 2).trim();
    }
    const suruEndMatch = cleanSuffix.match(new RegExp(`^${escapeRegExp(k)}し(ます|ました|ません|ませんでした|た|る)([。．.？！?!]*)$`));
    if (suruEndMatch) {
      const form = suruEndMatch[1];
      const punct = suruEndMatch[2] || "。";
      const mapForm: Record<string, string> = {
        ます: "います",
        ました: "いました",
        ません: "いません",
        ませんでした: "いませんでした",
        た: "いた",
        る: "いる",
      };
      return `${mapForm[form] || "います"}${punct}`;
    }
  }

  // 3. 處理一般動詞て形與句尾動詞重複（如「買って」＋「買いました。」→「買って」＋「いました。」）
  const teVerbMatch = s3.match(/([\u4E00-\u9FFF]{1,3})(?:って|いて|いで|して|んで|びて|みて|ぎて|えて|けて|せて|ねて|べて|めて|れて|て|で)$/);
  if (teVerbMatch) {
    const k = teVerbMatch[1];
    const dupVerbMatch = cleanSuffix.match(
      new RegExp(`^${escapeRegExp(k)}[あ-ん]{0,4}?(います|いました|いません|いませんでした|ます|ました|ません|ませんでした|る|た|ない|なかった)([。．.？！?!]*)$`)
    );
    if (dupVerbMatch) {
      const ending = dupVerbMatch[1];
      const punct = dupVerbMatch[2] || "。";
      if (ending === "ます" || ending === "います") return `います${punct}`;
      if (ending === "ました" || ending === "いました") return `いました${punct}`;
      if (ending === "ません" || ending === "いません") return `いません${punct}`;
      if (ending === "ませんでした" || ending === "いませんでした") return `いませんでした${punct}`;
      if (ending === "た") return `いた${punct}`;
      if (ending === "る") return `いる${punct}`;
      if (ending === "ない") return `いない${punct}`;
      if (ending === "なかった") return `いなかった${punct}`;
    }
  }

  // 4. 若 s3 本身已是結尾動詞（如「買いました」），而句尾重複出現同動詞，保留句尾標點即可
  const finiteVerbMatch = s3.match(/([\u4E00-\u9FFF]{1,3})[あ-ん]{0,4}(?:ます|ました|ません|ませんでした|です|でした)$/);
  if (finiteVerbMatch) {
    const k = finiteVerbMatch[1];
    const dupFinite = cleanSuffix.match(
      new RegExp(`^${escapeRegExp(k)}[あ-ん]{0,5}(?:ます|ました|ません|ませんでした|です|でした)([。．.？！?!]*)$`)
    );
    if (dupFinite) {
      return dupFinite[1] || "。";
    }
  }

  return cleanSuffix;
};

const sanitizeOrderingSentence = (
  rawSentence: string,
  starSlotIdx: number,
  segments: string[],
  articleTexts: string[] = [],
  rawExplanation: string = ""
): string => {
  const markers = ["①", "②", "③", "④"];
  const slotsStr = markers
    .map((m, i) => (i === starSlotIdx ? `${m}★＿＿` : `${m}＿＿`))
    .join(" ");

  let s = String(rawSentence || "").trim();
  // 先清除模型誤塞的選項清單或指示語
  s = s.replace(/★\s*に入る最もよいものを[^\n]*選びなさい[。]?/g, "");
  s = s.replace(/【\s*[1-4A-Da-d][.、\s):-][^】]*】/g, "");
  s = s.replace(/\[\s*[1-4A-Da-d][.、\s):-][^\]]*\]/g, "");

  // 支援以 ★ 取代 ①②③④ 的格式（例如：①＿＿ ②＿＿ ★＿＿ ④＿＿）
  if (s.includes("★") && s.includes("①")) {
    const firstMark = s.indexOf("①");
    const lastMarkerIdx = Math.max(s.indexOf("④"), s.indexOf("★"));
    if (firstMark !== -1 && lastMarkerIdx > firstMark) {
      let prefix = s.slice(0, firstMark).trim();
      const afterRaw = s
        .slice(lastMarkerIdx + 1)
        .replace(/^\s*★?\s*[_＿]+[\s_＿]*/, "")
        .replace(/^\s*★\s*/, "")
        .trim();

      let cleanSuffix = stripLeakedSegmentFromTail(afterRaw, segments);

      if (segments.length === 4) {
        const recovered = recoverSentenceFromArticles(segments, prefix, cleanSuffix, articleTexts);
        if (recovered.matched) {
          prefix = recovered.prefix;
          cleanSuffix = recovered.suffix;
        } else if (!cleanSuffix || /^[。．.]+$/.test(cleanSuffix)) {
          const expSuffix = recoverSuffixFromExplanation(segments, rawExplanation);
          if (expSuffix) {
            cleanSuffix = expSuffix;
          }
        }
        cleanSuffix = preventOrderingDuplicateVerb(segments, cleanSuffix);
      }

      return assembleOrderingSentence(prefix, slotsStr, cleanSuffix);
    }
  }

  // 若格式異常找不到 ①~④，安全重建僅含前置語境與 4 格的題幹
  const recoveredNoSlots = recoverSentenceFromArticles(segments, "", "。", articleTexts);
  if (recoveredNoSlots.matched) {
    return assembleOrderingSentence(recoveredNoSlots.prefix, slotsStr, recoveredNoSlots.suffix);
  }
  return `${slotsStr}。`;
};

const reconstructFullSentence = (normalizedSentence: string, combinedPhrase: string): string => {
  return normalizedSentence
    .replace(/\s*①[\s\S]*?④\s*★?\s*[＿_]+\s*/, combinedPhrase)
    .replace(/\s+([。．.？！?!、,，])/g, "$1")
    .trim();
};

const normalizeMatchSpan = (text: string): string =>
  String(text || "")
    .replace(/[\s　、,，]/g, "")
    .replace(/[。．.？！?!]+$/g, "")
    .trim();

const extractOrderingPrefixSuffix = (
  normalizedSentence: string
): { prefix: string; suffix: string } => {
  const m = normalizedSentence.match(/^([\s\S]*?)①[\s\S]*?④\s*★?\s*[＿_]+\s*([\s\S]*)$/);
  if (!m) return { prefix: "", suffix: "" };
  return { prefix: m[1].trim(), suffix: m[2].trim() };
};

const extractMiddleFromFullSentence = (
  fullSentence: string,
  prefix: string,
  suffix: string
): string | null => {
  const full = normalizeMatchSpan(fullSentence);
  if (!full) return null;
  const p = normalizeMatchSpan(prefix);
  const s = normalizeMatchSpan(suffix);

  if (p && !full.startsWith(p)) return null;
  const afterP = p ? full.slice(p.length) : full;
  if (s) {
    const sIdx = afterP.lastIndexOf(s);
    if (sIdx < 0) return null;
    return afterP.slice(0, sIdx).trim();
  }
  return afterP.trim();
};

const findExactSegmentOrderInMiddle = (
  candidates: string[],
  middleNorm: string
): string[] | null => {
  const valid = candidates.map(cleanSegmentText).filter(Boolean);
  if (valid.length !== 4 || !middleNorm) return null;
  const normCands = valid.map(normalizeMatchSpan);
  if (normCands.some((c) => !c)) return null;
  if (new Set(normCands).size !== 4) return null;

  const used = [false, false, false, false];
  const path: string[] = [];

  const dfs = (offset: number): boolean => {
    if (path.length === 4) {
      return offset === middleNorm.length;
    }
    for (let i = 0; i < 4; i++) {
      if (used[i]) continue;
      const piece = normCands[i];
      if (middleNorm.startsWith(piece, offset)) {
        used[i] = true;
        path.push(valid[i]);
        if (dfs(offset + piece.length)) return true;
        path.pop();
        used[i] = false;
      }
    }
    return false;
  };

  return dfs(0) ? path : null;
};

const splitMiddleIntoFourBunsetsu = (middleRaw: string): string[] | null => {
  const clean = String(middleRaw || "")
    .replace(/[。．.？！?!]+$/g, "")
    .replace(/\s+/g, "")
    .trim();
  if (clean.length < 8) return null;

  // 優先在自然文節邊界切分（助詞／接續助詞／逗號後）
  const chunks: string[] = [];
  let remaining = clean;
  const boundaryRe =
    /^([\s\S]{2,12}?(?:けれども|けれど|ながら|ばかり|なので|のに|ので|から|なら|たら|まで|だけ|ほど|こそ|さえ|って|けど|ては|では|て|で|を|が|に|へ|と|の|は|も|、))(?=[\u4E00-\u9FFF々ヶ\u30A0-\u30FF\u3040-\u309F])/;

  while (remaining) {
    const m = remaining.match(boundaryRe);
    if (m && m[1] && remaining.length - m[1].length >= 2) {
      chunks.push(m[1].replace(/[、,，]+$/g, ""));
      remaining = remaining.slice(m[1].length);
    } else {
      chunks.push(remaining.replace(/[、,，]+$/g, ""));
      break;
    }
  }

  // 若自然切分恰好 4 塊且互異，直接採用
  const filtered = chunks.filter(Boolean);
  if (filtered.length === 4 && new Set(filtered.map(normalizeOptionCompareKey)).size === 4) {
    return filtered;
  }

  // 若超過 4 塊，將相鄰最短的兩塊合併直到恰好 4 塊
  while (filtered.length > 4) {
    let minIdx = 0;
    let minLen = Infinity;
    for (let i = 0; i < filtered.length - 1; i++) {
      const combinedLen = filtered[i].length + filtered[i + 1].length;
      if (combinedLen < minLen) {
        minLen = combinedLen;
        minIdx = i;
      }
    }
    filtered.splice(minIdx, 2, `${filtered[minIdx]}${filtered[minIdx + 1]}`);
  }

  if (filtered.length === 4 && new Set(filtered.map(normalizeOptionCompareKey)).size === 4) {
    return filtered;
  }
  return null;
};

const isCannedOrderingExplanation = (text: string): boolean => {
  return (
    !text ||
    /請依修飾語置於被修飾語前/.test(text) ||
    /依修飾語置於被修飾語前判斷/.test(text) ||
    /請依日語修飾與助詞接續規則/.test(text) ||
    /依日語修飾與助詞接續順序排列/.test(text) ||
    /請依日語語序|依日文文法順序排列|請根據句意排列|依修飾語在前/.test(text) ||
    /依句意選擇最適合的答案|請依句意判斷|其餘選項不符文意/.test(text)
  );
};

const isCannedGeneralExplanation = (text: string): boolean => {
  const t = String(text || "").trim();
  if (!t) return true;
  return /^(?:依句意選擇最適合的答案|請依句意判斷|符合句意|不符句意|不合文意|其餘選項不符文意|依上下文選擇|最符合語意)[。．.\s]*$/.test(t);
};

const formatNonOrderingExplanation = (
  rawQ: any,
  finalOptions: string[],
  finalIdx: number,
  qType: "vocab" | "grammar" | "reading",
  questionText: string,
  instructionStr: string
): string => {
  const correctOpt = finalOptions[finalIdx] || "";
  const rawExp = sanitizeNonOrderingExplanationOptionRefs(
    String(rawQ?.explanation || "").trim(),
    finalIdx,
    correctOpt
  );
  const rawKeyPoint = sanitizeNonOrderingExplanationOptionRefs(
    String(rawQ?.answerKeyPoint || "").trim(),
    finalIdx,
    correctOpt
  )
    .replace(/^【?正解關鍵】?[:：]?\s*/, "")
    .trim();

  const keyPointText =
    rawKeyPoint && !isCannedGeneralExplanation(rawKeyPoint)
      ? rawKeyPoint
      : rawExp && !isCannedGeneralExplanation(rawExp)
      ? rawExp
      : `正解為「${correctOpt}」，須符合本題詞性與接續搭配。`;

  // 以正規化選項文字對應，徹底避免選項洗牌後編號與檢討內容錯位
  const analysisMap = new Map<string, string>();
  if (Array.isArray(rawQ?.optionAnalysis)) {
    for (const item of rawQ.optionAnalysis) {
      if (!item || typeof item !== "object") continue;
      const optKey = normalizeOptionCompareKey(String(item.optionText || ""));
      let reason = sanitizeNonOrderingExplanationOptionRefs(
        String(item.reason || "").trim(),
        finalIdx,
        correctOpt
      )
        .replace(/^(?:[1-4][.、)\s]+|・\s*)/, "")
        .replace(/^【?選項逐一檢討】?[:：]?\s*/, "")
        .trim();
      if (optKey && reason && !isCannedGeneralExplanation(reason)) {
        analysisMap.set(optKey, reason);
      }
    }
  }

  const isKanjiReading =
    instructionStr.includes("読み方") ||
    instructionStr.includes("読み") ||
    instructionStr.includes("拼音");
  const targetMatch = questionText.match(/【([^】]+)】/);
  const targetWord = String(rawQ?.targetWord || targetMatch?.[1] || "").trim();

  const reviewLines: string[] = [];
  for (let i = 0; i < finalOptions.length; i++) {
    if (i === finalIdx) continue;
    const wrongOpt = finalOptions[i];
    const key = normalizeOptionCompareKey(wrongOpt);
    let reason = analysisMap.get(key) || "";

    if (!reason) {
      // 若 AI 漏寫該錯誤選項，嘗試從備援 explanation 中擷取提及該選項的句子
      const sentences = rawExp
        .split(/(?:\n+|(?<=[。！？]))/)
        .map((s) => s.trim())
        .filter(Boolean);
      const hit = sentences.find(
        (s) => s.includes(wrongOpt) && !isCannedGeneralExplanation(s) && s !== keyPointText
      );
      if (hit) {
        reason = hit;
      }
    }

    if (!reason) {
      if (isKanjiReading && targetWord) {
        reason = `非「${targetWord}」的正確讀音（正確讀音為「${correctOpt}」），請留意長短音、清濁音或音訓讀差異。`;
      } else if (qType === "reading") {
        reason = `與短文陳述的事實或推論邏輯不符，故無法作為本題答案。`;
      } else if (qType === "grammar") {
        reason = `代入本句後在接續規則、助詞格位或語態上與前後文不相容，應改用「${correctOpt}」。`;
      } else {
        reason = `詞義或搭配用法與本句上下文語境不相符，應使用「${correctOpt}」。`;
      }
    }

    reviewLines.push(`・${i + 1}. ${wrongOpt}：${reason}`);
  }

  const lines: string[] = [`【正解關鍵】：${keyPointText}`];
  if (reviewLines.length > 0) {
    lines.push("【選項逐一檢討】：");
    lines.push(...reviewLines);
  }

  const rawComparison = sanitizeNonOrderingExplanationOptionRefs(
    String(rawQ?.synonymComparison || "").trim(),
    finalIdx,
    correctOpt
  )
    .replace(/^【?補充比較】?[:：]?\s*/, "")
    .trim();
  if (rawComparison && !isCannedGeneralExplanation(rawComparison)) {
    lines.push(`【補充比較】：${rawComparison}`);
  }

  return lines.join("\n");
};

const katakanaToHiragana = (text: string): string =>
  String(text || "").replace(/[\u30A1-\u30F6]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60)
  );

const calcLevenshtein = (a: string, b: string): number => {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
};

const sanitizeQuestionReading = (rawReading: string, fullSentence: string): string => {
  let reading = String(rawReading || "")
    .replace(/\\n/g, " ")
    .replace(/<\/?[a-zA-Z][^>]*>/g, "")
    .replace(/`/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!reading) return "";
  // 剔除明顯夾雜中文解說或嚴重長度異常的亂碼讀音
  if (/(?:選項|編號|正解|答案|修飾語|請依|因為所以|文法解析)/.test(reading)) {
    return "";
  }
  const cleanFull = String(fullSentence || "").replace(/[\s　]/g, "");
  if (cleanFull.length >= 6) {
    const ratio = reading.replace(/\s+/g, "").length / cleanFull.length;
    if (ratio < 0.45 || ratio > 3.5) {
      return "";
    }
  }

  // 自動校正外來語片假名轉平假名時的漏字與錯拼（例如 リチウムイオン → りちうみおん 自動修正為 りちうむいおん）
  const kataWords = Array.from(cleanFull.matchAll(/[\u30A1-\u30F6ー]{3,}/g)).map((m) => m[0]);
  for (const kata of kataWords) {
    const expected = katakanaToHiragana(kata);
    if (!expected || expected.length < 3) continue;
    if (reading.includes(kata)) {
      reading = reading.split(kata).join(expected);
      continue;
    }
    if (reading.includes(expected)) continue;

    // 模糊比對並修正近似錯拼片段
    const minWin = Math.max(2, expected.length - 1);
    const maxWin = expected.length + 1;
    const maxDist = expected.length >= 6 ? 2 : 1;
    let bestStart = -1;
    let bestLen = 0;
    let bestDist = Infinity;

    for (let i = 0; i <= reading.length - minWin; i++) {
      // 僅比對假名連續片段，避免跨越標點符號
      for (let len = minWin; len <= maxWin && i + len <= reading.length; len++) {
        const slice = reading.slice(i, i + len);
        if (!/^[\u3040-\u309F\u30A0-\u30FFー]+$/.test(slice)) continue;
        const sliceHira = katakanaToHiragana(slice);
        if (sliceHira[0] !== expected[0] && sliceHira[sliceHira.length - 1] !== expected[expected.length - 1]) {
          continue;
        }
        const dist = calcLevenshtein(sliceHira, expected);
        if (dist > 0 && dist <= maxDist && dist < bestDist) {
          bestDist = dist;
          bestStart = i;
          bestLen = len;
        }
      }
    }

    if (bestStart >= 0 && bestLen > 0) {
      reading = reading.slice(0, bestStart) + expected + reading.slice(bestStart + bestLen);
    }
  }

  return reading.trim();
};

const preventOrderingDuplicatePrefix = (orderedSegs: string[], prefix: string): string => {
  if (orderedSegs.length !== 4 || !prefix) return prefix;
  const s0 = orderedSegs[0];
  let cleanPrefix = prefix.trim();
  if (!cleanPrefix || !s0) return cleanPrefix;

  if (s0.length >= 2 && cleanPrefix.endsWith(s0)) {
    return cleanPrefix.slice(0, cleanPrefix.length - s0.length).trim();
  }
  if (/[をがにへでとはも]$/.test(cleanPrefix) && s0.startsWith(cleanPrefix[cleanPrefix.length - 1])) {
    return cleanPrefix.slice(0, cleanPrefix.length - 1).trim();
  }
  return cleanPrefix;
};

const describeSegmentTransition = (left: string, right: string): string => {
  const nextLabel = `「${right}」`;
  if (/(?:なら|たら|れば|ば)$/.test(left)) {
    return `「${left}」表條件假設，後接${nextLabel}`;
  }
  if (/(?:から|ので|ために|ため)$/.test(left)) {
    return `「${left}」交代原因／目的，自然引出結果或行動${nextLabel}`;
  }
  if (/(?:けど|けれど|けれども|のに|が)$/.test(left) && left.length >= 2) {
    if (left.endsWith("が")) {
      return `「${left}」以助詞「が」提示主體或轉折，接續${nextLabel}`;
    }
    return `「${left}」帶出轉折語氣，後接${nextLabel}`;
  }
  if (left.endsWith("の")) {
    return `「${left}」以助詞「の」修飾名詞性詞段${nextLabel}`;
  }
  if (left.endsWith("を")) {
    return `「${left}」以賓格助詞「を」標示動作受詞，後接述語／相關詞段${nextLabel}`;
  }
  if (left.endsWith("に")) {
    return `「${left}」以助詞「に」標示對象、時間或歸著點，接續${nextLabel}`;
  }
  if (left.endsWith("で")) {
    return `「${left}」以助詞「で」標示場所、方式或理由，接續${nextLabel}`;
  }
  if (left.endsWith("へ")) {
    return `「${left}」以助詞「へ」標示方向，後接${nextLabel}`;
  }
  if (left.endsWith("と")) {
    return `「${left}」以助詞「と」標示對象、並列或引用內容，接續${nextLabel}`;
  }
  if (left.endsWith("は")) {
    return `「${left}」以主題助詞「は」提示焦點，後接敘述${nextLabel}`;
  }
  if (left.endsWith("も")) {
    return `「${left}」以助詞「も」表示並列／強調，後接${nextLabel}`;
  }
  if (/(?:て|で|なく|ず)$/.test(left)) {
    return `「${left}」為て形／連用接續，順接後續動作或狀態${nextLabel}`;
  }
  if (/(?:な|い|る|た|ない)$/.test(left)) {
    return `「${left}」為修飾語／連體形，直接修飾後方的${nextLabel}`;
  }
  return `「${left}」依語意與詞性關係自然銜接${nextLabel}`;
};

const buildConcreteOrderingExplanation = (
  prefix: string,
  orderedSegs: string[],
  suffix: string
): string => {
  if (orderedSegs.length !== 4) {
    return "";
  }
  const parts: string[] = [];
  if (prefix) {
    parts.push(`句首「${prefix}」後先接「${orderedSegs[0]}」`);
  }
  parts.push(describeSegmentTransition(orderedSegs[0], orderedSegs[1]));
  parts.push(describeSegmentTransition(orderedSegs[1], orderedSegs[2]));
  parts.push(describeSegmentTransition(orderedSegs[2], orderedSegs[3]));
  const cleanSuffix = suffix.replace(/[。．.？！?!]+$/g, "").trim();
  if (cleanSuffix) {
    parts.push(`最後由「${orderedSegs[3]}」接回句尾「${cleanSuffix}」完成全句`);
  }
  return `${parts.join("；")}。`;
};

const cleanOrderingGrammarExplanation = (rawExplanation: string): string => {
  const chunks = String(rawExplanation || "")
    .split(/(?:\n+|(?<=[。！？]))/)
    .map((l) => l.trim())
    .filter(Boolean);

  const kept: string[] = [];
  for (const chunk of chunks) {
    // 嚴格剔除所有與順序編號、★ 位置相關的陳述以及罐頭敷衍句
    if (/^【?(?:正確順序|★\s*(?:處?正解|正確答案)|完整句子|整句讀音|中文翻譯|文法解析)】?[:：]?$/.test(chunk)) continue;
    if (/(?:★|星號|正確順序|正確答案)/.test(chunk)) continue;
    if (/第\s*[1-4一二三四]\s*[格個位項]/.test(chunk)) continue;
    if (/(?:選項|編號)\s*[1-4A-Da-d①②③④]/.test(chunk)) continue;
    if (/(?:[1-4①②③④][^→。\n]*→\s*){2,}/.test(chunk)) continue;
    if (isCannedOrderingExplanation(chunk)) continue;

    const cleanedChunk = chunk
      .replace(/^【?(?:文法解析|接續結構詳解)】?[:：]?\s*/, "")
      .trim();

    if (cleanedChunk) {
      kept.push(cleanedChunk);
    }
  }

  return kept.join("").trim();
};

const SINGLE_PARTICLES_FOR_DEDUP = new Set(["が", "を", "に", "へ", "で", "と", "は", "も"]);

const isDuplicateRightSafeToStrip = (optNorm: string, rightNorm: string): boolean => {
  if (!optNorm || !rightNorm || !rightNorm.startsWith(optNorm)) return false;
  if (rightNorm.length <= optNorm.length) return false;
  const after = rightNorm.slice(optNorm.length);

  if (optNorm.length === 1) {
    if (!SINGLE_PARTICLES_FOR_DEDUP.has(optNorm)) return false;
    if (/^[んっゃゅょぁぃぅぇぉ]/.test(after)) return false;
    // 避免誤切「です」「でした」「でしょう」「できる」「できた」等字詞開頭的「で」
    if (optNorm === "で" && /^(?:す|した|しょう|き|きた|きて|きる|きない|きません|きなかった)/.test(after)) {
      return false;
    }
    // 避免誤切「とは」「という」以外的固定詞或「には」？若前面是名詞且正解是助詞，去掉後方重複「に」通常正確
    if (optNorm === "は" && /^(?:い|や|な|し|る|じ)/.test(after)) return false;
    if (optNorm === "も" && /^(?:し|う|っ|ど|ち|の|り)/.test(after)) return false;
    if (optNorm === "と" && /^(?:き|こ|も|て|り|め|お)/.test(after)) return false;
    if (optNorm === "が" && /^(?:ん|い|っ)/.test(after)) return false;
    if (optNorm === "の" && /^(?:る|っ|び|め|こ|ぼ|み|ん)/.test(after)) return false;
    return true;
  }

  // 多字選項（例如「する」「して」「した」「から」「ので」「準備」等）緊接在 ___ 後方重複出現時，皆應移除重複詞
  // 排除極少數疊詞（例如擬態語本身不會作為填空單獨疊用；若 optNorm 為純疊字則交由 verified 判定）
  if (optNorm.length === 2 && optNorm[0] === optNorm[1]) return false;
  return true;
};

const isDuplicateLeftSafeToStrip = (optNorm: string, leftNorm: string): boolean => {
  if (!optNorm || !leftNorm || !leftNorm.endsWith(optNorm)) return false;
  if (leftNorm.length <= optNorm.length) return false;

  if (optNorm.length === 1) {
    if (!SINGLE_PARTICLES_FOR_DEDUP.has(optNorm)) return false;
    const before = leftNorm.slice(0, leftNorm.length - 1);
    if (!before || /[、,，。．.「『（(\s]$/.test(before)) return false;
    // 避免誤切雙字以上假名詞尾（例如「ともだち」？不會，但「ここで」等副詞尾端應保留）
    if (/(?:ここ|そこ|あそこ|どこ|あと|こと|もの|ひと|ので|のに|まで|から|だけ|ほど)$/.test(leftNorm)) {
      return false;
    }
    return true;
  }

  if (optNorm.length === 2 && optNorm[0] === optNorm[1]) return false;
  return true;
};

const sanitizeNonOrderingExplanationOptionRefs = (
  explanation: string,
  correctAnswerIndex: number,
  correctOption: string
): string => {
  if (!explanation) return explanation;
  const correctNum = correctAnswerIndex + 1;
  let cleaned = explanation;

  // 修正 AI 因選項隨機洗牌而產生的過期選項編號（例如「故選 3。」但實際洗牌後正解為 4）
  cleaned = cleaned.replace(
    /(故選|應選|答案為|答案是|正確答案為|正確答案是|正確選項為|正確選項是|因此選|所以選)\s*(?:選項\s*)?(?:第\s*)?[1-4]\s*(?:號|個選項|項)?(?=[。．.！!？?\s]|$)/g,
    (_, lead: string) =>
      correctOption ? `${lead} ${correctNum}（${correctOption}）` : `${lead} ${correctNum}`
  );
  cleaned = cleaned.replace(/第\s*[1-4]\s*個選項/g, `第 ${correctNum} 個選項`);

  return cleaned;
};

const verifyAndRepairBlankQuestion = (
  questionText: string,
  correctOption: string,
  verifiedSentenceRaw: string,
  explanationRaw: string = "",
  articleTexts: string[] = [],
  allOptions: string[] = []
): string => {
  if (!questionText.includes("___")) return questionText;
  const parts = questionText.split(/___+/);
  if (parts.length !== 2) return questionText;

  const leftRaw = parts[0];
  const rightRaw = parts[1];
  const leftNorm = leftRaw.replace(/\s+/g, "");
  const rightTrimmed = rightRaw.trimStart();
  const rightNorm = rightTrimmed.replace(/[。．.\s]+$/g, "").replace(/\s+/g, "");
  const rightWithPunctNorm = rightTrimmed.replace(/\s+/g, "");
  const optNorm = correctOption.replace(/\s+/g, "");

  if (!leftNorm || !rightNorm || !optNorm) return questionText;

  const verified = cleanSegmentText(verifiedSentenceRaw).replace(/\s+/g, "");
  const verifiedNoPunct = verified.replace(/[。．.？！?!]+$/g, "");
  const hasAdjacentDup =
    isDuplicateRightSafeToStrip(optNorm, rightNorm) ||
    isDuplicateLeftSafeToStrip(optNorm, leftNorm);

  // 若直接代入正解即與 verifiedFullSentence 完全相符，且底線前後沒有出現重複正解詞（如「準備 ___ する必要があります」），才認定無誤
  if (
    !hasAdjacentDup &&
    verified &&
    (`${leftNorm}${optNorm}${rightNorm}` === verifiedNoPunct ||
      `${leftNorm}${optNorm}${rightWithPunctNorm}` === verified)
  ) {
    return questionText;
  }

  const tryRepairAgainstSentence = (fullSentenceRaw: string): string | null => {
    const full = cleanSegmentText(fullSentenceRaw).replace(/\s+/g, "");
    if (!full) return null;

    if (full.startsWith(leftNorm)) {
      const restAfterLeft = full.slice(leftNorm.length);
      const rightPos = restAfterLeft.lastIndexOf(rightNorm);
      if (rightPos >= 0) {
        const middle = restAfterLeft.slice(0, rightPos);
        if (middle === optNorm && !hasAdjacentDup) return questionText;

        // 情況 A1：題幹把 ___ 放在正解前面，導致底線後方重複出現正解（例如：「準備 ___ する必要があります」配「する」或「___ が記入する」配「が」）
        if (rightNorm.startsWith(optNorm) && rightNorm.length > optNorm.length && middle.length <= 20) {
          const rightWithoutOpt = rightTrimmed.slice(optNorm.length).trimStart();
          return `${leftRaw.trimEnd()}${middle} ___ ${rightWithoutOpt}`;
        }

        // 情況 A2：題幹左側尾端重複包含了正解（例如：「友達に ___ 会う」配「に」或「準備する ___ 必要があります」配「する」）
        if (middle === "" && leftNorm.endsWith(optNorm) && leftNorm.length > optNorm.length) {
          const leftTrimmed = leftRaw.trimEnd();
          return `${leftTrimmed.slice(0, leftTrimmed.length - optNorm.length)} ___ ${rightTrimmed}`;
        }

        // 情況 A3：middle 包含正解以及漏寫的前綴或後綴（例如：「勉強 ___ いる」漏「して」，或「___ 記入する」漏「個人」）
        if (middle.length > optNorm.length) {
          if (middle.startsWith(optNorm)) {
            const missingSuffix = middle.slice(optNorm.length);
            if (missingSuffix.length <= 10) {
              return `${leftRaw.trimEnd()} ___ ${missingSuffix}${rightTrimmed}`;
            }
          }
          if (middle.endsWith(optNorm)) {
            const missingPrefix = middle.slice(0, middle.length - optNorm.length);
            if (missingPrefix.length <= 15) {
              return `${leftRaw.trimEnd()}${missingPrefix} ___ ${rightTrimmed}`;
            }
          }
          const innerIdx = middle.indexOf(optNorm);
          if (innerIdx > 0 && innerIdx + optNorm.length < middle.length) {
            const missingPrefix = middle.slice(0, innerIdx);
            const missingSuffix = middle.slice(innerIdx + optNorm.length);
            if (missingPrefix.length <= 15 && missingSuffix.length <= 10) {
              return `${leftRaw.trimEnd()}${missingPrefix} ___ ${missingSuffix}${rightTrimmed}`;
            }
          }
        }
      }
    }

    // 情況 B：句首有漢字/假名差異時，從右側錨點往前對齊補回漏字
    const rPos = full.lastIndexOf(rightNorm);
    if (rPos > 0) {
      const beforeRight = full.slice(0, rPos);
      const anchorLen = Math.min(3, leftNorm.length);
      const leftAnchor = leftNorm.slice(-anchorLen);

      if (rightNorm.startsWith(optNorm) && rightNorm.length > optNorm.length) {
        const anchorIdx = beforeRight.lastIndexOf(leftAnchor);
        if (anchorIdx >= 0) {
          const missingPrefix = beforeRight.slice(anchorIdx + anchorLen);
          if (missingPrefix.length <= 20) {
            const rightWithoutOpt = rightTrimmed.slice(optNorm.length).trimStart();
            return `${leftRaw.trimEnd()}${missingPrefix} ___ ${rightWithoutOpt}`;
          }
        }
      }

      if (beforeRight.endsWith(optNorm)) {
        const beforeOpt = beforeRight.slice(0, beforeRight.length - optNorm.length);
        const anchorIdx = beforeOpt.lastIndexOf(leftAnchor);
        if (anchorIdx >= 0) {
          const missingPrefix = beforeOpt.slice(anchorIdx + anchorLen);
          if (missingPrefix.length > 0 && missingPrefix.length <= 20) {
            return `${leftRaw.trimEnd()}${missingPrefix} ___ ${rightTrimmed}`;
          }
        }
      }
    }

    return null;
  };

  if (verified && !verified.includes(`${optNorm}${optNorm}`)) {
    const repaired = tryRepairAgainstSentence(verified);
    if (repaired && repaired !== questionText) {
      return repaired;
    }
  }

  for (const article of articleTexts) {
    if (!article) continue;
    const sentences = article.split(/[。\n]/).map((s) => s.trim()).filter(Boolean);
    for (const s of sentences) {
      if (s.replace(/\s+/g, "").includes(rightNorm)) {
        const repaired = tryRepairAgainstSentence(s);
        if (repaired && repaired !== questionText) {
          return repaired;
        }
      }
    }
  }

  // 最後防線 1 & 2：底線右側或左側（含兩側同時）緊接著出現與正解相同的詞彙（含「する」「して」「した」等多字詞以及單字助詞）
  const stripRight = isDuplicateRightSafeToStrip(optNorm, rightNorm);
  const stripLeft = isDuplicateLeftSafeToStrip(optNorm, leftNorm);
  if (stripRight || stripLeft) {
    let nextLeft = leftRaw.trimEnd();
    let nextRight = rightTrimmed;

    if (stripRight) {
      const rightWithoutOpt = rightTrimmed.slice(optNorm.length).trimStart();
      if (optNorm.length === 1 && !stripLeft) {
        const quotedMatches = Array.from(explanationRaw.matchAll(/[「『]([^」』]{1,12})[」』]/g))
          .map((m) => m[1].trim())
          .filter(
            (w) =>
              w &&
              w !== optNorm &&
              !SINGLE_PARTICLES_FOR_DEDUP.has(w) &&
              !leftNorm.includes(w) &&
              !rightNorm.includes(w)
          );

        const inferredNoun =
          quotedMatches.find((w) => /^[\u4E00-\u9FFF\u30A0-\u30FF]{1,10}$/.test(w)) || "";
        if (inferredNoun) {
          nextLeft = `${nextLeft}${inferredNoun}`;
        }
      }
      nextRight = rightWithoutOpt;
    }

    if (stripLeft) {
      nextLeft = nextLeft.slice(0, nextLeft.length - optNorm.length).trimEnd();
    }

    return `${nextLeft} ___ ${nextRight}`;
  }

  // 最後防線 3：選項整組都是某詞彙（如「する」變化形：して／すれば／した／する），而底線右側卻直接殘留該詞（如「する」）
  const normalizedOpts = allOptions.map((o) => o.replace(/\s+/g, "")).filter(Boolean);
  if (normalizedOpts.length === 4) {
    const isSuruSet = normalizedOpts.every((o) =>
      /^(?:する|して|した|すれば|しない|します|しました|しません|しませんでした|しよう|される|させる|しろ|せよ|すれ)$/.test(
        o
      )
    );
    if (isSuruSet) {
      const straySuru = rightNorm.match(/^(?:する|して|した|すれば|しない|します|しました)/);
      if (straySuru && !verified.includes(`${optNorm}${straySuru[0]}`)) {
        const rightWithoutStray = rightTrimmed.slice(straySuru[0].length).trimStart();
        return `${leftRaw.trimEnd()} ___ ${rightWithoutStray}`;
      }
    }
  }

  return questionText;
};

const convertUnderlineMarkupToBrackets = (text: string): string => {
  if (!text) return "";
  let cleaned = text;
  cleaned = cleaned.replace(
    /<(?:u|ins|mark)(?:\s+[^>]*)?>([\s\S]*?)<\/(?:u|ins|mark)>/gi,
    (_, inner: string) => (/^[\s\u3000_＿]+$/.test(inner) ? "___" : `【${inner.trim()}】`)
  );
  cleaned = cleaned.replace(
    /<span[^>]*underline[^>]*>([\s\S]*?)<\/span>/gi,
    (_, inner: string) => (/^[\s\u3000_＿]+$/.test(inner) ? "___" : `【${inner.trim()}】`)
  );
  cleaned = cleaned.replace(/<\/?[a-zA-Z][^>]*>/g, "");
  if (!cleaned.includes("【")) {
    cleaned = cleaned
      .replace(/\*\*([^*\n]{1,30})\*\*/g, "【$1】")
      .replace(/__([^_\s\u3000][^_\n]{0,29})__/g, "【$1】");
  }
  return cleaned.trim();
};

const normalizeBlankMarkers = (text: string): string => {
  if (!text) return "";
  return text
    .replace(/[（(][\s\u3000_＿]*[)）]/g, " ___ ")
    .replace(/【[\s\u3000_＿]+】/g, " ___ ")
    .replace(/\[[\s\u3000_＿]+\]/g, " ___ ")
    .replace(/＿+/g, " ___ ")
    .replace(/_{2,}/g, " ___ ")
    .replace(/(^|[\s\u3000、。「」])_(?=$|[\s\u3000、。「」])/g, "$1 ___ ")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([。．.？！?!、,，])/g, "$1")
    .trim();
};

const alignTokenWithReading = (
  questionStr: string,
  start: number,
  end: number,
  correctOpt: string,
  isReadingOpt: boolean
): { start: number; end: number } => {
  if (!isReadingOpt || !/^[\u3040-\u309Fー]+$/.test(correctOpt)) {
    return { start, end };
  }

  const token = questionStr.slice(start, end);
  const trailingMatch = token.match(/([\u3040-\u309F]+)$/);
  const tail = trailingMatch ? trailingMatch[1] : "";

  if (tail && !correctOpt.endsWith(tail)) {
    for (let trimLen = 1; trimLen <= tail.length; trimLen++) {
      const shorterTail = tail.slice(0, tail.length - trimLen);
      if (!shorterTail || correctOpt.endsWith(shorterTail)) {
        return { start, end: end - trimLen };
      }
    }
  }

  const afterKana = questionStr.slice(end, end + 5).match(/^[\u3040-\u309F]+/)?.[0] || "";
  if (afterKana) {
    for (let extLen = afterKana.length; extLen >= 1; extLen--) {
      const ext = afterKana.slice(0, extLen);
      const candidateTail = `${tail}${ext}`;
      if (
        correctOpt.endsWith(candidateTail) &&
        correctOpt.length > candidateTail.length &&
        (!tail || !correctOpt.endsWith(tail) || candidateTail.length > tail.length)
      ) {
        return { start, end: end + extLen };
      }
    }
  }

  return { start, end };
};

const recoverKanjiOrUnderlineTarget = (
  questionText: string,
  correctOption: string,
  targetWordRaw: string,
  explanationRaw: string,
  questionReadingRaw: string,
  isKanjiReadingQuestion: boolean,
  isExplicitUnderlineQuestion: boolean
): string => {
  if (!questionText || /【[^】]+】/.test(questionText) || /_{2,}|＿+/.test(questionText)) {
    return questionText;
  }

  const opt = correctOption.trim();
  const isReadingOpt = isKanjiReadingQuestion && /^[\u3040-\u309F\u30A0-\u30FFー]+$/.test(opt);
  const wrapAt = (start: number, end: number): string => {
    const aligned = alignTokenWithReading(questionText, start, end, opt, isReadingOpt);
    if (aligned.start < 0 || aligned.end <= aligned.start || aligned.end > questionText.length) {
      return questionText;
    }
    return (
      questionText.slice(0, aligned.start) +
      `【${questionText.slice(aligned.start, aligned.end)}】` +
      questionText.slice(aligned.end)
    );
  };

  // 1. 優先使用 schema 的 targetWord
  const cleanTarget = convertUnderlineMarkupToBrackets(targetWordRaw)
    .replace(/[【】「」『』]/g, "")
    .trim();
  if (cleanTarget && cleanTarget.length < questionText.length) {
    const idx = questionText.indexOf(cleanTarget);
    if (idx >= 0) {
      return wrapAt(idx, idx + cleanTarget.length);
    }
  }

  // 2. 從解析的引號詞彙中尋找題幹對應目標詞
  const exp = String(explanationRaw || "");
  if (exp) {
    const quotedCandidates = Array.from(exp.matchAll(/[「『【]([^」』】]{1,16})[」』】]/g))
      .map((m) => ({
        word: m[1].trim(),
        offset: m.index ?? 0,
      }))
      .filter(
        (c) =>
          c.word.length > 0 &&
          c.word.length < questionText.length * 0.7 &&
          c.word !== opt &&
          (!isKanjiReadingQuestion || /[\u4E00-\u9FFF々]/.test(c.word)) &&
          questionText.includes(c.word)
      );

    if (quotedCandidates.length > 0) {
      const scored = quotedCandidates.map((c) => {
        let score = 0;
        const nearby = exp.slice(Math.max(0, c.offset - 8), c.offset + c.word.length + 18);
        if (opt && nearby.includes(opt)) score += 20;
        if (/(?:読み|讀音|念作|唸作|音為|意為|用法|意思)/.test(nearby)) score += 8;
        const tail = c.word.match(/[\u3040-\u309F]+$/)?.[0] || "";
        if (tail && opt.endsWith(tail) && opt.length > tail.length) score += 10;
        if (/[\u4E00-\u9FFF々]/.test(c.word)) score += 5;
        score += Math.min(c.word.length, 6) * 0.5;
        return { ...c, score };
      });
      scored.sort((a, b) => b.score - a.score);
      const best = scored[0];
      const idx = questionText.indexOf(best.word);
      if (idx >= 0) {
        return wrapAt(idx, idx + best.word.length);
      }
    }
  }

  // 3. 漢字讀音題：依據送假名結尾比對（如「穏やかな」對「おだやかな」）
  if (isReadingOpt) {
    const okuriMatches = Array.from(
      questionText.matchAll(/[\u4E00-\u9FFF々ヶ]+(?:[\u3040-\u309F]+[\u4E00-\u9FFF々ヶ]+)*[\u3040-\u309F]{1,5}/g)
    );
    let bestMatch: { start: number; end: number; score: number } | null = null;
    for (const m of okuriMatches) {
      const tok = m[0];
      const start = m.index ?? -1;
      if (start < 0) continue;
      const tail = tok.match(/[\u3040-\u309F]+$/)?.[0] || "";
      if (tail && opt.endsWith(tail) && opt.length > tail.length) {
        const score = tail.length * 10 + (exp.includes(tok) ? 5 : 0);
        if (!bestMatch || score > bestMatch.score) {
          bestMatch = { start, end: start + tok.length, score };
        }
      }
    }
    if (bestMatch && bestMatch.score >= 20) {
      return wrapAt(bestMatch.start, bestMatch.end);
    }

    // 4. 透過 questionReading 前後假名／標點邊界與相對位置對齊純漢字複合詞（如「性能」對「せいのう」）
    const reading = String(questionReadingRaw || "").trim();
    if (reading && opt.length >= 2) {
      const optPos = reading.indexOf(opt);
      if (optPos >= 0) {
        const prevR = optPos > 0 ? reading[optPos - 1] : "^";
        const nextR = optPos + opt.length < reading.length ? reading[optPos + opt.length] : "$";
        const rRatio = optPos / Math.max(1, reading.length);

        const kanjiTokens = Array.from(
          questionText.matchAll(/[\u4E00-\u9FFF々ヶ]+(?:[\u3040-\u309F]{0,2}[\u4E00-\u9FFF々ヶ]+)*/g)
        );
        let bestAligned: { start: number; end: number; score: number } | null = null;
        for (const m of kanjiTokens) {
          const tok = m[0];
          const start = m.index ?? -1;
          if (start < 0) continue;
          const end = start + tok.length;
          const prevQ = start > 0 ? questionText[start - 1] : "^";
          const nextQ = end < questionText.length ? questionText[end] : "$";

          let score = 0;
          if (prevQ === prevR) score += 10;
          if (nextQ === nextR) score += 10;
          const qRatio = start / Math.max(1, questionText.length);
          score += Math.max(0, 4 - Math.abs(qRatio - rRatio) * 10);
          if (exp.includes(tok)) score += 6;
          if (tok.length >= 2) score += 2;

          if (!bestAligned || score > bestAligned.score) {
            bestAligned = { start, end, score };
          }
        }
        if (bestAligned && bestAligned.score >= 10) {
          return wrapAt(bestAligned.start, bestAligned.end);
        }
      }
    }

    // 5. 解析內未加引號但直接提到題幹中的漢字詞彙
    if (exp) {
      const bareTokens = Array.from(
        questionText.matchAll(/[\u4E00-\u9FFF々ヶ]+[\u3040-\u309F]{0,4}/g)
      ).sort((a, b) => b[0].length - a[0].length);
      for (const m of bareTokens) {
        const tok = m[0];
        const start = m.index ?? -1;
        if (start >= 0 && exp.includes(tok)) {
          return wrapAt(start, start + tok.length);
        }
      }
    }
  }

  // 6. 明確標示下線部／漢字讀音卻仍未命中時，最後檢查題幹唯一實詞漢字（優先 2 字以上）
  if (isKanjiReadingQuestion || isExplicitUnderlineQuestion) {
    const bareKanji = Array.from(
      questionText.matchAll(/[\u4E00-\u9FFF々ヶ]{2,8}/g)
    );
    if (bareKanji.length === 1 && bareKanji[0].index !== undefined) {
      const idx = bareKanji[0].index;
      return wrapAt(idx, idx + bareKanji[0][0].length);
    }
  }

  return questionText;
};

const ensureBlankPresent = (
  questionText: string,
  correctOption: string,
  verifiedSentenceRaw: string,
  instruction: string
): string => {
  if (!questionText || questionText.includes("___") || /【[^】]+】/.test(questionText)) {
    return questionText;
  }
  const expectsBlank =
    instruction.includes("（　）") ||
    instruction.includes("()") ||
    instruction.includes("空欄") ||
    instruction.includes("入る") ||
    instruction.includes("文の文法");
  if (!expectsBlank) return questionText;

  const opt = correctOption.trim();
  if (!opt) return questionText;

  const firstIdx = questionText.indexOf(opt);
  const lastIdx = questionText.lastIndexOf(opt);
  const verifiedNorm = cleanSegmentText(verifiedSentenceRaw).replace(/\s+/g, "");
  const qNorm = questionText.replace(/\s+/g, "");

  if (
    firstIdx >= 0 &&
    firstIdx === lastIdx &&
    (opt.length >= 2 || (verifiedNorm && qNorm === verifiedNorm))
  ) {
    return `${questionText.slice(0, firstIdx).trimEnd()} ___ ${questionText.slice(firstIdx + opt.length).trimStart()}`.trim();
  }

  return questionText;
};

const ensureReadingContextUnderline = (contextText: string, questionText: string): string => {
  if (!contextText || /【[^】]+】/.test(contextText) || /_{2,}|＿+/.test(contextText)) {
    return contextText;
  }
  const quoteMatch = questionText.match(/(?:下線部|傍線部)[^「『\n]{0,8}[「『]([^」』]{1,40})[」』]/);
  if (quoteMatch && quoteMatch[1]) {
    const target = quoteMatch[1].trim();
    const pos = contextText.indexOf(target);
    if (pos >= 0) {
      return (
        contextText.slice(0, pos) +
        `【${target}】` +
        contextText.slice(pos + target.length)
      );
    }
  }
  return contextText;
};

const COMPOUND_PARTICLE_START_RE =
  /^(?:について|にとって|に対して|に関して|によって|によると|において|における|につれて|にしたがって|を通じて|を通して|をもとに|を中心に|をはじめ|のもとに|とともに|として|といった|とはいえ|といっても|という|とは|である|であり|であった|ではない|ではなく|でも|でさえ|でしか)/;

const MULTI_PARTICLE_PREFIX_RULES: Array<{
  particle: string;
  canAttach: (left: string, rem: string, right: string) => boolean;
}> = [
  {
    particle: "けれども",
    canAttach: (left, rem) => rem.length >= 2 && !/[、,，]$/.test(left),
  },
  {
    particle: "けれど",
    canAttach: (left, rem) => rem.length >= 2 && !/[、,，]$/.test(left),
  },
  {
    particle: "けど",
    canAttach: (left, rem) => rem.length >= 2 && !/[、,，]$/.test(left),
  },
  {
    particle: "ながら",
    canAttach: (left, rem) =>
      rem.length >= 2 &&
      left !== "しかし" &&
      /([いきぎしちにびみりえけせてねへべめれ]|残念|昔|いつも|[\u4E00-\u9FFF])$/.test(left),
  },
  {
    particle: "ばかり",
    canAttach: (left, rem) => rem.length >= 2 && !/[、,，]$/.test(left),
  },
  {
    particle: "から",
    canAttach: (left, rem) =>
      rem.length >= 2 &&
      !/[がをにへ、,，]$/.test(left) &&
      !/^(?:い|く|さ|だ|で|あげ|揚げ|す|て|っぽ|かう|か|む|み|め|り|れ|ず|な)/.test(rem),
  },
  {
    particle: "ので",
    canAttach: (left, rem) =>
      rem.length >= 2 &&
      !/[がをにへでと、,，]$/.test(left) &&
      !/^(?:す|した|しょう|き|きた|きて|きる|きない|きません|きなかった)/.test(rem),
  },
  {
    particle: "のに",
    canAttach: (left, rem) =>
      rem.length >= 2 &&
      !/[がをへでと、,，]$/.test(left) &&
      !/^(?:ほん|本|もつ|物|おい|がい|わ|く|し|て|る|れ)/.test(rem) &&
      (/[\u4E00-\u9FFF々\u30A0-\u30FF]/.test(rem[0]) ||
        /^[あいうえおかけこさしすせそたてとなはひふまみもやゆよわ]/.test(rem[0])),
  },
  {
    particle: "なら",
    canAttach: (left, rem) =>
      rem.length >= 2 &&
      !/(?:ては|では|なければ|なきゃ|なくちゃ|ねば)$/.test(left) &&
      !/[がをにへで、,，]$/.test(left) &&
      !/^(?:な|ぬ|ね|の|ば|ず|ぶ|べ|う|っ|ん|り|る|し$|しく|れる)/.test(rem),
  },
  {
    particle: "たら",
    canAttach: (left, rem) =>
      rem.length >= 2 &&
      !/[をがにへでと、,，]$/.test(left) &&
      !/^(?:こ|す|な|ふ|い|く|れ|し)/.test(rem),
  },
  {
    particle: "まで",
    canAttach: (left, rem) => rem.length >= 2 && !/[がをにへ、,，]$/.test(left),
  },
  {
    particle: "だけ",
    canAttach: (left, rem) =>
      rem.length >= 2 && !/[がをにへ、,，]$/.test(left) && !/^(?:ど|れ)/.test(rem),
  },
  {
    particle: "ほど",
    canAttach: (left, rem) =>
      rem.length >= 2 && !/[がをにへ、,，]$/.test(left) && !/^(?:く|け|よ|い)/.test(rem),
  },
  {
    particle: "こそ",
    canAttach: (left, rem) =>
      rem.length >= 2 && !/[、,，]$/.test(left) && !/^(?:どろ|泥|あど)/.test(rem),
  },
  {
    particle: "さえ",
    canAttach: (left, rem) =>
      rem.length >= 2 && !/[、,，]$/.test(left) && !/^(?:ぎ|る|れ)/.test(rem),
  },
  {
    particle: "って",
    canAttach: (left, rem) =>
      rem.length >= 2 && !/[、,，]$/.test(left) && !/^[っんー]/.test(rem),
  },
];

const findBunsetsuPrefixToMove = (left: string, right: string): string => {
  if (!left || !right || /[、,，。．.？！?!「『（(]$/.test(left)) {
    return "";
  }

  for (const rule of MULTI_PARTICLE_PREFIX_RULES) {
    if (right.startsWith(rule.particle)) {
      const rem = right.slice(rule.particle.length);
      if (rule.canAttach(left, rem, right)) {
        return rule.particle;
      }
    }
  }

  if (right.startsWith("を")) {
    const rem = right.slice(1);
    if (rem.length >= 2 && !/[をが、,，]$/.test(left)) {
      return "を";
    }
  }

  if (!COMPOUND_PARTICLE_START_RE.test(right)) {
    const first = right[0];
    const rem = right.slice(1);
    if (rem.length >= 2 && /^[\u4E00-\u9FFF々\u30A0-\u30FF]/.test(rem[0])) {
      if ((first === "が" || first === "に" || first === "へ") && !/[がをにへでとはも、,，]$/.test(left)) {
        return first;
      }
      if (first === "で" && !/[がをにへでとはも、,，]$/.test(left) && !/^来/.test(rem)) {
        return first;
      }
      if (first === "と" && !/[がをにへでとはも、,，]$/.test(left) && !right.startsWith("と言う")) {
        return first;
      }
      if (first === "の" && !/[がをにはもの、,，]$/.test(left)) {
        return first;
      }
      if ((first === "は" || first === "も") && !/[がをへはも、,，]$/.test(left)) {
        return first;
      }
    }
  }

  return "";
};

const normalizeOrderingSegmentBoundaries = (orderedSegs: string[]): string[] => {
  if (orderedSegs.length !== 4) return orderedSegs;
  const result = [...orderedSegs];

  for (let pass = 0; pass < 2; pass++) {
    let changed = false;
    for (let i = 0; i < 3; i++) {
      const left = result[i];
      const right = result[i + 1];
      const prefix = findBunsetsuPrefixToMove(left, right);
      if (prefix) {
        const candidate = [...result];
        candidate[i] = `${left}${prefix}`;
        candidate[i + 1] = right.slice(prefix.length).trimStart();
        if (
          candidate[i + 1].length >= 2 &&
          new Set(candidate.map(normalizeOptionCompareKey)).size === 4
        ) {
          result[i] = candidate[i];
          result[i + 1] = candidate[i + 1];
          changed = true;
        }
      }
    }
    if (!changed) break;
  }

  return result;
};

const normalizeQuizQuestions = (list: any[], articleTexts: string[] = []): QuizQuestion[] => {
  return list.map((rawQ, idx) => {
    const q = { ...rawQ };
    delete q.verifiedFullSentence;

    const isOrdering =
      q.type === "ordering" ||
      q.subType === "ordering" ||
      (Array.isArray(q.orderedSegments) && q.orderedSegments.length === 4);

    if (isOrdering) {
      const baseSentence = String(q.sentence || q.question || "").trim();
      const verifiedFullRaw = cleanSegmentText(String(rawQ.verifiedFullSentence || ""));
      const starSlotIdx = detectStarSlotIndex(baseSentence, q.starSlot);

      const orderedSegsRaw: string[] = Array.isArray(q.orderedSegments)
        ? q.orderedSegments.slice(0, 4).map(cleanSegmentText).filter(Boolean)
        : [];

      const fallbackScramble =
        Array.isArray(q.scrambleItems) && q.scrambleItems.length === 4
          ? q.scrambleItems.map(cleanSegmentText).filter(Boolean)
          : Array.isArray(q.options)
          ? q.options.slice(0, 4).map(cleanSegmentText).filter(Boolean)
          : [];

      const initialSegments =
        orderedSegsRaw.length === 4
          ? normalizeOrderingSegmentBoundaries(orderedSegsRaw)
          : fallbackScramble;

      let normalizedSentence = sanitizeOrderingSentence(
        baseSentence,
        starSlotIdx,
        initialSegments,
        articleTexts,
        String(q.explanation || "")
      );

      let { prefix, suffix } = extractOrderingPrefixSuffix(normalizedSentence);
      let resolvedOrderedSegs: string[] | null = null;

      // 1. 優先確認 orderedSegments / scrambleItems / options 是否能 100% 精準拼回完整句子（零多餘干擾詞、零缺漏）
      const middleFromVerified = verifiedFullRaw
        ? extractMiddleFromFullSentence(verifiedFullRaw, prefix, suffix)
        : null;

      if (middleFromVerified) {
        if (orderedSegsRaw.length === 4) {
          const matchedOrdered = findExactSegmentOrderInMiddle(orderedSegsRaw, middleFromVerified);
          if (matchedOrdered) {
            resolvedOrderedSegs = normalizeOrderingSegmentBoundaries(matchedOrdered);
          }
        }
        if (!resolvedOrderedSegs && fallbackScramble.length === 4) {
          const matchedScramble = findExactSegmentOrderInMiddle(fallbackScramble, middleFromVerified);
          if (matchedScramble) {
            resolvedOrderedSegs = normalizeOrderingSegmentBoundaries(matchedScramble);
          }
        }
        // 2. 若 AI 混入多餘干擾詞（如 より、のに）或與題幹重疊導致無法精準拼回，改從 verifiedFullSentence 挖空段落切出 4 塊自然文節
        if (!resolvedOrderedSegs) {
          const resliced = splitMiddleIntoFourBunsetsu(middleFromVerified);
          if (resliced) {
            resolvedOrderedSegs = normalizeOrderingSegmentBoundaries(resliced);
          }
        }
      }

      // 3. 若無 verifiedFullSentence 或無法透過它反解，檢查原文章參考句是否能 100% 匹配
      if (!resolvedOrderedSegs && orderedSegsRaw.length === 4 && new Set(orderedSegsRaw.map(normalizeOptionCompareKey)).size === 4) {
        const cleanedOrdered = normalizeOrderingSegmentBoundaries(orderedSegsRaw);
        // 再確認最後一格沒有與句尾重複（如「亡く」＋「なくなる」）
        const dedupedSuffix = preventOrderingDuplicateVerb(cleanedOrdered, suffix);
        if (dedupedSuffix !== suffix) {
          suffix = dedupedSuffix;
          const markers = ["①", "②", "③", "④"];
          const slotsStr = markers
            .map((m, i) => (i === starSlotIdx ? `${m}★＿＿` : `${m}＿＿`))
            .join(" ");
          normalizedSentence = assembleOrderingSentence(prefix, slotsStr, suffix);
        }
        resolvedOrderedSegs = cleanedOrdered;
      }

      // 4. 若仍未有 resolvedOrderedSegs，嘗試將 fallbackScramble 中與 verifiedFullSentence 匹配的順序排出（不丟失【正確順序】）
      if (!resolvedOrderedSegs && fallbackScramble.length === 4 && new Set(fallbackScramble.map(normalizeOptionCompareKey)).size === 4) {
        if (verifiedFullRaw) {
          const normFull = normalizeMatchSpan(verifiedFullRaw);
          const indexed = fallbackScramble.map((seg, i) => ({
            seg,
            i,
            pos: normFull.indexOf(normalizeMatchSpan(seg)),
          }));
          if (indexed.every((item) => item.pos >= 0)) {
            indexed.sort((a, b) => a.pos - b.pos);
            resolvedOrderedSegs = normalizeOrderingSegmentBoundaries(indexed.map((item) => item.seg));
          }
        }
      }

      if (
        resolvedOrderedSegs &&
        resolvedOrderedSegs.length === 4 &&
        new Set(resolvedOrderedSegs.map(normalizeOptionCompareKey)).size === 4
      ) {
        // 再次確保句首與第 1 格、句尾與第 4 格絕無重複動詞／詞幹（如「亡く」＋「なくなる」）
        const safePrefix = preventOrderingDuplicatePrefix(resolvedOrderedSegs, prefix);
        const safeSuffix = preventOrderingDuplicateVerb(resolvedOrderedSegs, suffix);
        if (safePrefix !== prefix || safeSuffix !== suffix) {
          prefix = safePrefix;
          suffix = safeSuffix;
          const markers = ["①", "②", "③", "④"];
          const slotsStr = markers
            .map((m, i) => (i === starSlotIdx ? `${m}★＿＿` : `${m}＿＿`))
            .join(" ");
          normalizedSentence = assembleOrderingSentence(prefix, slotsStr, suffix);
        }

        // 以 TypeScript 確定性計算打亂順序、★ 處正解與選項索引，徹底消除 LLM 格位與編號錯亂
        const starAnswerText = resolvedOrderedSegs[starSlotIdx];
        const seed = idx + normalizedSentence.length;
        const perm = ORDERING_PERMUTATIONS[seed % ORDERING_PERMUTATIONS.length];
        const scrambled = perm.map((pIdx) => resolvedOrderedSegs![pIdx]);
        const correctIdx = scrambled.indexOf(starAnswerText);

        // 強制格式：編號(選項文字) → 編號(選項文字) → 編號(選項文字)★ → 編號(選項文字)
        const orderSummary = resolvedOrderedSegs
          .map((seg, slotIdx) => {
            const optNum = scrambled.indexOf(seg) + 1;
            return slotIdx === starSlotIdx ? `${optNum}(${seg})★` : `${optNum}(${seg})`;
          })
          .join(" → ");
        const starOptionNum = correctIdx + 1;
        const combinedPhrase = resolvedOrderedSegs.join("");
        const fullRestoredSentence = reconstructFullSentence(normalizedSentence, combinedPhrase);
        const readingText = sanitizeQuestionReading(String(q.questionReading || ""), fullRestoredSentence);
        const translationText = String(q.questionTranslation || "").trim();

        const cleanGrammarNote = cleanOrderingGrammarExplanation(String(q.explanation || ""));
        const concreteFallback = buildConcreteOrderingExplanation(prefix, resolvedOrderedSegs, suffix);
        const finalGrammarNote =
          cleanGrammarNote && cleanGrammarNote.length >= 12
            ? cleanGrammarNote
            : concreteFallback;

        const explanationLines: string[] = [
          `【完整句子】：${fullRestoredSentence}`,
        ];
        if (readingText) {
          explanationLines.push(`【整句讀音】：${readingText}`);
        }
        if (translationText) {
          explanationLines.push(`【中文翻譯】：${translationText}`);
        }
        explanationLines.push(`【正確順序】：${orderSummary}`);
        explanationLines.push(
          `【★ 正確答案】：第 ${starSlotIdx + 1} 格（★）為「${starOptionNum}. ${starAnswerText}」`
        );
        explanationLines.push(`【接續結構詳解】：${finalGrammarNote}`);

        return {
          ...q,
          id: q.id || `q_ord_${Date.now()}_${idx}`,
          type: "ordering",
          subType: "ordering",
          context: "",
          sentence: normalizedSentence,
          question: normalizedSentence,
          instruction: q.instruction || "★ に入る最もよいものを、1・2・3・4 から一つ選びなさい。",
          questionReading: readingText,
          questionTranslation: translationText,
          scrambleItems: scrambled,
          options: scrambled,
          correctAnswerIndex: correctIdx,
          answer: correctIdx,
          explanation: explanationLines.join("\n"),
        };
      }

      // 最終備援（仍強制輸出【正確順序】與具體接續說明，絕不使用罐頭廢話）
      const dedupedFallback = deduplicateAndShuffleOptions(
        fallbackScramble,
        typeof q.correctAnswerIndex === "number" ? q.correctAnswerIndex : 0,
        "ordering",
        idx + normalizedSentence.length
      );
      const readingText = String(q.questionReading || "").trim();
      const translationText = String(q.questionTranslation || "").trim();
      const starIdxInFallback = dedupedFallback.correctAnswerIndex;
      const starAnswerFallback = dedupedFallback.options[starIdxInFallback] || "";
      const others = dedupedFallback.options.filter((_, i) => i !== starIdxInFallback);
      const fallbackOrder: string[] = [];
      let otherCursor = 0;
      for (let slot = 0; slot < 4; slot++) {
        fallbackOrder.push(slot === starSlotIdx ? starAnswerFallback : others[otherCursor++] || "");
      }
      const fallbackOrderSummary = fallbackOrder
        .map((seg, slotIdx) => {
          const optNum = dedupedFallback.options.indexOf(seg) + 1;
          return slotIdx === starSlotIdx ? `${optNum}(${seg})★` : `${optNum}(${seg})`;
        })
        .join(" → ");
      const fullRestoredFallback =
        verifiedFullRaw || reconstructFullSentence(normalizedSentence, fallbackOrder.join(""));
      const sanitizedFallbackReading = sanitizeQuestionReading(readingText, fullRestoredFallback);
      const cleanRawExp = cleanOrderingGrammarExplanation(String(q.explanation || ""));
      const concreteGrammarFallback = buildConcreteOrderingExplanation(prefix, fallbackOrder, suffix);

      const fallbackExplanationParts: string[] = [
        `【完整句子】：${fullRestoredFallback}`,
      ];
      if (sanitizedFallbackReading) {
        fallbackExplanationParts.push(`【整句讀音】：${sanitizedFallbackReading}`);
      }
      if (translationText) {
        fallbackExplanationParts.push(`【中文翻譯】：${translationText}`);
      }
      fallbackExplanationParts.push(`【正確順序】：${fallbackOrderSummary}`);
      fallbackExplanationParts.push(
        `【★ 正確答案】：第 ${starSlotIdx + 1} 格（★）為「${starIdxInFallback + 1}. ${starAnswerFallback}」`
      );
      fallbackExplanationParts.push(
        `【接續結構詳解】：${cleanRawExp && cleanRawExp.length >= 12 ? cleanRawExp : concreteGrammarFallback}`
      );

      return {
        ...q,
        id: q.id || `q_ord_${Date.now()}_${idx}`,
        type: "ordering",
        subType: "ordering",
        context: "",
        sentence: normalizedSentence,
        question: normalizedSentence,
        questionReading: sanitizedFallbackReading,
        questionTranslation: translationText,
        scrambleItems: dedupedFallback.options,
        options: dedupedFallback.options,
        correctAnswerIndex: starIdxInFallback,
        answer: starIdxInFallback,
        explanation: fallbackExplanationParts.join("\n"),
      };
    }

    // 非排序題（漢字讀音、單字填空、文法助詞、短文理解）
    const rawOptionsList = Array.isArray(q.options) ? q.options : [];
    const rawIdx =
      typeof q.correctAnswerIndex === "number"
        ? q.correctAnswerIndex
        : typeof q.answer === "number"
        ? q.answer
        : 0;

    // 保留 <u>/<ins>/<mark>/** 標記為 【...】 並標準化填空底線符號，確保非閱讀題不洩漏 context
    const isReading = q.type === "reading" || q.subType === "reading";
    let normalizedQuestion = convertUnderlineMarkupToBrackets(String(q.question || "").trim());
    const instructionStr = String(q.instruction || "");
    if (!isReading || instructionStr.includes("（　）") || instructionStr.includes("空欄")) {
      normalizedQuestion = normalizeBlankMarkers(normalizedQuestion);
    }

    const qType = isReading ? "reading" : q.type === "grammar" ? "grammar" : "vocab";
    const { options: finalOptions, correctAnswerIndex: finalIdx } = deduplicateAndShuffleOptions(
      rawOptionsList,
      rawIdx,
      qType,
      idx + normalizedQuestion.length
    );

    const correctOpt = finalOptions[finalIdx] || "";
    const verifiedSentenceStr = String(rawQ.verifiedFullSentence || "");

    if (!isReading) {
      if (normalizedQuestion.includes("___")) {
        normalizedQuestion = verifyAndRepairBlankQuestion(
          normalizedQuestion,
          correctOpt,
          verifiedSentenceStr,
          String(q.explanation || ""),
          articleTexts,
          finalOptions
        );
      }

      const isKanjiReadingQuestion =
        instructionStr.includes("読み方") ||
        instructionStr.includes("読み") ||
        instructionStr.includes("拼音") ||
        (!normalizedQuestion.includes("___") &&
          qType === "vocab" &&
          finalOptions.length === 4 &&
          finalOptions.every((opt) => /^[\u3040-\u309F\u30A0-\u30FFー・\s]+$/.test(opt)) &&
          /[\u4E00-\u9FFF々]/.test(normalizedQuestion));

      const isExplicitUnderlineQuestion =
        instructionStr.includes("下線") || instructionStr.includes("傍線");

      if (
        (isKanjiReadingQuestion || isExplicitUnderlineQuestion) &&
        !/【[^】]+】/.test(normalizedQuestion) &&
        !normalizedQuestion.includes("___")
      ) {
        normalizedQuestion = recoverKanjiOrUnderlineTarget(
          normalizedQuestion,
          correctOpt,
          String(q.targetWord || ""),
          String(q.explanation || ""),
          String(q.questionReading || ""),
          isKanjiReadingQuestion,
          isExplicitUnderlineQuestion
        );
      } else if (
        !isKanjiReadingQuestion &&
        !isExplicitUnderlineQuestion &&
        !normalizedQuestion.includes("___") &&
        !/【[^】]+】/.test(normalizedQuestion)
      ) {
        normalizedQuestion = ensureBlankPresent(
          normalizedQuestion,
          correctOpt,
          verifiedSentenceStr,
          instructionStr
        );
      }
    } else if (normalizedQuestion.includes("___")) {
      normalizedQuestion = verifyAndRepairBlankQuestion(
        normalizedQuestion,
        correctOpt,
        verifiedSentenceStr,
        String(q.explanation || ""),
        articleTexts,
        finalOptions
      );
    }

    let normalizedContext = isReading
      ? normalizeBlankMarkers(convertUnderlineMarkupToBrackets(String(q.context || "").trim()))
      : "";
    if (isReading && normalizedContext) {
      normalizedContext = ensureReadingContextUnderline(normalizedContext, normalizedQuestion);
    }

    const formattedExplanation = formatNonOrderingExplanation(
      rawQ,
      finalOptions,
      finalIdx,
      qType,
      normalizedQuestion,
      instructionStr
    );
    const sanitizedReading = sanitizeQuestionReading(
      String(q.questionReading || ""),
      verifiedSentenceStr || normalizedQuestion
    );

    delete q.answerKeyPoint;
    delete q.optionAnalysis;
    delete q.synonymComparison;

    return {
      ...q,
      id: q.id || `q_${Date.now()}_${idx}`,
      type: qType,
      context: normalizedContext,
      question: normalizedQuestion,
      questionReading: sanitizedReading,
      options: finalOptions,
      correctAnswerIndex: finalIdx,
      answer: finalIdx,
      explanation: formattedExplanation,
    };
  });
};

export const generateDailyStudyQuiz = async (
  items: DailyStudyQuizItem[],
  questionCount: number = 15
): Promise<QuizQuestion[]> => {
  const safeCount = Math.max(3, Math.min(questionCount || 15, 15));
  const { summaryText, articleText, articleTexts } = buildCompactStudyContext(items);

  const focusNote = summaryText
    ? `出題目標內容：${summaryText}${articleText ? `\n參考文章（出題時請保留完整句子，切勿擅自斷句）：\n「${articleText}」` : ""}`
    : "出題範圍：JLPT N4~N3 實用日語綜合能力";

  const distributionNote =
    safeCount === 15
      ? "題型平均混合共 15 題：漢字讀音題（3題）、單字填空題（3題）、文法助詞題（3題）、句子排序題（3題）、短文理解題（3題）。"
      : safeCount === 10
      ? "題型平均混合共 10 題：漢字讀音題（2題）、單字填空題（2題）、文法助詞題（2題）、句子排序題（2題）、短文理解題（2題）。"
      : safeCount === 5
      ? "題型平均混合共 5 題：漢字讀音、單字填空、文法助詞、句子排序、短文理解各 1 題。"
      : "共 3 題：漢字讀音題 1 題、句子排序題 1 題、短文理解題 1 題。";

  const prompt = `你是專業 JLPT 日語教師，請透過「單次生成」設計剛好 ${safeCount} 題多元日文選擇題。
${focusNote}

【題型分配】
${distributionNote}

【各題型規格】
1. 漢字讀音題 (type:"vocab")：context 留空 ""；instruction 為「下線部の漢字の読み方として最もよいものを、1・2・3・4 から一つ選びなさい。」；question 必須為完整日文句且「絕對必須」用【】標記出欲測驗的目標字詞（連同該詞的送假名，例如「三浦さんは『来年は羊のように【穏やかな】年になってほしいです』と話していました。」），同時在 targetWord 填入一模一樣的目標詞（例如 "穏やかな"），絕不可遺漏【】標記！options 必須為 4 個完全互異、絕對不重複的平假名讀音（利用長短音、清濁音、促音或音訓讀差異設計干擾項）。
2. 單字填空題 (type:"vocab")：context 留空 ""；instruction 為「（　）に入る最もよいものを、1・2・3・4 から一つ選びなさい。」；question 必須包含 ___（三個半形底線）挖空，選出最合文意且 4 個互異的單字。挖空處僅能替換該目標單字，不可漏掉前後相鄰的助詞或名詞，且題幹底線前後與句中任何位置「嚴禁」重複出現選項裡的單字或正解動詞（例如：考「する」時必須寫成「今夜は早く荷物を準備 ___ 必要があります。」，嚴禁寫成「今夜は早く荷物を準備 ___ する必要があります。」造成選項與題幹重複出現「する」）。
3. 文法助詞題 (type:"grammar")：context 留空 ""；instruction 為「文の文法として最もよいものを、1・2・3・4 から一つ選びなさい。」；question 必須包含 ___（三個半形底線）挖空，測試助詞、接續詞或動詞變化。
   - 【嚴禁破壞原文／硬塞助詞鐵則】：從參考文章改寫填空題時，___ 的正解必須是「原句中本來就存在且唯一正確的字詞」！嚴禁把原本只有頓號（、）的地方硬改成「の、」或硬塞不存在的助詞（如原文為「東京、大阪」，不可改寫成「東京 ___ 、大阪」配「の」）。嚴禁出現多個選項代入都通順（如「の」與「に」皆通）的模糊題！
   - 【挖空位置與禁止重複／漏字鐵則】：必須先構思完整日文句 verifiedFullSentence（例如「このアンケートは個人が記入するものですか。」或「今夜は早く荷物を準備する必要があります。」），再將欲測驗的那「1 個目標詞彙／助詞／動詞活用形」完整替換成 ___（例如考「が」時必須寫成「このアンケートは個人 ___ 記入するものですか。」；考「する」時必須寫成「今夜は早く荷物を準備 ___ 必要があります。」）。嚴禁把選項裡的字詞或活用原型殘留在 ___ 前後或題幹其他位置（嚴禁出現「準備 ___ する必要があります。」配「する」、「友達 ___ に会う」配「に」、「___ が記入する」配「が」），也嚴禁漏掉目標助詞前方的名詞或漏掉「して」（如「勉強 ___ いる」配「を」）。
   - 【無縫銜接與唯一解鐵則】：將 options[correctAnswerIndex] 直接代入 question 的 ___ 後，必須一字不差等於 verifiedFullSentence，絕不可出現任何疊詞／重複動詞（如「準備するする」），且 4 個選項中僅能有唯一 1 個文法與語意完全成立的正解。
4. 句子排序題 (type:"ordering")：
   - context 留空 ""；instruction 為「★ に入る最もよいものを、1・2・3・4 から一つ選びなさい。」。
   - sentence 必須為「前置語境 ＋ 緊鄰的 ①＿＿ ②＿＿ ③★＿＿ ④＿＿ ＋ 完整句尾結語」的標準空白格式（例如：「お祝いの席で ①＿＿ ②＿＿ ③★＿＿ ④＿＿ 食べられます。」）。
   - 【4 個選項 100% 全數拼回鐵則（嚴禁多餘干擾詞）】：星號排序題的 4 個選項「絕不是」選擇題的干擾項，而是「把完整句子中間部分剛好切成 4 塊後的碎片」！將 4 個選項依正確順序串接後，必須與 sentence 的前置語境及句尾結語精準組成 verifiedFullSentence，不多一字、不少一字，4 個選項必須 100% 全部用到！嚴禁塞入句中沒用到的多餘詞彙（例如多出「より」「のに」等干擾詞）。
   - 【禁止病句與題幹重複鐵則】：題幹前後文已經出現的任何詞彙、詞幹或結尾動詞（例如「なくなる」「決めました」），絕不可再次出現在 4 個選項中！嚴禁出現「亡く」＋「なくなる」、「決め」＋「決めました」、「買って」＋「買いました」、「して」＋「しています」等重複錯誤。
   - 【參考文章完整原句與禁止斷句鐵則】：若取材自上方「參考文章」，請務必依照原文章的完整句子呈現（從原句開頭到句號「。」），絕對不可擅自截斷後半句或提早加上「。」！若第 ④ 格詞段並非句子結尾述語（例如以「ことが」「ので」「ために」或助詞結尾），必須將原句後續的述語與結尾（如「大切です。」「続いています。」）完整保留在 ④＿＿ 後方。
   - 【防劇透鐵則】：絕對禁止將 orderedSegments 的詞段文字填入 ①、②、③★、④ 之間或 ④ 的後方。
   - 【自然文節切分鐵則（嚴禁助詞跨格黏貼）】：4 個詞段必須依照「自然的日文文節／語意單位」切分，助詞與接續助詞（如 なら、たら、から、ので、のに、けど、けれど、ながら、ばかり、だけ、まで、が、を、に、へ、で、と、の、は、も 等）必須附著在前詞尾端，嚴禁拆開並黏到下一個選項開頭！例如應切為「買うなら」＋「どのような」（嚴禁錯切為「買う」＋「ならどのような」）；應切為「雨が降ったので」＋「中止になった」（嚴禁錯切為「雨が降った」＋「ので中止になった」）；應切為「友達と」＋「映画を見る」（嚴禁錯切為「友達」＋「と映画を見る」）。
   - 【唯一解嚴格規範】：4 個詞段在文法與語意上僅能有 1 種合法順序，嚴禁可互相對調的並列詞或無前文的對稱比較句。
   - 【最重要欄位要求】：請務必填寫「orderedSegments」（嚴格依「①→②→③→④ 正確文法順序」填入 4 個互異且 100% 用於句中的純詞段，不可加編號與句號）、「scrambleItems」與「options」（必須僅為 orderedSegments 打亂順序後的同一組 4 個詞段，絕不可添加干擾詞），以及「starSlot」（1~4 整數，對應 ★ 所在格位）；verifiedFullSentence 填寫 4 詞段拼回後的完整無空白日文句；questionReading 填寫與完整句子 100% 逐字對應的平假名；questionTranslation 填寫自然流暢的繁體中文翻譯；explanation 請用繁體中文撰寫【接續結構詳解】，逐段具體解釋「為什麼前一段必須接在後一段前面」（如修飾關係、助詞與動詞的搭配、為何接回句尾），嚴禁只給整句翻譯或罐頭廢話（如「依修飾語置於被修飾語前判斷」），亦不要自己寫選項編號 1/2/3/4、第幾格或 ★，系統會強制產生統一格式與正確的【正確順序】。
5. 短文理解題 (type:"reading")：instruction 為「文章を読んで、次の問いに最も適した答えを選びなさい。」；每題 context 必須各自撰寫一篇 80~120 字完全獨立、不同生活或職場主題的日文短文（嚴禁重複相同句型模板），question 針對該短文提問。

【嚴謹詳解輸出規範（所有題型必遵）】
- 非排序題（單字、文法助詞、閱讀理解）：
  1. answerKeyPoint（【正解關鍵】）：明確指出正解的詞性、接續規則（如動詞普通形／過去式後接什麼、自動詞／他動詞搭配什麼助詞）與此句核心語意。
  2. optionAnalysis（【選項逐一檢討】）：必須列出其餘 3 個錯誤選項（optionText 與 options 完全一致）並逐一說明為何不能選（例如：「『なのに』雖也表轉折，但前面只能接名詞或な形容詞，不能直接接動詞過去式『あった』」），不可遺漏任何一個錯誤選項。
  3. synonymComparison（【補充比較】）：若有近義詞或易混淆表達（如 のに/けれど、から/ので、に/で 等）必填，簡短比較語氣、接續或使用情境差異。
- 星號排序題：explanation 必須逐段解釋各詞段為何依序相接，禁止只寫翻譯。
- 嚴禁敷衍模板：禁止輸出「依句意選擇最適合的答案」、「依修飾語置於被修飾語前判斷」、「其餘選項不符文意」等空泛廢話。

【輸出前自我驗證清單（Self-Check）】
輸出 JSON 前，請逐題確認以下 5 項，任一不合格請當場修正：
1. 把正確選項填回題幹後，是否為 100% 道地、無重複字、無缺字、未硬塞多餘助詞（如「の、」）的日文句子？
2. （排序題）4 個選項是否 100% 全部出現在【完整句子】裡、依自然文節切分、且與題幹無重複？
3. 【正確順序】中的第 3 格（★）或 starSlot 是否與答案索引及【接續結構詳解】完全一致？
4. questionReading 是否與完整句子逐字對應（外來語片假名與助詞無任何錯拼、亂碼，如「リチウムイオン電池」須為「りちうむいおんでんち」）？
5. 非排序題是否完整填寫 answerKeyPoint 與全部 3 個錯誤選項的 optionAnalysis，且不含敷衍模板或錯誤編號？

【嚴格規定】
- 每一題都必須填寫 verifiedFullSentence（將正解代入題幹後的完整日文句），並自我檢查文法與接續完全無誤後再輸出。
- 每一題的 options 必須是 4 個內容完全不重複的純文字選項（絕對不可有兩個相同選項，禁止 A./1. 等前綴，結尾不可加句號），correctAnswerIndex 為 0~3 並確切指向正解。
- 每題必附 questionReading（逐字精準平假名）、questionTranslation（自然流暢繁中翻譯）與嚴謹繁體中文詳解（直接引用日文詞彙解釋，嚴禁寫「故選 3」「應選 2」「第1個選項」等選項編號，因為系統會打亂選項順序）。
- 嚴禁 Emoji 與程式碼字樣（禁止 \\n 字面值與反引號）。
請直接回傳剛好 ${safeCount} 題的 JSON 陣列。`;

  const generated = await callGeminiJson<any[]>(prompt, quizSchema, "測驗出題", QUIZ_TIMEOUT_MS, {
    systemInstruction: QUIZ_SYSTEM_INSTRUCTION,
    temperature: 0.2,
  });
  if (!Array.isArray(generated) || generated.length === 0) {
    throw new Error("未取得有效測驗題目，請稍後再試。");
  }

  return normalizeQuizQuestions(generated, articleTexts);
};

export const generateQuizFromContent = async (
  words: WordDefinition[],
  grammar: GrammarDefinition[],
  specificPrompt?: string,
  questionCount: number = 15,
  jlptLevel?: string,
  sourceArticle?: string
): Promise<QuizQuestion[]> => {
  const items: DailyStudyQuizItem[] = [
    ...words.map((w) => ({ type: "WORD" as const, term: w.word, summary: w.meaning })),
    ...grammar.map((g) => ({ type: "GRAMMAR" as const, term: g.grammarPoint, summary: g.meaning })),
  ];
  if (sourceArticle?.trim()) {
    items.push({ type: "READING", term: "文章閱讀", content: sourceArticle.trim() });
  }
  if (specificPrompt?.trim()) {
    items.push({
      type: "WORD",
      term: specificPrompt.trim(),
      summary: jlptLevel ? `JLPT ${jlptLevel}` : undefined,
    });
  }
  return generateDailyStudyQuiz(items, questionCount);
};

export const generateTargetedQuiz = async (
  targetItem: string,
  questionCount: number = 3,
  level?: string
): Promise<QuizQuestion[]> => {
  const safeCount = questionCount <= 3 ? 3 : 5;
  return generateDailyStudyQuiz(
    [{ type: "WORD", term: targetItem.trim(), summary: level ? `JLPT ${level}` : undefined }],
    safeCount
  );
};

// ==========================================
// 6. 聽力練習與日記批改
// ==========================================
const listeningSchema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    fullContent: { type: Type.STRING },
    translation: { type: Type.STRING },
    segments: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          text: { type: Type.STRING },
          reading: { type: Type.STRING },
          translation: { type: Type.STRING },
          tokens: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                text: { type: Type.STRING },
                dictionaryForm: { type: Type.STRING },
                reading: { type: Type.STRING },
                meaning: { type: Type.STRING },
                type: { type: Type.STRING, enum: ["VOCAB", "GRAMMAR"] },
                jlpt: { type: Type.STRING, enum: ["N5", "N4", "N3", "N2", "N1", "Unknown"] },
                partOfSpeech: { type: Type.STRING },
              },
              required: ["text", "dictionaryForm", "reading", "meaning", "type", "jlpt", "partOfSpeech"],
            },
          },
        },
        required: ["text", "reading", "translation", "tokens"],
      },
    },
  },
  required: ["title", "fullContent", "translation", "segments"],
};

export const fetchListeningMaterial = async (level: string): Promise<any> => {
  const prompt = `生成 JLPT ${level} 日文聽力對話練習（純淨男女對話，嚴禁 XML/HTML/SSML 標籤，行首使用「女：」「男：」），附逐句假名、繁中翻譯與重點詞彙。`;
  const data = await callGeminiJson<any>(prompt, listeningSchema, "聽力教材生成");
  return { ...data, level };
};

export const checkListeningAnswer = async (correctText: string, userInput: string): Promise<any> => {
  const schema = {
    type: Type.OBJECT,
    properties: {
      correct: { type: Type.BOOLEAN },
      similarity: { type: Type.NUMBER },
      feedback: { type: Type.STRING },
    },
    required: ["correct", "similarity", "feedback"],
  };
  const prompt = `比對聽寫日文。正解：「${correctText}」；作答：「${userInput}」。計算相似度(0-100)並以繁體中文簡潔回饋。`;
  return callGeminiJson<any>(prompt, schema, "聽寫比對");
};

const diaryAnalysisSchema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    correctedFullText: { type: Type.STRING },
    overallFeedback: { type: Type.STRING },
    jlptEstimatedLevel: { type: Type.STRING },
    corrections: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          originalText: { type: Type.STRING },
          correctedText: { type: Type.STRING },
          explanation: { type: Type.STRING },
          grammarPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ["originalText", "correctedText", "explanation"],
      },
    },
    vocabGrammarList: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          expression: { type: Type.STRING },
          reading: { type: Type.STRING },
          meaning: { type: Type.STRING },
          type: { type: Type.STRING, enum: ["VOCAB", "GRAMMAR"] },
        },
        required: ["expression", "reading", "meaning", "type"],
      },
    },
  },
  required: ["title", "correctedFullText", "overallFeedback", "jlptEstimatedLevel", "corrections"],
};

export const fetchDiaryCorrection = async (content: string): Promise<DiaryAnalysisResult> => {
  const prompt = `批改初學者（N5~N4程度）的日文日記，保持原意與換行排版（\\n），僅針對明顯錯誤提供繁體中文修正說明，並整理 3~5 個實用單字文法，無 Emoji：
「${content}」`;
  return callGeminiJson<DiaryAnalysisResult>(prompt, diaryAnalysisSchema, "日記批改");
};
