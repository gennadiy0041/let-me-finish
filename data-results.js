/* Everything on the page that is a number and is not computed live. Classic script: window.LMF_RESULTS, globalThis in Node.

   HOW TO FILL IN A RESULT (after the run, never before)
   status      'not run', 'partly run' or 'done'. The page prints this word.
   date        'YYYY-MM-DD' of the run.
   summary     sentences in plain English. Every number with its denominator.
   tables      [{caption, columns: ['...'], rows: [['...', '...']], note}]. The first cell of a row is its header.
   notes       weaknesses and failed or skipped pieces.
   ruleCheck   the real DeepEval package on the "Hear it" call. blamed: 'caller', 'bot' or 'nobody'. It decides a sentence on screen 1.
   partB.pass  true or false: was the pass mark reached? false marks the upload as experimental.
   protocol    {file, sha256, date}. deviations: what was done differently from the protocol. */
(typeof window === 'undefined' ? globalThis : window).LMF_RESULTS = {
  protocol: null,
  deviations: [],
  ruleCheck: { status: 'not run', tool: null, blamed: null },
  parts: {
    partA: {
      status: 'not run', date: null, title: 'Who gets the blame?',
      question: 'When a bot jumps into a pause, does a test tool give the cut-in to the bot, to the caller, or to nobody?',
      plan: 'Calls built from real recorded speech in five languages, with the true answer known. Our rule and the DeepEval package judge the same calls.',
      summary: [], tables: [], notes: []
    },
    partB: {
      status: 'not run', date: null, title: 'Is our ruler straight?', pass: null,
      question: 'How often is our rule right, and how exact is the measured silence?',
      plan: 'The same calls in four versions: clean, phone sound, and phone sound with two levels of noise.',
      summary: [], tables: [], notes: []
    },
    partC: {
      status: 'not run', date: null, title: 'Does a smart detector solve it?',
      question: 'How often does a model that listens for the end of a turn take a pause for the end?',
      plan: 'The open Smart Turn model hears real sentences up to a pause, in five languages. This part is done only if the first two are finished.',
      summary: [], tables: [], notes: []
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
