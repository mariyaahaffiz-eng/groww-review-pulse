// Filter to the last 12 weeks, drop duplicates, mask personal data, pick a repeatable sample.
function prepare(rows, runDate) {
  const DAY = 86400000;
  const end = new Date(runDate + 'T23:59:59Z').getTime();
  const start = end - 84 * DAY;
  const mask = t => t
    .replace(/[\w.+-]+@[\w-]+\.\w+/g, '[email]')
    .replace(/(?<!\d)(\+?91[- ]?)?[6-9]\d{9}(?!\d)/g, '[phone]')
    .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, '[pan]');
  const seen = new Set();
  const all = [];
  for (const r of rows) {
    const text = mask(String(r.review_text ?? '').replace(/\s+/g, ' ').trim());
    const ts = Date.parse(String(r.date).replace(' ', 'T') + 'Z');
    if (!text || Number.isNaN(ts) || ts < start || ts > end || seen.has(text)) continue;
    seen.add(text);
    all.push({ date: String(r.date).slice(0, 10), rating: Number(r.rating), helpful: Number(r.helpful_count) || 0, text });
  }
  if (all.length < 50) throw new Error(`Only ${all.length} usable reviews in the 12 weeks to ${runDate}. Export a newer CSV.`);
  all.forEach((r, i) => { r.id = i + 1; });
  let seed = 42;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const detailed = all.filter(r => r.text.split(' ').length >= 8);
  const sample = shuffle([...detailed]).slice(0, 100);
  const feeRe = /charg|\bfee|brokerage|\bdp\b|hidden|deduct|\bgst\b|ddpi|exit ?load|expense ratio|\bamc\b|penalt|debited/i;
  const feeSet = all.filter(r => feeRe.test(r.text) && r.rating <= 3)
    .sort((a, b) => b.helpful - a.helpful).slice(0, 30);
  const dates = all.map(r => r.date).sort();
  const stats = { total: all.length, detailed: detailed.length, sampled: sample.length,
    feeMentions: all.filter(r => feeRe.test(r.text)).length, from: dates[0], to: dates[dates.length - 1],
    lowRatingShare: Math.round(100 * all.filter(r => r.rating <= 2).length / all.length) };
  return { all, sample, feeSet, stats };
}
