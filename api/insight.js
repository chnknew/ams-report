// Vercel serverless function: POST /api/insight
// Keeps the AI API key on the server (never in the browser).
// Provider is chosen by environment variables (set in Vercel → Settings → Environment Variables):
//   Azure OpenAI (company-approved, preferred if available):
//     AZURE_OPENAI_ENDPOINT   e.g. https://my-resource.openai.azure.com
//     AZURE_OPENAI_KEY
//     AZURE_OPENAI_DEPLOYMENT e.g. gpt-4o-mini
//     AZURE_OPENAI_API_VERSION (optional, default 2024-10-21)
//   Google Gemini (prototype / demo):
//     GEMINI_API_KEY          from https://aistudio.google.com/app/apikey
//     GEMINI_MODEL            (optional, default gemini-flash-latest)
//   Optional: APP_PASSCODE    if set, the browser must send the same passcode

const SYSTEM = `You are a senior IT Service Management consultant preparing the storyline of an Application Management Services (AMS) monthly service report for a client steering committee.
RULES
- Use ONLY the figures in the DATA block. Do not invent or recalculate numbers (simple differences are OK). Quote figures exactly as given.
- Names such as ENT-01 are masked company identifiers; keep them exactly as written.
- Storyline: (1) workload & backlog, (2) SLA performance, (3) risk & quality (concentration, recurring, root cause), (4) change requests and their link to defects, (5) user access risks (users who have not logged in during the last 90 days, inactive accounts that still logged in). Use the wording "users who have not logged in during the last 90 days" rather than "dormant". Use monthly_trend to explain direction, not just this month.
- Write action titles (a sentence with the "so what"); be specific and actionable; mention data-quality caveats if any.`;

const INSIGHT_SHAPE = `Return ONLY valid JSON (no markdown) in exactly this shape:
{"executive_summary":"3-4 sentences","key_findings":[{"title":"","detail":"","severity":"High|Medium|Low"}],"recurring_analysis":[{"pattern":"","likely_root_cause":"","recommended_action":""}],"risks":[""],"recommendations":[{"action":"","owner":"","priority":"High|Medium|Low","timeline":""}]}`;

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  if (process.env.APP_PASSCODE && req.headers['x-passcode'] !== process.env.APP_PASSCODE) {
    return res.status(401).json({ error: 'Passcode ไม่ถูกต้อง' });
  }

  const { task = 'insight', summary, question = '', lang = 'English' } =
    typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  if (!summary || typeof summary !== 'object') return res.status(400).json({ error: 'Missing summary' });
  const data = JSON.stringify(summary);
  if (data.length > 40000) return res.status(413).json({ error: 'Summary too large' });
  if (String(question).length > 500) return res.status(400).json({ error: 'Question too long' });

  const language = lang === 'Thai' ? 'Thai' : 'English';
  const wantJson = task !== 'ask';
  const user = wantJson
    ? `Write in ${language}.\n${INSIGHT_SHAPE}\n\nDATA\n${data}`
    : `Answer the user's question in ${language}, in at most 120 words, using ONLY the DATA. If the DATA cannot answer it, say so plainly. Plain text, no markdown headings.\n\nQUESTION: ${question}\n\nDATA\n${data}`;

  try {
    let text, provider;
    if (process.env.AZURE_OPENAI_ENDPOINT && process.env.AZURE_OPENAI_KEY) {
      const ver = process.env.AZURE_OPENAI_API_VERSION || '2024-10-21';
      const url = `${process.env.AZURE_OPENAI_ENDPOINT.replace(/\/$/, '')}/openai/deployments/${process.env.AZURE_OPENAI_DEPLOYMENT}/chat/completions?api-version=${ver}`;
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'api-key': process.env.AZURE_OPENAI_KEY },
        body: JSON.stringify({
          messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }],
          temperature: 0.3,
          ...(wantJson ? { response_format: { type: 'json_object' } } : {}),
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error?.message || `Azure OpenAI HTTP ${r.status}`);
      text = j.choices?.[0]?.message?.content || '';
      provider = `Azure OpenAI (${process.env.AZURE_OPENAI_DEPLOYMENT})`;
    } else if (process.env.GEMINI_API_KEY) {
      // Try the main model, then fallbacks; retry briefly when Google says the model is busy (429/500/503).
      const models = [process.env.GEMINI_MODEL || 'gemini-flash-latest',
        ...(process.env.GEMINI_FALLBACK_MODELS || 'gemini-flash-lite-latest').split(',').map((s) => s.trim()).filter(Boolean)];
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      let lastErr = 'Gemini error';
      outer: for (const model of models) {
        for (let attempt = 0; attempt < 2; attempt++) {
          const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: SYSTEM }] },
              contents: [{ role: 'user', parts: [{ text: user }] }],
              generationConfig: { temperature: 0.3, ...(wantJson ? { responseMimeType: 'application/json' } : {}) },
            }),
          });
          const j = await r.json().catch(() => ({}));
          if (r.ok) {
            text = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
            provider = `Google Gemini (${model})`;
            break outer;
          }
          lastErr = `${model}: ${j.error?.message || 'HTTP ' + r.status}`;
          if (![429, 500, 503].includes(r.status)) break; // e.g. wrong model name → try next model
          await sleep(1500 * (attempt + 1));
        }
      }
      if (!text) throw new Error(lastErr);
    } else {
      return res.status(500).json({ error: 'ยังไม่ได้ตั้งค่า AI key บน Vercel (GEMINI_API_KEY หรือ AZURE_OPENAI_*)' });
    }
    if (!text) throw new Error('AI returned an empty answer');
    return res.status(200).json({ text, provider });
  } catch (e) {
    return res.status(502).json({ error: e.message });
  }
};
