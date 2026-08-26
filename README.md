# Hearing Tracker

A small local app for tracking day-to-day fluctuations in your hearing —
built with Meniere's disease in mind, where the point is spotting trends
and correlating them with symptoms, not producing a clinical audiogram.

## What it does

- Runs a quick hearing test in your browser: 6 frequencies (250, 500,
  1000, 2000, 4000, 8000 Hz), tested separately in each ear via
  headphones (uses stereo panning, so headphones are required — laptop
  speakers won't separate the channels).
- For each frequency/ear, you drag a slider down until the tone is at
  the edge of audibility and lock it in. This isn't a calibrated
  clinical measurement, but it's *consistent*, which is what matters for
  tracking your own trend line over time.
- Also logs same-day symptom ratings (tinnitus, vertigo, aural
  fullness) and free-text notes, so you can eyeball whether hearing dips
  track with other Meniere's symptoms.
- Stores everything locally in a SQLite file (`hearing_data.db`) — no
  cloud, no account.
- History tab charts your threshold over time per frequency/ear, plus a
  session log and CSV export.

## Setup

```bash
cd hearing-tracker
python3 -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
```

## Run it

```bash
uvicorn main:app --reload
```

Then open **http://127.0.0.1:8000** in your browser. Plug in headphones
first — the test is meaningless without stereo separation.

## Notes on accuracy

- Your system/headphone volume level matters a lot for comparability —
  try to keep it the same across sessions (e.g. always plug in at the
  same OS volume level, don't run it right after changing volume for a
  video call).
- This measures *relative* threshold on an arbitrary -60 to 0 dB scale
  tied to your slider position, not real dB HL like a clinical
  audiogram. Don't compare the numbers to a doctor's report directly —
  do compare them to your own past sessions.
- "I can't hear it at all" logs a sentinel value (5, above the normal
  0-to-fail range) so a total miss is visually distinct from a loud-but-
  audible result on the chart.
- Test daily at a similar time of day if you can — hearing in Meniere's
  can fluctuate within a day too, and consistency in *when* you test
  will make the trend line more meaningful than the absolute numbers.

## Data

Everything lives in `hearing_data.db` next to `main.py`. Back it up like
any other file — copy it, put it in a synced folder, whatever you'd
normally do. The `/api/export.csv` endpoint (also linked from the
History tab) gives you a portable CSV if you want to analyze it
elsewhere or bring it to an appointment.

## Extending it

Some ideas if you want to take this further:
- Add a "quick test" mode with fewer frequencies for days you don't
  have 5 minutes.
- Swap the ascending-slider method for an actual up/down staircase
  algorithm (closer to real audiometry).
- Add a reminder/notification so testing becomes a habit.
