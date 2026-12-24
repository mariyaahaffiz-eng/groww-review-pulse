// Controlled assembly: counts, quote checks, word limit and fee facts are enforced here, not by the model.
const FEES = {
  dp_charge: {
    name: 'DP (Depository Participant) charge', lastChecked: '2026-12-24',
    bullets: [
      'A DP charge applies when shares are sold from a demat account (delivery). Intraday sells carry no DP charge.',
      'It is charged on each sell transaction.',
      'Sale value of ₹100 or more: ₹20.00 for male investors (₹3.50 depository + ₹16.50 Groww) or ₹19.75 for female investors (₹3.25 + ₹16.50), plus 18% GST.',
      'Sale value below ₹100: the Groww portion is waived; the depository portion (₹3.50 or ₹3.25) plus GST applies.',
      'It is separate from brokerage (₹20 or 0.1% per executed order, whichever is lower, minimum ₹5).',
      'Statutory and regulatory charges, such as STT, stamp duty, exchange and SEBI charges, are also separate.'
    ],
    links: ['https://groww.in/pricing', 'https://groww.in/help/stocks,-f&o,-ipo-&-mtf/sx-demat-account/how-much-does-groww-charge-for-stocks-1']
  },
  brokerage: {
    name: 'Equity brokerage', lastChecked: '2026-12-24',
    bullets: [
      'Brokerage is charged on each executed equity order.',
      'It is ₹20 or 0.1% of trade value, whichever is lower.',
      'The minimum is ₹5 per executed order.',
      'GST and statutory charges are separate.',
      'Selling delivery shares can also carry a separate DP charge.'
    ],
    links: ['https://groww.in/pricing', 'https://groww.in/help/stocks,-f&o,-ipo-&-mtf/sx-demat-account/how-much-does-groww-charge-for-stocks-1']
  }
};
const runDate = $now.setZone('Asia/Kolkata').toFormat('yyyy-MM-dd');
const rows = $('Read CSV').all().map(i => i.json);
const { all, sample, stats } = prepare(rows, runDate);
const byId = new Map(all.map(r => [r.id, r]));
const ai = JSON.parse($input.first().json.choices[0].message.content.replace(/^```(json)?|```$/g, '').trim());
if (!Array.isArray(ai.themes) || ai.themes.length < 3 || ai.themes.length > 5) throw new Error('Model must return 3 to 5 themes');
const inSample = new Set(sample.map(r => r.id));
const used = new Set();
const themes = ai.themes.map(t => {
  const ids = (t.review_ids || []).filter(id => inSample.has(id) && !used.has(id) && used.add(id));
  return { name: t.name, kind: t.kind, summary: t.summary, count: ids.length,
    lowRated: ids.filter(id => byId.get(id).rating <= 3).length, ids: new Set(ids) };
});
const top = themes.filter(t => t.kind === 'issue').sort((a, b) => b.lowRated - a.lowRated).slice(0, 3);
if (top.length < 3) throw new Error('Fewer than 3 issue themes');
const quotes = top.slice(0, 2).map(t => {
  const q = (ai.quotes || []).find(q => q.theme === t.name && t.ids.has(q.review_id) && byId.get(q.review_id).text.includes(q.quote))
    ;
  if (q) return { theme: t.name, text: q.quote, rating: byId.get(q.review_id).rating, date: byId.get(q.review_id).date };
  // Fallback: take the opening words of a low-rated review in the theme, straight from the CSV.
  const r = [...t.ids].map(id => byId.get(id)).find(r => r.rating <= 3 && r.text.split(' ').length >= 8);
  if (!r) throw new Error(`No usable quote for theme ${t.name}`);
  return { theme: t.name, text: r.text.split(' ').slice(0, 14).join(' '), rating: r.rating, date: r.date };
});
const fee = FEES[ai.fee?.key];
if (!fee) throw new Error(`No verified fact sheet for the detected fee "${ai.fee?.key}". Add one to FEES with official links first.`);
const evidence = (ai.fee.evidence_ids || []).filter(id => byId.has(id));
if (!evidence.length) throw new Error('Fee issue has no supporting reviews');
const fq = ai.fee.quote;
if (!fq || !evidence.includes(fq.review_id) || !byId.get(fq.review_id).text.includes(fq.quote)) throw new Error('Fee quote is not verbatim from a supporting review. Run again.');
quotes.push({ theme: 'Fee confusion', text: fq.quote, rating: byId.get(fq.review_id).rating, date: byId.get(fq.review_id).date });
const praise = themes.filter(t => t.kind === 'praise').reduce((n, t) => n + t.count, 0);
const actions = (ai.actions || []).slice(0, 3);
if (actions.length !== 3) throw new Error('Need exactly 3 actions');
const pulse = [
  `# Groww Weekly Product Pulse: ${runDate}`,
  `${stats.total} reviews, ${stats.from} to ${stats.to}; ${stats.lowRatingShare}% rated 1-2★. Themes from a ${stats.sampled}-review sample of detailed reviews (${praise} were praise).`,
  `## Top 3 issue themes`,
  ...top.map((t, i) => `${i + 1}. **${t.name}** (${t.lowRated} rated 1-3★): ${t.summary}`),
  `## User quotes`,
  ...quotes.map(q => `- "${q.text}" (${q.rating}★)`),
  `## Fee confusion`, `${ai.fee.confusion} ${stats.feeMentions} of ${stats.total} reviews mention fees or charges (keyword count).`,
  `## Key observation`, ai.key_observation,
  `## Actions`, ...actions.map((a, i) => `${i + 1}. ${a}`)
].join('\n');
const words = pulse.replace(/[#*]|^-|\d\./gm, ' ').split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length;
if (words > 250) throw new Error(`Pulse is ${words} words (limit 250). Run again.`);
const feeIssue = { fee: fee.name, confusion: ai.fee.confusion, supporting_reviews: evidence.length };
const snippet = [`**${fee.name}**`, ...fee.bullets.map(b => `- ${b}`), '', 'Sources:', ...fee.links, `Last checked: ${fee.lastChecked}`].join('\n');
const record = { date: runDate, top_themes: top.map(t => ({ theme: t.name, low_rated_in_sample: t.lowRated })),
  weekly_pulse: pulse, identified_fee_issue: feeIssue, explanation_bullets: fee.bullets,
  source_links: fee.links, last_checked: fee.lastChecked };
const subject = `Weekly Product Pulse + Customer Clarification — ${fee.name}`;
const emailBody = `${pulse.replace(/^#+ |\*\*/gm, '')}\n\n----- Reusable support snippet -----\n${snippet.replace(/\*\*/g, '')}`;
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const toHtml = md => md.split('\n').filter(Boolean).map(l => {
  const h = esc(l).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  return h.startsWith('#') ? `<h4>${h.replace(/^#+ /, '')}</h4>` : `<p>${h}</p>`;
}).join('');
const preview = `<div style="text-align:left">${toHtml(`**Email subject:** ${subject}\n${pulse}\n## Fee explainer (${evidence.length} supporting reviews)\n${snippet}`)}</div>`;
return [{ json: { record, noteText: `\n\n=== ${runDate} ===\n${JSON.stringify(record, null, 2)}\n`, subject, emailBody, preview, pulse, snippet, words } }];
