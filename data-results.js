/* Everything on the page that is a number and is not computed live. Classic script: window.LMF_RESULTS, globalThis in Node.

   The first part (protocol, deviations, ruleCheck, parts) is written by measure/write-results.js from the raw lines in measure/raw.
   The settings and the published research are written by hand.

   status      'not run', 'partly run' or 'done'. The page prints this word.
   date        'YYYY-MM-DD' of the run.
   summary     sentences in plain English. Every number with its denominator.
   tables      [{caption, columns: ['...'], rows: [['...', '...']], note}]. The first cell of a row is its header.
   notes       weaknesses and failed or skipped pieces.
   ruleCheck   the real DeepEval package on the "Hear it" call. blamed: 'caller', 'bot' or 'nobody'. It decides a sentence on screen 1.
   partB.pass  true or false: was the pass mark reached? false marks the upload as experimental.
   protocol    {file, sha256, date}. deviations: what was done differently from the protocol. */
(typeof window === 'undefined' ? globalThis : window).LMF_RESULTS = {
  /* Written by measure/write-results.js from measure/raw. Do not edit by hand. */
  protocol: {
    file: "measure/protocol.json",
    sha256: "0459b18b3e6ec61cc24ea63750a749aa8ac8c431fd3d48354c81808693f3ea36",
    date: "2026-12-26"
  },
  deviations: [
    "Part C has 28 recordings per language. Section 8 of our plan asked for 200. We knew this before the run: we had set a limit for the download.",
    "After the run we took two extra looks to understand the results: at the six wrong alarms of our rule, and at Smart Turn in the middle of speech. They changed no result and nothing was tuned.",
    "The rules of the analyser were not changed. There were no spare recordings for a second run."
  ],
  ruleCheck: {
    status: "done",
    tool: "DeepEval 4.3.7",
    blamed: "caller"
  },
  parts: {
    partA: {
      status: "done",
      date: "2026-12-26",
      title: "Who gets the blame?",
      question: "When a bot jumps into a pause, does a test tool give the cut-in to the bot, to the caller, or to nobody?",
      summary: [
        "We made 140 calls from real recorded sentences in five languages. In each call a bot starts to talk in the middle of the caller’s sentence. The real DeepEval package (version 4.3.7, default settings) gave the interruption to the caller in 34 of 140 calls, to the bot in 9 of 140, and to nobody in 97 of 140.",
        "Our rule gave 120 of 140 to the bot and missed 20. We knew before the run that it must miss these 20.",
        "In 140 other calls the bot waited until the sentence was finished. Here DeepEval was better: 140 calls, no false alarm. Our rule gave 6 of 140 false alarms.",
        "These numbers describe the grid we chose, not how often it happens in real calls."
      ],
      tables: [
        {
          caption: "Who gets the cut-in? Clean sound",
          columns: ["Given to", "Our rule", "DeepEval 4.3.7"],
          rows: [
            ["The bot", "120 of 140", "9 of 140"],
            ["The caller", "0 of 140", "34 of 140"],
            ["Nobody", "20 of 140", "97 of 140"],
            ["False alarms in the other calls", "6 of 140", "0 of 140"]
          ],
          note: "Our rule has no result that blames the caller, so it can never do that."
        },
        {
          caption: "The whole grid, first half: the bot keeps talking for 3 seconds",
          columns: ["Wait, pause", "Our rule: bot", "Caller", "Bot", "Nobody"],
          rows: [
            ["0.5 s, 1 s", "5", "2", "0", "3"],
            ["0.5 s, 1.5 s", "5", "4", "0", "1"],
            ["0.5 s, 2 s", "5", "5", "0", "0"],
            ["0.5 s, 3 s", "5", "0", "0", "5"],
            ["0.5 s, 4 s", "0", "0", "0", "5"],
            ["0.6 s, 1 s", "5", "0", "0", "5"],
            ["0.6 s, 1.5 s", "5", "4", "0", "1"],
            ["0.6 s, 2 s", "5", "5", "0", "0"],
            ["0.6 s, 3 s", "5", "0", "0", "5"],
            ["0.6 s, 4 s", "0", "0", "0", "5"],
            ["1.5 s, 2 s", "5", "2", "0", "3"],
            ["1.5 s, 3 s", "5", "5", "0", "0"],
            ["1.5 s, 4 s", "5", "0", "0", "5"],
            ["3 s, 4 s", "5", "5", "0", "0"]
          ],
          note: "5 calls per row, one per language. Column 1: how long the bot waits, and how long the caller pauses. Column 2: calls where our rule gives the cut-in to the bot. Columns 3 to 5: who gets the interruption from DeepEval."
        },
        {
          caption: "The whole grid, second half: the bot stops 0.8 seconds after the caller goes on",
          columns: ["Wait, pause", "Our rule: bot", "Caller", "Bot", "Nobody"],
          rows: [
            ["0.5 s, 1 s", "5", "0", "3", "2"],
            ["0.5 s, 1.5 s", "5", "1", "0", "4"],
            ["0.5 s, 2 s", "5", "0", "0", "5"],
            ["0.5 s, 3 s", "5", "0", "0", "5"],
            ["0.5 s, 4 s", "0", "0", "0", "5"],
            ["0.6 s, 1 s", "5", "0", "5", "0"],
            ["0.6 s, 1.5 s", "5", "0", "0", "5"],
            ["0.6 s, 2 s", "5", "0", "0", "5"],
            ["0.6 s, 3 s", "5", "0", "0", "5"],
            ["0.6 s, 4 s", "0", "0", "0", "5"],
            ["1.5 s, 2 s", "5", "0", "1", "4"],
            ["1.5 s, 3 s", "5", "1", "0", "4"],
            ["1.5 s, 4 s", "5", "0", "0", "5"],
            ["3 s, 4 s", "5", "0", "0", "5"]
          ],
          note: "5 calls per row, one per language. Column 1: how long the bot waits, and how long the caller pauses. Column 2: calls where our rule gives the cut-in to the bot. Columns 3 to 5: who gets the interruption from DeepEval."
        }
      ],
      notes: [
        "DeepEval follows its own published rules. It does not promise to find a bot that jumps into a pause.",
        "DeepEval blamed the caller mostly when both talked at the same time for 1 second or more: 28 of 30 calls in the 6 rows of the first half where the caller goes on 0.9 to 1.5 seconds after the bot start.",
        "Our 20 misses are all calls with a pause of 4 seconds and a wait of 0.5 or 0.6 seconds. The bot had finished before the caller went on, or the caller went on more than 3 seconds after the bot start. Our rule calls that a normal reply."
      ]
    },
    partB: {
      status: "done",
      date: "2026-12-26",
      title: "Is our ruler straight?",
      pass: false,
      question: "How often is our rule right, and how exact is the measured silence?",
      summary: [
        "Our rule did not reach the mark we had set: precision and recall of at least 0.95 on clean sound and on phone sound. The upload is therefore marked “experimental”.",
        "Precision, the share of alarms that are real: 120 of 127 (0.945) on clean sound and 120 of 125 (0.960) on phone sound.",
        "Recall, the share of cut-ins found: 120 of 140 (0.857) on both. The rule found all 120 cut-ins that it can find. The other 20 are outside its reach, so 0.95 was not possible. We knew that before the run and did not change the mark.",
        "The measured silence was wrong by 85 ms in the middle case on clean sound and 90 ms on phone sound. In 95 percent of the calls the error was at most 340 and 400 ms."
      ],
      tables: [
        {
          caption: "Our rule in four versions of the same 280 calls",
          columns: ["Measure", "Clean", "Phone", "Phone, noise 20 dB", "Phone, noise 10 dB"],
          rows: [
            ["Alarms that are real", "120 of 127", "120 of 125", "120 of 122", "120 of 121"],
            ["Cut-ins found, of all", "120 of 140", "120 of 140", "120 of 140", "120 of 140"],
            ["Cut-ins found, within reach", "120 of 120", "120 of 120", "120 of 120", "120 of 120"],
            ["Error of the silence, middle case", "85 ms", "90 ms", "120 ms", "185 ms"],
            ["Error of the silence, 95 percent are below", "340 ms", "400 ms", "260 ms", "400 ms"],
            ["Calls refused", "0 of 280", "0 of 280", "0 of 280", "0 of 280"]
          ],
          note: "The noise is 20 or 10 dB quieter than the caller. In the last version all 280 calls got a warning about noise."
        }
      ],
      notes: [
        "All 6 false alarms on clean sound are in English recordings (6 of 28 English calls). The rule took other sound in the pause for speech. It measures loudness and cannot tell speech from a breath or a noise.",
        "1 more alarm was one bot sentence that was counted as two bot starts.",
        "In 5 of 120 found cut-ins on clean sound the rule said “Spoke over the caller” and not “Cut in on a pause”. The silence is then shown as 0.",
        "Part of the false alarms may come from our calls: we made the pauses longer with sound from the same pause, and in some recordings this sound was uneven.",
        "The noise in this test is steady. Real background sound changes and will be harder."
      ]
    },
    partC: {
      status: "partly run",
      date: "2026-12-26",
      title: "Does a smart detector solve it?",
      question: "How often does a model that listens for the end of a turn take a pause for the end?",
      summary: [
        "On phone sound, Smart Turn v3.2 took 121 of 140 pauses inside a sentence for the end (86 percent, 95 percent interval 80 to 91). It heard the sentence up to 0.2 seconds after the pause began.",
        "It recognised 130 of 140 real ends (93 percent).",
        "This is a small version of the plan: 28 recordings per language, not 200."
      ],
      tables: [
        {
          caption: "“Finished”, says the model. Phone sound",
          columns: ["Language", "At a pause", "95 percent interval", "At the real end"],
          rows: [
            ["English", "24 of 28", "69 to 94 percent", "25 of 28"],
            ["German", "22 of 28", "60 to 90 percent", "23 of 28"],
            ["French", "25 of 28", "73 to 96 percent", "28 of 28"],
            ["Spanish", "24 of 28", "69 to 94 percent", "28 of 28"],
            ["Polish", "26 of 28", "77 to 98 percent", "26 of 28"]
          ],
          note: "As recorded, without phone sound: 119 of 140 pauses and 133 of 140 real ends."
        }
      ],
      notes: [
        "Another study found 75.6 to 81.6 percent for English (see “Published research” below). We repeat it in four more languages.",
        "Some pauses are natural ends of a clause. A listener might also think that the speaker had finished.",
        "The people read sentences aloud. That is not how people talk on the phone.",
        "After the run we also cut 55 other recordings in the middle of speech. The model said “finished” for 37 of 55. So on this kind of speech it says “finished” very often, not only at pauses."
      ]
    }
  },

  /* Documented silence settings. opened = the day we read the page. */
  settingsOpened: '2026-12-25',
  settings: [
    { seconds: 0.5, name: 'Azure Voice Live', text: 'Silence setting of 500 ms by default. Some modes also use the meaning of the words.',
      url: 'https://learn.microsoft.com/en-us/azure/ai-services/speech-service/voice-live-how-to' },
    { seconds: 0.6, name: 'Amazon Lex V2', text: 'Silence timeout of 600 ms by default.',
      url: 'https://docs.aws.amazon.com/lexv2/latest/dg/session-attribs-speech.html' },
    { seconds: 1.5, name: 'Copilot Studio voice', text: 'Utterance end timeout of 1,500 ms by default, 3,000 ms at most.',
      url: 'https://learn.microsoft.com/en-us/microsoft-copilot-studio/voice-configuration' },
    { seconds: 3, name: 'Pipecat with Smart Turn', text: 'Asks a model after 200 ms of silence. Ends the turn after 3 s, whatever the model says.',
      url: 'https://docs.pipecat.ai/api-reference/server/utilities/turn-detection/smart-turn-overview' },
    { seconds: 5, name: 'Twilio Gather', text: '5 s if neither timeout is set. The value “auto” stops at the first pause.',
      url: 'https://www.twilio.com/docs/voice/twiml/gather' }
  ],

  /* Published research. Not ours. */
  research: [
    { text: 'In a study of 41 people who stutter, a voice assistant’s end-of-speech detector cut off 23.8 percent of their utterances on average. Its target for the general population was 3 percent. For 7 of the 41 people it was more than half. The speech was US English, for a voice assistant, not for phone calls.',
      source: 'Lea and others, CHI 2023', url: 'https://arxiv.org/pdf/2302.09044' },
    { text: 'In 2,760 English recordings, 8.0 percent of the clips from people in their twenties had an inner pause of 700 ms or more. For people in their sixties it was 19.7 percent.',
      source: 'asr-age-gap study', url: 'https://github.com/Kayvan-Zahiri/asr-age-gap' },
    { text: 'In the same study, a turn detection model took 75.6 to 81.6 percent of 1,345 inner pauses for the end of the turn, depending on the age group. Some of these pauses are natural ends of a clause, where a listener might think the same.',
      source: 'asr-age-gap study', url: 'https://github.com/Kayvan-Zahiri/asr-age-gap' }
  ]
};
