"""Reproduce the walkthrough from the original UCI Bike Sharing ZIP.

No network or file writes. Usage: python verify_bike.py PATH_TO_ZIP
Data source: Fanaee-T, H. (2013), UCI, doi:10.24432/C5W894, CC BY 4.0.
"""
import csv
import hashlib
import io
import json
import sys
import zipfile
from collections import defaultdict
from datetime import date
from pathlib import Path

source = Path(sys.argv[1])
if not source.is_file() or source.stat().st_size > 10_000_000:
    raise SystemExit("Expected the original UCI 275 ZIP")
digest = hashlib.sha256(source.read_bytes()).hexdigest()
if digest != "b70182d0d0508e9abbb79306ce5c0cec34869000f8220175ac83d11dbe845401":
    raise SystemExit("Source has changed. Review the new data and metadata before comparing.")
with zipfile.ZipFile(source) as z, z.open("hour.csv") as raw:
    rows = list(csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8-sig")))

by_weather = defaultdict(list)
keys = set()
for row in rows:
    dt = date.fromisoformat(row["dteday"])
    hour = int(row["hr"])
    k = (dt, hour)
    assert 0 <= hour <= 23 and k not in keys
    keys.add(k)
    count = int(row["cnt"])
    assert count == int(row["casual"]) + int(row["registered"])
    by_weather[int(row["weathersit"])].append(count)
start, end = min(keys)[0], max(keys)[0]
output = {
    "sha256": digest, "file": "hour.csv", "rows": len(rows),
    "first_date": start.isoformat(), "last_date": end.isoformat(),
    "nominal_hours_minus_keys": ((end - start).days + 1) * 24 - len(keys),
    "grouped": {
        code: dict(n=len(values), total=sum(values), mean=round(sum(values) / len(values), 2))
        for code, values in sorted(by_weather.items())
    },
}
print(json.dumps(output, indent=2))
