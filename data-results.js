/* Everything on the page that is a number and is not computed live. Classic script: window.LMF_RESULTS, globalThis in Node.

   The first part (protocol, deviations, ruleCheck, parts) is written by measure/write-results.js from the raw lines in measure/raw.
   The rule we quote, the settings, the published research and the state of the standard are written by hand.

   status      'not run', 'partly run' or 'done'. The page prints this word.
   date        'YYYY-MM-DD' of the run.
   finding     the result in one or two sentences.
   chart, grid the picture of part A. n and cells are numbers of calls. Order in a cell: bot, caller, nobody.
   summary     sentences in plain English. Every number with its denominator.
   tables      [{caption, columns: ['...'], rows: [['...', '...']], note}]. The first cell of a row is its header.
   notes       weaknesses and failed or skipped pieces.
   ruleCheck   the real DeepEval package on the "Hear it" call. recorded: 'caller', 'bot' or 'nobody' as the one who interrupted. It decides a sentence on screen 1.
               caller, nobody of n: how often it recorded the caller, or nobody, in part A.
   facts       the numbers that the page puts into its own sentences, on screen and in every report.
   partB.pass  true or false: was the pass mark reached? false marks the upload as experimental.
   method      how the calls were made.
   protocol    {file, sha256, date, all: the file with all results}. deviations: what was done differently from the protocol. */
(typeof window === 'undefined' ? globalThis : window).LMF_RESULTS = {
  /* Written by measure/write-results.js from measure/raw. Do not edit by hand. */
  protocol: {
    file: "measure/protocol.json",
    sha256: "0459b18b3e6ec61cc24ea63750a749aa8ac8c431fd3d48354c81808693f3ea36",
    date: "2026-12-26",
    all: "measure/RESULTS.md"
  },
  deviations: [
    "Part C has 28 recordings per language. Section 8 of our plan asked for 200. We knew this before the run: we had set a limit for the download.",
    "After the run we took two extra looks to understand the results: at the six wrong alarms of our rule, and at Smart Turn in the middle of speech. They changed no result and nothing was tuned.",
    "After the run we added checks around the rule (checks.js) for quiet channels, leaking channels and short sounds. They do not change what the rule says, and the calls of the test pass them without a refusal. Their limits were chosen on these same calls, so they are not an independent test.",
    "The rules of the analyser were not changed. There were no spare recordings for a second run."
  ],
  method: [
    "We looked at 305 recordings of people who read sentences aloud, in English, German, French, Spanish and Polish. We kept 140, 28 for each language. The other 165 were left out: 141 had no pause of 0.2 seconds or more inside the sentence, 7 had one only near the start or the end, and 17 repeated a sentence.",
    "We made the pause in the sentence longer, with quiet sound from the same pause, and let another voice start inside it as the bot. So we know the right answer for every call. For the other 140 calls we used the same recordings, but the bot started only after the end."
  ],
  ruleCheck: {
    status: "done",
    tool: "DeepEval 4.3.7",
    recorded: "caller",
    caller: 34,
    nobody: 97,
    n: 140
  },
  parts: {
    partA: {
      status: "done",
      date: "2026-12-26",
      title: "Who is recorded as interrupting?",
      question: "When a bot jumps into a pause, does a test tool record the bot, the caller, or nobody as the one who interrupted?",
      finding: "The bot jumped into the pause in all 140 calls. DeepEval recorded nobody in 97, the caller in 34 and the bot in 9.",
      summary: [
        "We made 140 calls from real recorded sentences in five languages. In each call a bot starts to talk in the middle of the caller’s sentence. Then our rule and the real DeepEval package (version 4.3.7, default settings) judged the same calls.",
        "Our rule missed 20 of 140. We knew before the run that it must miss these 20. It has no result that names the caller, so it can never do that.",
        "DeepEval was better in the other 140 calls, where the bot waited until the sentence was finished: no false alarm. Our rule gave 6.",
        "These numbers describe the grid we chose, not how often it happens in real calls."
      ],
      chart: {
        caption: "Who is recorded as interrupting? 140 calls, clean sound",
        of: 140,
        tools: ["Our rule", "DeepEval 4.3.7"],
        rows: [
          {
            who: "bot",
            label: "The bot",
            hint: "the right answer by our definition",
            n: [120, 9]
          },
          {
            who: "caller",
            label: "The caller",
            n: [0, 34]
          },
          {
            who: "nobody",
            label: "Nobody",
            n: [20, 97]
          }
        ],
        other: {
          who: "bot",
          label: "False alarms",
          hint: "in 140 other calls without a cut-in",
          n: [6, 0]
        }
      },
      grid: {
        title: "See the whole grid: 28 kinds of calls",
        waits: ["0.5 s", "0.6 s", "1.5 s", "3 s"],
        pauses: ["1 s", "1.5 s", "2 s", "3 s", "4 s"],
        halves: [
          {
            title: "The bot keeps talking for 3 seconds",
            tools: [
              {
                name: "Our rule",
                cells: [
                  [[5, 0, 0], [5, 0, 0], [5, 0, 0], [5, 0, 0], [0, 0, 5]],
                  [[5, 0, 0], [5, 0, 0], [5, 0, 0], [5, 0, 0], [0, 0, 5]],
                  [null, null, [5, 0, 0], [5, 0, 0], [5, 0, 0]],
                  [null, null, null, null, [5, 0, 0]]
                ]
              },
              {
                name: "DeepEval 4.3.7",
                cells: [
                  [[0, 2, 3], [0, 4, 1], [0, 5, 0], [0, 0, 5], [0, 0, 5]],
                  [[0, 0, 5], [0, 4, 1], [0, 5, 0], [0, 0, 5], [0, 0, 5]],
                  [null, null, [0, 2, 3], [0, 5, 0], [0, 0, 5]],
                  [null, null, null, null, [0, 5, 0]]
                ]
              }
            ]
          },
          {
            title: "The bot stops 0.8 seconds after the caller goes on",
            tools: [
              {
                name: "Our rule",
                cells: [
                  [[5, 0, 0], [5, 0, 0], [5, 0, 0], [5, 0, 0], [0, 0, 5]],
                  [[5, 0, 0], [5, 0, 0], [5, 0, 0], [5, 0, 0], [0, 0, 5]],
                  [null, null, [5, 0, 0], [5, 0, 0], [5, 0, 0]],
                  [null, null, null, null, [5, 0, 0]]
                ]
              },
              {
                name: "DeepEval 4.3.7",
                cells: [
                  [[3, 0, 2], [0, 1, 4], [0, 0, 5], [0, 0, 5], [0, 0, 5]],
                  [[5, 0, 0], [0, 0, 5], [0, 0, 5], [0, 0, 5], [0, 0, 5]],
                  [null, null, [1, 0, 4], [0, 1, 4], [0, 0, 5]],
                  [null, null, null, null, [0, 0, 5]]
                ]
              }
            ]
          }
        ],
        note: "Down: how long the bot waits. Across: how long the caller pauses. Each cell has 5 calls, one per language. An empty cell means that the bot waits as long as the pause or longer, so there is no cut-in to judge."
      },
      tables: [],
      notes: [
        "We defined a cut-in before the test: the bot starts inside the caller’s sentence. Our rule was made for this definition, and DeepEval was not. Some of these pauses are natural ends of a clause, where a person might also have started to speak.",
        "DeepEval follows its own published rules. It does not promise to find a bot that jumps into a pause, and it does not say whose fault an interruption is.",
        "DeepEval recorded the caller mostly when both talked at the same time for 1 second or more: 28 of 30 calls in the 6 kinds of calls where the bot keeps talking and the caller goes on 0.9 to 1.5 seconds after the bot start. We chose this group after the run.",
        "Our 20 misses are all calls with a pause of 4 seconds and a wait of 0.5 or 0.6 seconds. The bot had finished before the caller went on, or the caller went on more than 3 seconds after the bot start. Our rule calls that a normal reply."
      ]
    },
    partB: {
      status: "done",
      date: "2026-12-26",
      title: "Is our ruler straight?",
      pass: false,
      facts: {
        rules: "1.0",
        found: 120,
        cutins: 140,
        wrong: 7,
        alarms: 127,
        silenceP95Ms: 340
      },
      question: "How often is our rule right, and how exact is the measured silence?",
      finding: "Not straight enough. Our rule did not reach the mark that we had set before the run.",
      summary: [
        "The mark was: precision and recall of at least 0.95 on clean sound and on phone sound. Because we did not reach it, the upload is marked “experimental”.",
        "Precision, the share of alarms that are real: 120 of 127 (0.945) on clean sound and 120 of 125 (0.960) on phone sound.",
        "Recall, the share of cut-ins found: 120 of 140 (0.857) on both. It raised an alarm in all 120 cut-ins within its reach. The other 20 are outside its reach, so 0.95 was not possible. We knew that before the run and did not change the mark.",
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
        "In these 6 recordings the rule raised an alarm in both calls, with and without a cut-in. So 6 of the 120 hits do not show that it measured the pause.",
        "1 more alarm was one bot sentence that was counted as two bot starts.",
        "A short “okay” or a breath while the bot gives a correct reply is counted as a cut-in. Our test had no such calls, so the real number of wrong alarms can be higher.",
        "After the run we added a mark to the page: “Short sound: listen”. It stands next to a cut-in that rests on a caller sound under 1 second. On these calls it marks 3 of 6 wrong alarms in the calls without a cut-in, and 0 of 120 right ones.",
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
      facts: {
        taken: 121,
        pauses: 140
      },
      finding: "It does not solve it. In this small test Smart Turn v3.2 took 121 of 140 pauses inside a sentence for the end.",
      summary: [
        "121 of 140 is 86 percent, with a 95 percent interval from 80 to 91. The model heard each sentence, in phone sound, up to 0.2 seconds after the pause began.",
        "It recognised 130 of 140 real ends (93 percent).",
        "This is a small version of the plan: 28 recordings per language, not 200."
      ],
      tables: [
        {
          caption: "“Finished”, says the model. Phone sound",
          columns: ["Language", "At a pause", "95 percent interval", "At the real end"],
          rows: [
            ["English", "24 of 28", "69 to 94 %", "25 of 28"],
            ["German", "22 of 28", "60 to 90 %", "23 of 28"],
            ["French", "25 of 28", "73 to 96 %", "28 of 28"],
            ["Spanish", "24 of 28", "69 to 94 %", "28 of 28"],
            ["Polish", "26 of 28", "77 to 98 %", "26 of 28"]
          ],
          note: "As recorded, without phone sound: 119 of 140 pauses and 133 of 140 real ends."
        }
      ],
      notes: [
        "Another study found 75.6 to 81.6 percent for English (see “Published research” below). We did a similar small test with a newer version of the model, with phone sound, in five languages.",
        "We tested the model alone, not a whole phone system. The other study also ran the whole system on 75 recordings and saw one premature stop. Its author writes that this was too few to decide.",
        "Some pauses are natural ends of a clause. A listener might also think that the speaker had finished.",
        "The people read sentences aloud. That is not how people talk on the phone.",
        "After the run we also cut 55 other recordings in the middle of speech. The model said “finished” for 37 of 55. So on this kind of speech it says “finished” very often, not only at pauses."
      ]
    }
  },

  /* Documented silence settings. settingsOpened = the day we opened the pages. All five were opened again on the second day and had the same values. */
  settingsOpened: '2026-12-25',
  settingsOpenedAgain: '2026-12-26',
  settings: [
    { seconds: 0.5, name: 'Azure Voice Live', text: 'Silence setting of 500 ms by default. Some modes also use the meaning of the words.',
      url: 'https://learn.microsoft.com/en-us/azure/ai-services/speech-service/voice-live-how-to' },
    { seconds: 0.6, name: 'Amazon Lex V2', text: 'Silence timeout of 600 ms by default.',
      url: 'https://docs.aws.amazon.com/lexv2/latest/dg/session-attribs-speech.html' },
    { seconds: 1.5, name: 'Copilot Studio, basic voice', text: 'Utterance end timeout of 1,500 ms by default, 3,000 ms at most.',
      url: 'https://learn.microsoft.com/en-us/microsoft-copilot-studio/voice-configuration' },
    { seconds: 3, name: 'Pipecat with Smart Turn', text: 'Asks a model after 200 ms of silence. Ends the turn after 3 s, whatever the model says.',
      url: 'https://docs.pipecat.ai/api-reference/server/utilities/turn-detection/smart-turn-overview' },
    { seconds: 5, name: 'Twilio Gather', text: '5 s if neither timeout is set. The value “auto” stops at the first pause.',
      url: 'https://www.twilio.com/docs/voice/twiml/gather' }
  ],

  /* The public rule we quote. From the documentation of DeepEval, opened on 2026-12-26. */
  rule: [
    { text: 'DeepEval is an open tool for testing AI systems. It has two rules for interruptions in voice calls: one for the bot and one for the caller.', source: 'DeepEval on GitHub', url: 'https://github.com/confident-ai/deepeval' },
    { text: 'The rule for the caller: a caller’s line starts after at least 1 second of the caller’s own silence and lasts 1 second or more. It can only interrupt if it “starts while the agent has the floor”. The bot has the floor when it has been talking for more than half a second. The line then counts as an interruption if the caller stops within 1.5 seconds, or if both talk for 1 second or more.', source: 'DeepEval, User Interruption', url: 'https://deepeval.com/docs/metrics-user-interruption' },
    { text: 'The rule for the bot counts two cases. In the first, the bot starts while the caller is talking, and then stops within 1.5 seconds or both talk for 1 second or more. In the second, the caller starts within half a second after the bot, and the bot stops within 1.5 seconds. The second case does not count if the caller had been silent for more than 4 seconds.', source: 'DeepEval, Agent Interruption', url: 'https://deepeval.com/docs/metrics-agent-interruption' },
    { text: 'These rules record who started to talk over whom. They do not say whose fault it is. DeepEval writes that a caller who interrupts is not always the bot’s fault. Another score in the same package, Turn-Taking Naturalness, counts each such interruption against the bot’s reply.', source: 'DeepEval, questions at the end of the page', url: 'https://deepeval.com/docs/metrics-user-interruption' }
  ],

  /* A date in the limits. Check it again on the day of publication. */
  standard: { text: 'EN 301 549 V4.1.1 was published in September 2026. On 26 December 2026 the page of the European Commission still named V3.2.1 as the latest version cited in the Official Journal. This may change soon.',
    source: 'European Commission', url: 'https://digital-strategy.ec.europa.eu/en/policies/web-accessibility-directive-standards-and-harmonisation' },

  /* Screen 1, after the second call: why it matters and who it is for. The study is the first one under "Published research". */
  why: { text: 'In a study of 41 people who stutter, a voice assistant cut off 23.8 percent of their utterances on average. Its target for the general population was 3 percent.', source: 'Lea and others, CHI 2023', url: 'https://arxiv.org/pdf/2302.09044',
    who: 'This page is for the teams that release phone bots, and for the organisations that want proof.' },

  /* Published research. Not ours. */
  research: [
    { text: 'In a study of 41 people who stutter, a voice assistant’s end-of-speech detector cut off 23.8 percent of their utterances on average. Its target for the general population was 3 percent. For 7 of the 41 people it was more than half. The speech was US English, for a voice assistant, not for phone calls.',
      source: 'Lea and others, CHI 2023', url: 'https://arxiv.org/pdf/2302.09044' },
    { text: 'In 2,760 English recordings, 8.0 percent of the clips from people in their twenties had an inner pause of 700 ms or more. For people in their sixties it was 19.7 percent, and for people in their seventies 16.6 percent.',
      source: 'asr-age-gap study', url: 'https://github.com/Kayvan-Zahiri/asr-age-gap' },
    { text: 'In the same study, a turn detection model took 75.6 to 81.6 percent of 1,345 inner pauses for the end of the turn in its three age groups. The differences between the groups were not clear. Some of these pauses are natural ends of a clause, where a listener might think the same. The study then ran the whole system on 75 recordings and saw one premature stop. The author writes that this was too few to decide.',
      source: 'asr-age-gap study', url: 'https://github.com/Kayvan-Zahiri/asr-age-gap' }
  ]
};
