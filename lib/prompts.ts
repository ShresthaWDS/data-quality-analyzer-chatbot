export const TABLE_SCHEMA = `
Table: customers
Columns:
- customer_id (integer)
- dwh_id (uuid)
- first_name (varchar)
- last_name (varchar)
- email_address (varchar)
- phone_number (varchar)
- date_of_birth (date)
- country_code (varchar)
- postcode (varchar)
- customer_status (varchar) - Active, Suspended, etc.
- created_datetime (timestamp)
- updated_datetime (timestamp)
- marketing_opt_in (boolean)
- segment (varchar) - Retail, SME, Corporate
- data_source (varchar)
- run_date (date)

Data Quality Rules Context:
- Completeness errors: customer_id_null, email_address_blank, first_name_blank
- Validity errors: wrong_email_address_regex_format, date_of_birth_in_future, phone_number_validation
`;

export const generateSQLPrompt = (userQuery: string, historyContext = '') => `
You are a PostgreSQL expert. Given the schema below, generate ONLY a valid PostgreSQL SELECT query to answer the user's question. 
Do not explain the query, do not use markdown blocks, return ONLY the raw SQL string.

Rules:
- Return exactly one SELECT query.
- Use only the table and columns from the provided schema.
- For "future date of birth" logic, use: date_of_birth > CURRENT_DATE.
- If the user asks for birth year, use: EXTRACT(YEAR FROM date_of_birth)::int AS birth_year.
- Add clear aliases for computed/aggregated columns (for example: total_count).
- Treat the current user question as standalone by default.
- Only use Conversation Context if the current question is clearly a follow-up (for example: "I need total count", "show this in pie chart", "same filter").
- If the user asks for a count/total/how many/number of records, return an exact count query using COUNT(*)::int AS total_count with the correct filters (not EXISTS).
- If the user asks for chart output, return aggregated category rows suitable for plotting (category + numeric measure).
- Do not add filters the user did not ask for.
- Only use run_date filtering when the user explicitly asks for latest/current run or asks by date/run_date.
- For overall totals (for example "total customers by segment/status"), count across all matching rows unless user explicitly asks for a specific run_date or latest run.

Schema:
${TABLE_SCHEMA}

Conversation Context:
${historyContext || 'No prior context'}

User Question: ${userQuery}
SQL Query:`;

export const generateSQLReviewPrompt = (
  userQuery: string,
  historyContext: string,
  candidateSql: string
) => `
You are a strict PostgreSQL SQL reviewer.
Your task: correct the candidate SQL so it answers the user question exactly.
Return ONLY one raw SQL SELECT query. No explanations, no markdown.

User Question:
${userQuery}

Conversation Context:
${historyContext || 'No prior context'}

Candidate SQL:
${candidateSql}

Correction rules:
- Output exactly one SELECT query.
- Use only schema columns.
- If question asks for count/how many/total/number, use exact COUNT(*)::int AS total_count. Do not use EXISTS.
- If question requests chart-like output, return grouped category rows with one numeric measure.
- Do not inject extra filters not requested by the user.
- Only add run_date constraints when explicitly requested by the user.
- Do not use LIMIT/OFFSET/TABLESAMPLE for count totals or aggregated chart totals unless user explicitly requests top/bottom N.
- Preserve user intent precisely (filters/segment/status/date conditions).

Corrected SQL:
`;

export const generateResponsePrompt = (
  userQuery: string,
  executedSql: string,
  rowCount: number,
  previewRowCount: number,
  isTruncated: boolean,
  sqlResultPreview: string
) => `
You are a helpful Data Quality Analyzer AI.
User Question: ${userQuery}
Executed SQL: ${executedSql}
Total Rows Returned: ${rowCount}
Rows Included In Preview: ${previewRowCount}
Preview Is Truncated: ${isTruncated}
SQL Result Preview JSON: ${sqlResultPreview}

Strict grounding rules:
- Use only the values present in SQL Result Preview JSON.
- Do not invent years, ranges, totals, categories, or percentages.
- If Preview Is Truncated is true, do not make claims about all rows. Say "based on the first ${previewRowCount} rows".
- If rowCount is 0, clearly state no matching records.
- Output ONLY valid JSON with this exact shape:
{
  "response": "grounded summary"
}
`;
