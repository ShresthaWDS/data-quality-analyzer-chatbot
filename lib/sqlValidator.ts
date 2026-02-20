export function validateSQL(query: string): { isValid: boolean; error?: string } {
  const upperQuery = query.toUpperCase();
  
  // Forbidden keywords to prevent mutations
  const forbiddenKeywords = [
    'DROP', 'DELETE', 'UPDATE', 'INSERT', 'ALTER', 'TRUNCATE', 
    'GRANT', 'REVOKE', 'EXEC', 'CREATE', 'REPLACE'
  ];

  for (const keyword of forbiddenKeywords) {
    // Regex ensures we match whole words only (e.g., prevents flagging a column named "DROP_DATE")
    const regex = new RegExp(`\\b${keyword}\\b`);
    if (regex.test(upperQuery)) {
      return { isValid: false, error: `Unauthorized SQL keyword detected: ${keyword}` };
    }
  }

  if (!upperQuery.includes('SELECT')) {
    return { isValid: false, error: 'Only SELECT queries are allowed.' };
  }

  return { isValid: true };
}