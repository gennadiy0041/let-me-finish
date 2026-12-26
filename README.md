# Let Me Finish

"Who interrupted whom?" A free test for phone bots.

Phone bots decide that you have finished when you go silent for a moment. Then they start to talk, even if you only looked for a number. This page finds those moments in a recorded call. It shows how long the caller had been silent, and what a longer wait would change.

Made for the contest Innovate for Inclusion 2, theme "Every voice heard".

It is for the teams that release phone bots, and for the organisations that want proof before they talk to an operator.

**Open the page: https://gennadiy0041.github.io/let-me-finish/**

## Open it

Use the address above, or download this folder and open `index.html` with a double-click. There is nothing to install and no server. After loading, the page works without a network. It needs a current browser.

The page has four sections:

1. **Hear it.** A scripted call with one question.
2. **Try it.** Press a button when you pause, and see which of five documented settings would have cut in.
3. **Test a bot.** Three sample calls, or your own recording with two channels: the caller on one, the bot on the other. The first (left) channel is taken as the caller, and you can swap them. Up to 10 minutes and 120 MB. Then a table of every bot start, a "what would help" calculation, four other ways in to fill by hand, and a report to print or download.
4. **Evidence.** Our measurements with their weak points, the public rule we quote, the settings with links, published research, limits, licences.

A recording stays in the browser. The page has no code that sends a recording. A security rule (`connect-src 'none'`) also blocks the usual ways to upload. Nothing is stored: your decisions and notes are kept only until you close the page.

## Files

| File | What it is |
|---|---|
| `index.html`, `style.css`, `app.js` | the page |
| `analyser.js` | the rules that find a cut-in; the same file runs in the page and in Node |
| `checks.js` | the checks around the rule: quiet channels, voices on both channels, short sounds |
| `commonrule.js` | our reading of the interruption rules in DeepEval's documentation (docs v4.3.7); not DeepEval's code |
| `lanes.js` | draws a call as two lanes |
| `data-calls.js` | five scripted calls with synthetic voices, MP3 as base64 |
| `data-results.js` | every measured or quoted number on the page that is not computed live; the measured part is written by `measure/write-results.js` |
| `tests/` | tests for Node and for the page; `tests/page-check.json` is the last result of the page test |
| `tools/` | makes the sample calls and checks them |
| `measure/` | the measurement on real speech: the plan (`protocol.json`), the scripts, the raw lines, and all results in `RESULTS.md` |
| `LICENSE`, `LICENCES.txt` | our licence (MIT), and the licences of other people's work |

## The rules

Version 1.0. Fixed arithmetic, no AI. Each channel is judged at the sample rate of the decoded sound: a WAV file keeps its own rate, other files are decoded at 48 kHz.

1. Level: a 20 ms window every 10 ms, mean removed, power in dB.
2. Background: the 10th percentile of the levels, not below -75 dB.
3. Speech threshold: the highest of background + 8 dB, -50 dB, and the 98th percentile - 35 dB. The "off" threshold is 3 dB lower.
4. Speech starts after 3 steps above the threshold. It ends after 180 ms below the "off" threshold, dated back to the first quiet step. Parts under 80 ms are dropped.
5. Echo: a step is ignored if the other channel is more than 20 dB louder at that moment.
6. Quality: the 98th minus the 10th percentile. Under 12 dB the page refuses to judge. From 12 to 20 dB it judges with a warning.
7. Bot turns: bot speech less than 1 s apart is one turn, unless the caller finished saying something in between.
8. Each bot start gets one result:
   - "Spoke over the caller": the caller had been speaking for at least 100 ms and still was.
   - "Cut in on a pause": the caller was silent, and went on within 3 s while the bot was still talking.
   - "Opening line": the caller had not spoken yet.
   - "Asked again before the caller spoke": the bot had spoken last.
   - "Normal reply": everything else.
9. Pauses inside a turn: gaps of 200 ms or more in the caller's speech. A gap is not counted when a bot turn ends inside it, or when the caller only made a sound during a bot turn that was not a cut-in.
10. "Bot waits T": a pause of T or longer is a cut-in. Starts over the caller stay in the count at every T, because a longer wait is not known to help there. Extra silence is T minus the wait the bot has now (the median of its normal replies).
11. "Wait longer only after the first cut-in": the current wait until the first cut-in, then T.

The tester can change every result. Changed rows are marked in the table and in the report.

If you change a rule, change `RULES` in `analyser.js` too.

### Checks around the rule

`checks.js`, version 1.0, was written after the measurement. It never changes what the rule says about a bot start. So the measured numbers belong to `analyser.js` 1.0 as it is.

1. Quiet channel: if the loud level (98th percentile) of a channel is under -35 dB, the channel is made louder to -22 dB before the rule looks at it, and the page says so. Under -60 dB the page says that it found no sound.
2. Voices on both channels: the page compares the two channels. If one follows the other at the same distance in dB (up to 0.4 s later) for too much of the speech time, the page refuses to judge. For a smaller part it judges and warns about an echo.
3. Short sound: a cut-in that rests on a caller sound under 1 s gets the mark "Short sound: listen". It can be an "okay" or a breath.
4. Caller first: if the channel taken as the caller speaks first, the page asks if the channels are swapped.

Our look at these checks is in `measure/RESULTS.md`. We chose the limits on the same recordings, so it is not an independent test.

## Tests

```
npm test
python -X utf8 tests/page.py --work DIR --axe PATH/axe.min.js --shots DIR
```

The first needs only Node 22. The second needs Python with Playwright and NumPy, Microsoft Edge, and ffmpeg. `--axe` and `--shots` can be left out. axe-core is not part of this folder. `DIR` should be outside this folder.

The page test opens the page from a file and over http on the same computer. It clicks through all sections, checks the texts, uses the keyboard only, tries files that must be refused, quiet, leaking and swapped channels, checks sizes, that the answer is inside a low window, contrast, large text, reduced motion, high contrast mode and printing, and makes sure that nothing is requested after loading.

## Measured on real speech

Everything is in `measure/RESULTS.md`. The plan was committed before the run. In short:

- 280 calls made from 140 recorded sentences in five languages: 140 where the bot jumps into a pause, 140 where it waits for the end.
- In 140 calls the bot jumped into the pause. DeepEval 4.3.7, the real package with its default settings, recorded nobody as interrupting in 97, the caller in 34, and the bot in 9. It gave no wrong alarm in the 140 other calls. It does not say whose fault an interruption is.
- **Our rule did not reach the mark we had set** (precision and recall of at least 0.95). It found 120 of 140 cut-ins. The other 20 are outside its reach, see limit 7. 7 of its 127 alarms on clean sound were wrong, 6 of them in English recordings. So the upload and every report are marked "experimental".
- A short "okay" or a breath while the bot gives a correct reply is also counted as a cut-in. Our test had no such calls, so the real number of wrong alarms can be higher.
- Smart Turn v3.2 took 121 of 140 pauses inside a sentence for the end, on phone sound. This part is small: 28 recordings per language, not the planned 200.

These numbers describe the grid we chose, not how often it happens in real calls.

The first screen says that a public rule records it the other way round: the caller interrupted. This is true for that call: the real package records the caller and not the bot (`measure/raw/deepeval-scripted.jsonl`). DeepEval also says that a caller who interrupts is not always the bot's fault, and another score in the same package, Turn-Taking Naturalness, counts it against the bot's reply.

### Count the results again

This needs only Node 22. It reads the raw lines in `measure/raw`.

```
node measure/score.js             all numbers as JSON
node measure/write-results.js     writes data-results.js and measure/RESULTS.md again
```

### Run the measurement again

This needs Python 3.10 with NumPy and ONNX Runtime, Node 22 and ffmpeg. Keep all downloads outside this folder. The steps, one after another:

1. Fetch the speech clips (FLEURS, about 162 MB of sound, no account), one language at a time: `python -I -X utf8 measure/fetch-fleurs.py --out FLEURS --lang en_us --mb 34.4`. The other sizes: `de_de` 26.6, `fr_fr` 28.4, `es_419` 30.4, `pl_pl` 41.8.
2. Choose the clips: `python -I -X utf8 measure/choose-clips.py --fleurs FLEURS --model silero_vad.onnx --out measure/clips.json`.
3. Make the calls: `python -I -X utf8 measure/build-calls.py --fleurs FLEURS --sound SOUND --out measure/raw/calls.jsonl`. The random seed is in the plan, so the same calls come out.
4. Our rule: `node measure/run-ours.js --calls measure/raw/calls.jsonl --sound SOUND --out measure/raw/ours.jsonl`.
5. DeepEval 4.3.7, in its own virtual environment, and Smart Turn v3.2: the commands are at the end of `measure/RESULTS.md`.
6. Look at the checks around the rule: `node measure/look-checks.js --calls measure/raw/calls.jsonl --sound SOUND --out measure/raw/checks-look.json`. It takes about 4 minutes.
7. Write the results: `node measure/write-results.js`. The script checks some of its sentences against the numbers and stops if they no longer fit. Read the others yourself.

Checksums of the models and of every script that was fixed before the run are in `measure/protocol.json`. A test fails if one of these files changes.

## Not checked

- No person with a speech disability has tested this yet. We did not imitate anyone's speech.
- No screen reader was used. NVDA was not on the computer. The page test checks names, roles, headings and live messages by script only.
- Only Microsoft Edge was used. Firefox, Safari and real phones were not tried. Phone sizes were tested as window sizes.
- Nobody listened to the 140 recordings of the measurement. The true times come from how we built the calls.
- The checks for leaking channels were tried on leaks that we made ourselves, not on real phone lines.
- An automatic check is not proof of conformity.

## Limits

1. It measures the bot's timing. It does not measure whether the bot understands the speech.
2. The rule is experimental. It did not reach the mark that we had set before the test.
3. Our test speech is from people who read sentences aloud. The data set does not say if any of them has a speech disability. It does not represent stuttering, dysarthria or speech after a stroke.
4. A short "okay" or a breath while the bot gives a correct reply is counted as a cut-in. Our test had no such calls. Rows with a caller sound under 1 second are marked "Short sound: listen".
5. A caller who interrupts the bot on purpose soon after it starts can look like a cut-in. The tester decides.
6. A caller who gives up after a cut-in is not detected in a free recording. Use the script with known pauses.
7. If the bot finishes its sentence before the caller goes on, or the caller goes on more than 3 seconds after the bot start, the rule calls it a normal reply.
8. The two voices must be on separate channels. If they leak into each other, the page refuses to judge or warns. A quiet echo that comes later can still give a wrong alarm without a warning.
9. The settings in the table are product values, not operators' settings. We called no operator.
10. No law we found sets a number of seconds. A cut-in is a quality problem, not proof of a breach.
11. EN 301 549 V4.1.1 was published in September 2026. On 26 December 2026 the [page of the European Commission](https://digital-strategy.ec.europa.eu/en/policies/web-accessibility-directive-standards-and-harmonisation) still named V3.2.1 as the latest version cited in the Official Journal. This may change soon.
12. Other tools find interruptions too, for example DeepEval. We did not compare all of them. What this page offers: a rule for pauses, no code, no upload, and a check of the other ways in.

## How it was made

Claude, an AI tool by Anthropic, wrote most of the code, the texts and the tests, and ran the measurements. Gennadiy Kozlov chose the task, set the rules and is responsible for it. The voices in the sample calls are synthetic. The rule that finds a cut-in has no AI in it.

## Licence

Our own code and texts: MIT, see `LICENSE`. Copyright 2026 Gennadiy Kozlov. The licences of the voices, the speech data and the tools are in `LICENCES.txt`. The speech clips and the models are not in this folder.

To pass the project on, use `git archive --format zip --output OUT.zip HEAD`. It takes only the files of the project. A copy of the whole folder can contain private notes.
