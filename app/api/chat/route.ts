import { NextResponse } from 'next/server';
import pool from '@/lib/db';
import { validateSQL } from '@/lib/sqlValidator';
import { generateSQLPrompt, generateSQLReviewPrompt, generateResponsePrompt } from '@/lib/prompts';

const OLLAMA_URL = 'http://localhost:11434/api/generate';
const MODEL = 'llama3:8b'; // Ensure this matches the model you pulled
const MAX_SUMMARY_ROWS = 120;
const MAX_CHART_ROWS = 40;
const MAX_HISTORY_TURNS = 6;

type QueryRow = Record<string, unknown>;
type ChatRole = 'user' | 'assistant';
type HistoryMessage = {
  role: ChatRole;
  content: string;
};
type ChartType = 'bar' | 'line' | 'pie';
type ChartPayload = {
  type: ChartType;
  dataKey: string;
  nameKey: string;
  data: QueryRow[];
};

function stripCodeFences(text: string): string {
  return text
    .replace(/```json/gi, '')
    .replace(/```sql/gi, '')
    .replace(/```/g, '')
    .trim();
}

function isNumericLike(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value === 'string' && value.trim() !== '') return Number.isFinite(Number(value));
  return false;
}

function isCountIntent(message: string): boolean {
  return /\b(how many|count|total count|total|number of)\b/i.test(message);
}

function isLikelyFollowUp(message: string): boolean {
  const normalized = message.trim().toLowerCase();
  if (!normalized) return false;

  const followUpPatterns = [
    /\b(same|previous|above|earlier)\b/,
    /\b(this|that|these|those|it|them)\b/,
    /\b(also|again|now|as well)\b/,
    /\b(show this|plot this|chart this|use that)\b/,
    /\b(total count|exact count)\b/,
  ];

  return followUpPatterns.some((pattern) => pattern.test(normalized));
}

function parseHistory(input: unknown): HistoryMessage[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((item) => {
      const role = item && typeof item === 'object' ? (item as { role?: unknown }).role : null;
      const content = item && typeof item === 'object' ? (item as { content?: unknown }).content : null;
      if ((role === 'user' || role === 'assistant') && typeof content === 'string' && content.trim()) {
        return { role, content: content.trim() } as HistoryMessage;
      }
      return null;
    })
    .filter((item): item is HistoryMessage => item !== null)
    .slice(-MAX_HISTORY_TURNS);
}

function buildHistoryContext(history: HistoryMessage[]): string {
  if (history.length === 0) return '';
  const userTurns = history.filter((turn) => turn.role === 'user');
  if (userTurns.length === 0) return '';
  const lastUser = userTurns[userTurns.length - 1];
  return `Previous user question: ${lastUser.content}`;
}

function extractExactCount(rows: QueryRow[]): number | null {
  if (rows.length !== 1) return null;
  const row = rows[0];
  if (row.total_count !== undefined && isNumericLike(row.total_count)) {
    return Number(row.total_count);
  }
  const numericValues = Object.values(row).filter((value) => isNumericLike(value));
  if (numericValues.length === 1) {
    return Number(numericValues[0]);
  }
  return null;
}

function detectRequestedChartType(message: string): ChartType | null {
  const normalized = message.toLowerCase();
  if (normalized.includes('pie')) return 'pie';
  if (normalized.includes('line')) return 'line';
  if (normalized.includes('bar')) return 'bar';
  return null;
}

function inferChartKeys(rows: QueryRow[]): { nameKey: string; dataKey: string } | null {
  if (rows.length === 0) return null;
  const firstRow = rows[0];
  const keys = Object.keys(firstRow);
  if (keys.length === 0) return null;

  const nameKey =
    keys.find((key) => /name|label|category|year|date|month|segment|status/i.test(key)) || keys[0];

  const dataKey =
    keys.find((key) => /count|total|value|amount|num/i.test(key)) ||
    keys.find((key) => key !== nameKey && isNumericLike(firstRow[key]));

  if (!dataKey) return null;
  return { nameKey, dataKey };
}

function buildChartFromRows(rows: QueryRow[], userMessage: string): ChartPayload | null {
  if (rows.length === 0) return null;
  const wantsChart = /chart|graph|plot|visual|pie|bar|line/i.test(userMessage);
  if (!wantsChart) return null;

  const keys = inferChartKeys(rows);
  if (!keys) return null;

  const { nameKey, dataKey } = keys;
  const data = rows.slice(0, MAX_CHART_ROWS).map((row, index) => ({
    ...row,
    [nameKey]: row[nameKey] ?? `Row ${index + 1}`,
    [dataKey]: isNumericLike(row[dataKey]) ? Number(row[dataKey]) : 0,
  }));

  const preferredType = detectRequestedChartType(userMessage);
  const defaultType: ChartType = /year|date|month|time/i.test(nameKey) ? 'line' : 'bar';

  return {
    type: preferredType || defaultType,
    dataKey,
    nameKey,
    data,
  };
}

function safeParseJsonObject(text: string): Record<string, unknown> | null {
  try {
    return JSON.parse(stripCodeFences(text));
  } catch {
    return null;
  }
}

function normalizeSummaryText(text: string, rowCount: number): string {
  if (!text.trim()) return '';
  if (rowCount === 0) return text;
  return text.replace(/found\s+\d+\s+rows?\s+matching\s+your\s+query\.?/gi, 'Found this result matching your query.');
}

function buildFallbackSummary(rowCount: number): string {
  if (rowCount === 0) return 'No matching records were found.';
  return 'Found this result matching your query.';
}

async function askOllama(prompt: string, format = '') {
  const res = await fetch(OLLAMA_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      prompt: prompt,
      stream: false,
      options: {
        temperature: 0,
      },
      ...(format === 'json' && { format: 'json' }), // Force JSON output if requested
    }),
  });
  if (!res.ok) {
    throw new Error(`Ollama request failed with status ${res.status}`);
  }
  const data = await res.json();
  return String(data.response || '').trim();
}

export async function POST(req: Request) {
  try {
    const payload = await req.json();
    const message = String(payload?.message || '').trim();
    const history = parseHistory(payload?.history);
    if (!message) {
      return NextResponse.json({ response: 'Please enter a question.', chart: null }, { status: 400 });
    }

    // 1. Generate SQL
    const historyContext = isLikelyFollowUp(message) ? buildHistoryContext(history) : '';
    const sqlPrompt = generateSQLPrompt(message, historyContext);
    let rawSql = await askOllama(sqlPrompt);
    
    // Clean up SQL just in case LLM wraps it in markdown
    rawSql = stripCodeFences(rawSql);

    // LLM self-review pass: improve SQL grounding before execution
    const reviewPrompt = generateSQLReviewPrompt(message, historyContext, rawSql);
    const reviewedSql = stripCodeFences(await askOllama(reviewPrompt));
    const reviewedValidation = validateSQL(reviewedSql);
    if (reviewedValidation.isValid) {
      rawSql = reviewedSql;
    }

    // 2. Validate SQL
    const validation = validateSQL(rawSql);
    if (!validation.isValid) {
      return NextResponse.json({ 
        response: `Security Alert: ${validation.error}. Query blocked.`, 
        chart: null 
      });
    }

    // 3. Execute SQL against local PostgreSQL
    let queryResult: QueryRow[] = [];
    try {
      const client = await pool.connect();
      try {
        const result = await client.query(rawSql);
        queryResult = result.rows as QueryRow[];
      } finally {
        client.release();
      }
    } catch (dbError: unknown) {
      const messageText = dbError instanceof Error ? dbError.message : 'Unknown database error';
      return NextResponse.json({ 
        response: `Database Error: Failed to execute query. ${messageText}`, 
        chart: null 
      });
    }

    // 4. Generate grounded natural language response
    const previewRows = queryResult.slice(0, MAX_SUMMARY_ROWS);
    const isTruncated = queryResult.length > previewRows.length;
    const exactCount = isCountIntent(message) ? extractExactCount(queryResult) : null;
    const chart = buildChartFromRows(queryResult, message);

    if (exactCount !== null) {
      return NextResponse.json({
        response: `The total count is ${exactCount}.`,
        chart,
      });
    }

    const responsePrompt = generateResponsePrompt(
      message,
      rawSql,
      queryResult.length,
      previewRows.length,
      isTruncated,
      JSON.stringify(previewRows)
    );
    const finalResultStr = await askOllama(responsePrompt, 'json');
    const parsed = safeParseJsonObject(finalResultStr);
    const modelResponse =
      typeof parsed?.response === 'string'
        ? normalizeSummaryText(parsed.response.trim(), queryResult.length)
        : '';

    return NextResponse.json({
      response: modelResponse || buildFallbackSummary(queryResult.length),
      chart,
    });

  } catch (error: unknown) {
    const messageText = error instanceof Error ? error.message : 'Unexpected error';
    return NextResponse.json({ error: messageText }, { status: 500 });
  }
}
