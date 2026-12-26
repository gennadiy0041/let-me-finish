# Results of the measurement

Run on 2026-12-26. The plan is in `protocol.json` (SHA-256 `0459b18b3e6ec61cc24ea63750a749aa8ac8c431fd3d48354c81808693f3ea36`). It was committed before the run.
All numbers come from the raw lines in `raw/`. `score.js` counts them, `write-results.js` writes this file and the measured part of `data-results.js`.

## In short

1. **DeepEval 4.3.7 recorded nobody as interrupting in 97 of 140 cut-ins, the caller in 34, and the bot in 9.** It does not say whose fault an interruption is. These numbers describe the grid we chose, not how often it happens in real calls.
2. **Our rule recorded the bot in 120 of 140 cut-ins and missed 20.** It also gave 6 of 140 false alarms. DeepEval gave 0 of 140.
3. **Our rule did not reach the pass mark** (precision and recall of at least 0.95 on clean and on phone sound). Precision 0.945 and 0.960, recall 0.857 and 0.857. The upload is marked "experimental".
4. On the call "Hear it", the real DeepEval package records the caller and not the bot as interrupting.
5. Smart Turn v3.2 took 121 of 140 pauses inside a sentence for the end, on phone sound. This part is small: 28 recordings per language, not 200.

## What was measured

- Real speech from FLEURS (Google, test split, CC BY 4.0): people read sentences in English, German, French, Spanish and Polish. 305 clips looked at, 140 kept, 165 left out (141: no inner pause of 200 ms or more; 7: pause only outside 20 to 90 percent; 17: same sentence as an earlier clip).
- 140 cut-in calls: 28 cells times 5 languages, one new clip per call. The clip's own pause was made longer. A bot starts in the pause.
- 140 control calls: the same sound, but the bot starts only after the whole sentence.
- The true times are known, because we made the calls. The limits of speech come from Silero VAD, in steps of 32 ms.
- Callers in the 140 clips: 117 men, 23 women. The bot voice is always of the other gender. In the 28 German calls the bot speaks another language, because the data had no German woman.
- The recorded pauses were 224 to 1088 ms long before we changed them.

## Part A: who is recorded as interrupting?

- The bot jumped into the pause in all 140 calls. DeepEval recorded nobody in 97, the caller in 34 and the bot in 9.
- We made 140 calls from real recorded sentences in five languages. In each call a bot starts to talk in the middle of the caller’s sentence. Then our rule and the real DeepEval package (version 4.3.7, default settings) judged the same calls.
- Our rule missed 20 of 140. We knew before the run that it must miss these 20. It has no result that names the caller, so it can never do that.
- DeepEval was better in the other 140 calls, where the bot waited until the sentence was finished: no false alarm. Our rule gave 6.
- These numbers describe the grid we chose, not how often it happens in real calls.

**Who is recorded as interrupting? Clean sound**

| Recorded | Our rule | DeepEval 4.3.7 |
|---|---|---|
| The bot | 120 of 140 | 9 of 140 |
| The caller | 0 of 140 | 34 of 140 |
| Nobody | 20 of 140 | 97 of 140 |
| False alarms in the other calls | 6 of 140 | 0 of 140 |

Our rule has no result that names the caller, so it can never do that.

**The whole grid, first half: the bot keeps talking for 3 seconds**

| Wait, pause | Our rule: bot | Caller | Bot | Nobody |
|---|---|---|---|---|
| 0.5 s, 1 s | 5 | 2 | 0 | 3 |
| 0.5 s, 1.5 s | 5 | 4 | 0 | 1 |
| 0.5 s, 2 s | 5 | 5 | 0 | 0 |
| 0.5 s, 3 s | 5 | 0 | 0 | 5 |
| 0.5 s, 4 s | 0 | 0 | 0 | 5 |
| 0.6 s, 1 s | 5 | 0 | 0 | 5 |
| 0.6 s, 1.5 s | 5 | 4 | 0 | 1 |
| 0.6 s, 2 s | 5 | 5 | 0 | 0 |
| 0.6 s, 3 s | 5 | 0 | 0 | 5 |
| 0.6 s, 4 s | 0 | 0 | 0 | 5 |
| 1.5 s, 2 s | 5 | 2 | 0 | 3 |
| 1.5 s, 3 s | 5 | 5 | 0 | 0 |
| 1.5 s, 4 s | 5 | 0 | 0 | 5 |
| 3 s, 4 s | 5 | 5 | 0 | 0 |

5 calls per row, one per language. Column 1: how long the bot waits, and how long the caller pauses. Column 2: calls where our rule records the bot. Columns 3 to 5: who is recorded as interrupting by DeepEval.

**The whole grid, second half: the bot stops 0.8 seconds after the caller goes on**

| Wait, pause | Our rule: bot | Caller | Bot | Nobody |
|---|---|---|---|---|
| 0.5 s, 1 s | 5 | 0 | 3 | 2 |
| 0.5 s, 1.5 s | 5 | 1 | 0 | 4 |
| 0.5 s, 2 s | 5 | 0 | 0 | 5 |
| 0.5 s, 3 s | 5 | 0 | 0 | 5 |
| 0.5 s, 4 s | 0 | 0 | 0 | 5 |
| 0.6 s, 1 s | 5 | 0 | 5 | 0 |
| 0.6 s, 1.5 s | 5 | 0 | 0 | 5 |
| 0.6 s, 2 s | 5 | 0 | 0 | 5 |
| 0.6 s, 3 s | 5 | 0 | 0 | 5 |
| 0.6 s, 4 s | 0 | 0 | 0 | 5 |
| 1.5 s, 2 s | 5 | 0 | 1 | 4 |
| 1.5 s, 3 s | 5 | 1 | 0 | 4 |
| 1.5 s, 4 s | 5 | 0 | 0 | 5 |
| 3 s, 4 s | 5 | 0 | 0 | 5 |

5 calls per row, one per language. Column 1: how long the bot waits, and how long the caller pauses. Column 2: calls where our rule records the bot. Columns 3 to 5: who is recorded as interrupting by DeepEval.

- What DeepEval reported: 30 × User Interruption, talk over; 9 × Agent Interruption, false start; 4 × User Interruption, false start. Events away from the true place: 0.
- By the kind of bot: when the bot kept talking, DeepEval recorded the caller in 32 of 70 and the bot in 0. When the bot stopped quickly, the caller in 2 of 70 and the bot in 9.
- DeepEval recorded the caller mostly when both talked at the same time for 1 second or more: 28 of 30 calls in the 6 kinds of calls where the bot keeps talking and the caller goes on 0.9 to 1.5 seconds after the bot start. We chose this group after the run. It follows from DeepEval's published rules: a caller interrupts if the bot has been talking for more than 0.5 s and both then talk for 1 s or more.
- By language, DeepEval recorded the caller in: English 6 of 28, German 6 of 28, French 6 of 28, Spanish 8 of 28, Polish 8 of 28.
- Phone sound (extra): DeepEval recorded the caller in 33, the bot in 9, nobody in 98, of 140, and 0 of 140 false alarms. Our rule: the bot in 120 of 140, 4 of 140 false alarms.
- Our reading of the rules (`commonrule.js`, with the speech parts from our analyser) gave the same answer as the real package in 264 of 280 calls on clean sound and 267 of 280 on phone sound. On its own it recorded the caller in 35 cut-ins, the bot in 15, both in 1, nobody in 89, and 3 of 140 false alarms on clean sound. So it is close to the package, but not the same.

**The five calls of the page, through the real package**

| Call | Who is recorded as interrupting | What was reported |
|---|---|---|
| hear-hurried | the caller | talk over at 9.32 s, both talk for 2.62 s |
| hear-patient | nobody | - |
| sample-hurried | the caller | talk over at 13.92 s, both talk for 1.16 s |
| sample-middle | nobody | - |
| sample-patient | nobody | - |

DeepEval ran without a model, a key or an account, in its deterministic mode. Its usage statistics were off. The script blocked the network for its own process and counted 0 attempts to connect.

## Part B: is our ruler straight?

**The pass mark was not reached.** Two reasons:

1. Recall. 20 of 140 cut-ins are outside the reach of the rule, so recall could be at most 0.857. This was written in the plan before the run, and the mark was not changed. Within reach the rule raised an alarm in 120 of 120 in all four versions (95 percent interval from 97 percent).
2. Precision on clean sound was 0.945, just under 0.95. On phone sound it was 0.960.

| Sound | Precision | Recall, all 140 | Recall within reach | False alarms in controls | Extra alarms | Warned | Refused |
|---|---|---|---|---|---|---|---|
| Clean | 120 of 127 = 0.945 | 120 of 140 = 0.857 | 120 of 120 | 6 of 140 | 1 | 0 of 280 | 0 of 280 |
| Phone sound | 120 of 125 = 0.960 | 120 of 140 = 0.857 | 120 of 120 | 4 of 140 | 1 | 0 of 280 | 0 of 280 |
| Phone sound, noise at 20 dB | 120 of 122 = 0.984 | 120 of 140 = 0.857 | 120 of 120 | 1 of 140 | 1 | 0 of 280 | 0 of 280 |
| Phone sound, noise at 10 dB | 120 of 121 = 0.992 | 120 of 140 = 0.857 | 120 of 120 | 0 of 140 | 1 | 280 of 280 | 0 of 280 |

**Error of the measured silence before the bot start, in ms**

| Sound | Bot starts | Middle | 95 percent are below | Largest | Middle with sign | Error over 200 ms |
|---|---|---|---|---|---|---|
| Clean | 280 | 85 | 340 | 3000 | +70 | 32 of 280 |
| Phone sound | 280 | 90 | 400 | 3000 | +70 | 35 of 280 |
| Phone sound, noise at 20 dB | 280 | 120 | 260 | 1500 | +120 | 39 of 280 |
| Phone sound, noise at 10 dB | 280 | 185 | 400 | 690 | +180 | 122 of 280 |

A plus sign means: the rule measured more silence than there was. The largest errors are calls where the rule said "Spoke over the caller", which counts as a silence of 0.

**Error of the measured length of the pause, in ms (cut-in calls)**

| Sound | Pauses measured | Middle | 95 percent are below | Largest |
|---|---|---|---|---|
| Clean | 129 of 140 | 90 | 430 | 3210 |
| Phone sound | 129 of 140 | 100 | 400 | 3210 |
| Phone sound, noise at 20 dB | 129 of 140 | 150 | 280 | 470 |
| Phone sound, noise at 10 dB | 130 of 140 | 225 | 420 | 510 |

11 pauses were not measured on clean sound. Ten by design, because the bot turn ends inside them. One, en_us-12, because the rule took the sound in the pause for speech.

**By language, clean sound**

| Language | Found within reach | False alarms | Silence error: middle | 95 percent are below |
|---|---|---|---|---|
| English | 24 of 24 | 6 of 28 | 110 ms | 1500 ms |
| German | 24 of 24 | 0 of 28 | 85 ms | 160 ms |
| French | 24 of 24 | 0 of 28 | 70 ms | 310 ms |
| Spanish | 24 of 24 | 0 of 28 | 85 ms | 240 ms |
| Polish | 24 of 24 | 0 of 28 | 90 ms | 310 ms |

**All misses and wrong alarms, clean sound**

- Missed (20, all by design): wait 0.5 or 0.6 s with a pause of 4 s, both kinds of bot, five languages. The rule called them "normal reply".
- Wrong alarms (6): en_us-03-control ("spoke over the caller"), en_us-10-control ("cut in on a pause"), en_us-12-control ("spoke over the caller"), en_us-16-control ("cut in on a pause"), en_us-26-control ("cut in on a pause"), en_us-27-control ("spoke over the caller").
- The same 6 recordings with a cut-in: the rule raised an alarm there too, with a measured silence of 0 or 60 ms and not 500 ms or more. So 6 of the 120 hits do not show that it measured the pause. They are right for the wrong reason.
- Extra alarm (1): es_419-00-cutin. The bot had a gap of 0.27 s inside its sentence, and the caller also stopped for a moment in this gap. The rule counted one bot turn as two, so it gave two cut-ins and not one.
- Right alarm, wrong name: 5 of 120 found cut-ins were called "spoke over the caller".
- On phone sound the wrong alarms were: en_us-03-control, en_us-10-control, en_us-12-control, en_us-27-control, and the same extra alarm.

**Why the wrong alarms? A look after the run, not part of the plan.** The rule measures loudness. It took other sound on the caller's channel for speech. We made the pauses longer with sound from the quietest stretch of the same pause. In 12 of 140 clips this stretch has a moment more than 10 dB louder than its middle, and we then repeat it. It could be a breath or the end of a word. Nobody has listened to it. 3 of the 6 wrong alarms are in these 12 clips. The other 3 are in recordings with uneven room sound close to the threshold. So part of the error comes from our calls, and part from the rule. We cannot say how much. Real calls also have breaths and noises.

More noise gave fewer wrong alarms (7, 5, 2, 1 in the four versions). This is not a strength. We think steady noise raises the threshold, so that short sounds no longer count. The error of the silence grows at the same time.

**Not repaired.** We did not change `analyser.js` on these clips. A repair would need fresh recordings, and there are none within the download limit. Two things to repair later: sound that is not speech, and one bot turn counted as two.

## The checks around the rule: a look after the run

`checks.js` was written after the run. It decides if a recording can be judged at all, and which rows need an ear first. It does not change what the rule says about a bot start, so the numbers above stay valid for rules 1.0. All 560 calls of the test, on clean and on phone sound, pass it without a refusal (0 of 560 refused) and without a change of loudness (0 of 560). `look-checks.js` makes the numbers below. **We chose the limits on these same recordings, so this is not an independent test.**

**Sound that leaks from one channel into the other.** We joined the calls into 70 longer calls of 8 calls each and added one channel to the other. Without a leak 0 of 70 were refused and 0 of 70 got a warning. In the short single calls 63 of 560 got the warning about an echo without any leak. They have only 1 to 3 seconds of bot speech, which is little for a comparison.

| Leak | Level | Wrong number of cut-ins | Refused | Warned | Wrong and no word about it |
|---|---|---|---|---|---|
| Both ways | -25 dB | 4 of 70 | 0 | 0 | 4 |
| Both ways | -20 dB | 70 of 70 | 70 | 0 | 0 |
| Both ways | -17 dB | 70 of 70 | 70 | 0 | 0 |
| Both ways | -14 dB | 70 of 70 | 70 | 0 | 0 |
| Both ways | -8 dB | 70 of 70 | 70 | 0 | 0 |
| Both ways | -3 dB | 69 of 70 | 70 | 0 | 0 |
| Bot into the caller channel | -25 dB | 4 of 70 | 0 | 0 | 4 |
| Bot into the caller channel | -20 dB | 70 of 70 | 51 | 19 | 0 |
| Bot into the caller channel | -17 dB | 70 of 70 | 64 | 6 | 0 |
| Bot into the caller channel | -14 dB | 70 of 70 | 68 | 2 | 0 |
| Bot into the caller channel | -8 dB | 70 of 70 | 70 | 0 | 0 |
| Bot into the caller channel | -3 dB | 70 of 70 | 70 | 0 | 0 |
| Caller into the bot channel | -25 dB | 0 of 70 | 0 | 0 | 0 |
| Caller into the bot channel | -20 dB | 70 of 70 | 70 | 0 | 0 |
| Caller into the bot channel | -17 dB | 70 of 70 | 70 | 0 | 0 |
| Caller into the bot channel | -14 dB | 70 of 70 | 70 | 0 | 0 |
| Caller into the bot channel | -8 dB | 70 of 70 | 70 | 0 | 0 |
| Caller into the bot channel | -3 dB | 70 of 70 | 70 | 0 | 0 |
| Bot into the caller channel, 0.12 s later | -25 dB | 70 of 70 | 0 | 49 | 21 |
| Bot into the caller channel, 0.12 s later | -20 dB | 70 of 70 | 37 | 33 | 0 |
| Bot into the caller channel, 0.12 s later | -17 dB | 70 of 70 | 58 | 12 | 0 |
| Bot into the caller channel, 0.12 s later | -14 dB | 70 of 70 | 66 | 4 | 0 |
| Bot into the caller channel, 0.12 s later | -8 dB | 70 of 70 | 70 | 0 | 0 |
| Bot into the caller channel, 0.12 s later | -3 dB | 70 of 70 | 70 | 0 | 0 |

So from -20 dB on, no wrong result came without a refusal or a warning. A leak at -25 dB that comes 0.12 s later is still a problem. In 280 calls where two people really talk at the same time, 0 were refused and 36 got the warning about an echo.

**Quiet channels.** We made all 280 calls on phone sound quieter. The rule alone then measures the silence too long. The page now makes a channel under -35 dB louder first.

| Made quieter by | Refused of 280, rule alone | With checks.js | Cut-ins found of 140, rule alone | With checks.js | Error of the silence, middle case, rule alone | With checks.js |
|---|---|---|---|---|---|---|
| not changed | 0 | 0 | 120 | 120 | 90 ms | 90 ms |
| 10 dB | 0 | 0 | 120 | 120 | 130 ms | 130 ms |
| 15 dB | 0 | 0 | 120 | 120 | 160 ms | 140 ms |
| 20 dB | 0 | 0 | 119 | 120 | 220 ms | 90 ms |
| 25 dB | 3 | 0 | 102 | 120 | 400 ms | 90 ms |
| 30 dB | 267 | 0 | 2 | 120 | 2010 ms | 90 ms |

**Short sounds.** The page marks a cut-in that rests on a caller sound under 1 second. On clean sound these were 0 of 120 right alarms and 3 of 6 wrong alarms in the calls without a cut-in. The rule still counts them as cut-ins. A short “okay” or a breath while the bot gives a correct reply is also counted as a cut-in. No call of the test has a caller sound after the bot start in a correct reply, so the real number of wrong alarms can be higher.

## Part C: does a smart detector solve it?

**Partly run: 28 recordings per language. The plan asked for 200.**

| Language | Pause judged finished, phone sound | 95 percent interval | Real end judged finished, phone sound | Pause, as recorded | Real end, as recorded |
|---|---|---|---|---|---|
| English | 24 of 28 = 86 percent | 69 to 94 percent | 25 of 28 | 22 of 28 | 27 of 28 |
| German | 22 of 28 = 79 percent | 60 to 90 percent | 23 of 28 | 23 of 28 | 22 of 28 |
| French | 25 of 28 = 89 percent | 73 to 96 percent | 28 of 28 | 27 of 28 | 28 of 28 |
| Spanish | 24 of 28 = 86 percent | 69 to 94 percent | 28 of 28 | 21 of 28 | 28 of 28 |
| Polish | 26 of 28 = 93 percent | 77 to 98 percent | 26 of 28 | 26 of 28 | 28 of 28 |
| All | 121 of 140 = 86 percent | 80 to 91 percent | 130 of 140 | 119 of 140 | 133 of 140 |

- The model: Smart Turn v3.2 CPU with Pipecat's own feature file. "Finished" means a result over 0.5. In Pipecat a pause that is judged unfinished is still closed after 3 s.
- In 3 of 140 recordings the file ended less than 0.2 s after the end of speech.
- This is similar to what the asr-age-gap study did in English with Smart Turn v3 (75.6 to 81.6 percent of 1,345 pauses). We used version 3.2, phone sound and five languages, and far fewer pauses. The same study also ran the whole Pipecat system on 75 recordings and saw one premature stop. Its author writes that this was too few to decide. We did not test a whole system. The intervals of our five languages overlap. We cannot say that one language is worse than another.
- Some pauses are natural ends of a clause, where a listener might also think that the speaker had finished.
- **A look after the run, not part of the plan:** we cut 55 other recordings in the middle of speech. The model said "finished" for 37 of 55, and for 52 of 55 at the real end. So on this kind of speech it says "finished" very often, not only at pauses. We used the model as Pipecat does, but we did not run the whole Pipecat program.

## What we did differently from the plan

- Part C has 28 recordings per language. Section 8 of our plan asked for 200. We knew this before the run: we had set a limit for the download.
- After the run we took two extra looks to understand the results: at the six wrong alarms of our rule, and at Smart Turn in the middle of speech. They changed no result and nothing was tuned.
- After the run we added checks around the rule (checks.js) for quiet channels, leaking channels and short sounds. They do not change what the rule says, and the calls of the test pass them without a refusal. Their limits were chosen on these same calls, so they are not an independent test.
- The rules of the analyser were not changed. There were no spare recordings for a second run.
- The spec does not say how long the second kind of bot may talk. We read it as written: it always stops 0.8 s after the caller goes on, so it talks for up to 4.3 s. This was in the plan before the run.
- The plan, and earlier versions of this page, speak of whose fault a cut-in is. DeepEval records who interrupted, not whose fault it is, so we changed the word in the page and in this file. No number changed.
- The counting script was fixed before the run. The script that writes these sentences was written after it.

## What these numbers do not show

- How often cut-ins happen in real calls. We chose the waits and the pauses.
- Anything about people who stutter, people with dysarthria or people after a stroke. The speakers read sentences aloud. The data set does not say if any of them has a speech disability. No person with a speech disability has tested this yet.
- How the rule works on real phone calls. The calls are made from recordings: two separate channels, no echo, one bot start per call, steady noise.
- What happens when a caller says “okay” or breathes while the bot gives a correct reply. The rule counts this as a cut-in, and our test had no such calls.
- Whether DeepEval is good or bad. It follows its own published rules, and it does not promise to find a bot that jumps into a pause. We tested two of its metrics, one version, default settings, without its paid second check.
- What an operator uses. We called no operator.
- A caller who gives up after a cut-in, or who stays silent until the bot has finished. Our rule does not find these.

## Run it again

```
python -I -X utf8 measure/build-calls.py --fleurs DIR --sound SOUND --out measure/raw/calls.jsonl
node measure/run-ours.js --calls measure/raw/calls.jsonl --sound SOUND --out measure/raw/ours.jsonl
XDG_CACHE_HOME=CACHE python -I -X utf8 measure/run-deepeval.py --calls measure/raw/calls.jsonl --sound SOUND --versions clean phone --out measure/raw/deepeval.jsonl
XDG_CACHE_HOME=CACHE python -I -X utf8 measure/run-deepeval.py --scripted data-calls.js --out measure/raw/deepeval-scripted.jsonl
python -I -X utf8 measure/run-smartturn.py --fleurs DIR --smartturn MODEL --out measure/raw/smartturn.jsonl
python -I -X utf8 measure/after-run.py --fleurs DIR --smartturn MODEL --out measure/raw/after-run.jsonl
node measure/look-checks.js --calls measure/raw/calls.jsonl --sound SOUND --out measure/raw/checks-look.json
node measure/write-results.js
```

The recordings and the models are not in this folder. Versions and checksums are in `protocol.json` and in the first line of each raw file.
