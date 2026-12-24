"""Export the last 12 weeks of public Groww Google Play reviews (no usernames).
pip install google-play-scraper ; python scripts/get_reviews.py
"""
import csv
from datetime import datetime, timedelta
from google_play_scraper import Sort, reviews

cutoff = datetime.now() - timedelta(weeks=12)
rows, token = [], None
while True:
    batch, token = reviews("com.nextbillion.groww", lang="en", country="in",
                           sort=Sort.NEWEST, count=200, continuation_token=token)
    rows += [r for r in batch if r["at"] >= cutoff and len((r["content"] or "").split()) >= 5]
    if not batch or batch[-1]["at"] < cutoff or token.token is None:
        break

with open("data/reviews.csv", "w", newline="", encoding="utf-8") as f:
    w = csv.writer(f)
    w.writerow(["date", "rating", "review_text", "helpful_count"])
    for r in rows:
        w.writerow([r["at"].strftime("%Y-%m-%d %H:%M:%S"), r["score"], r["content"], r["thumbsUpCount"]])
print(len(rows), "reviews written to data/reviews.csv")
