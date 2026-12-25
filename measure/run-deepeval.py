"""Run the real DeepEval package on the calls: Agent Interruption and User Interruption, default settings, deterministic mode.

No model, no key, no account. Usage statistics are switched off, and this script also blocks every network connection
of its own process and counts the attempts. The speech model that the package would download (Silero VAD, MIT) is put
into its cache folder before: XDG_CACHE_HOME/deepeval/models/silero_vad.onnx. The package checks nothing else.

  XDG_CACHE_HOME=DIR python -I -X utf8 measure/run-deepeval.py --calls measure/raw/calls.jsonl --sound DIR --versions clean phone --out measure/raw/deepeval.jsonl
  ... --scripted data-calls.js --out measure/raw/deepeval-scripted.jsonl     (the five calls of the page; needs ffmpeg)
"""
import argparse, base64, datetime, hashlib, json, os, platform, re, socket, subprocess

for k in ('DEEPEVAL_TELEMETRY_OPT_OUT', 'DEEPEVAL_DISABLE_DOTENV'):
    os.environ[k] = 'YES'
blocked = []


def no_network(self, address, *rest):
    blocked.append(str(address))
    raise OSError('the network is blocked in this script')


socket.socket.connect = socket.socket.connect_ex = no_network

import deepeval, numpy, onnxruntime                                                                  # noqa: E402
from deepeval.metrics.voice.timing.agent_interruption.agent_interruption import AgentInterruptionMetric    # noqa: E402
from deepeval.metrics.voice.timing.user_interruption.user_interruption import UserInterruptionMetric       # noqa: E402
from deepeval.metrics.voice.utils.speech_detection import SPEECH_MODEL_SHA256, speech_model_path           # noqa: E402
from deepeval.telemetry import telemetry_opt_out                                                           # noqa: E402
from deepeval.test_case import Audio, ConversationalTestCase, Turn                                         # noqa: E402

sha = lambda b: hashlib.sha256(b).hexdigest()


def judge(wav):
    """The whole call as one stereo recording: caller left, agent right. The turns are needed by the class but have no sound, so they are not used."""
    case = ConversationalTestCase(turns=[Turn(role='user', content='caller'), Turn(role='assistant', content='bot')], audio=Audio.from_bytes(wav, 'audio/wav'))
    out = {}
    for name, cls in (('agent', AgentInterruptionMetric), ('user', UserInterruptionMetric)):
        m = cls()
        m.measure(case, _show_indicator=False)
        assert str(getattr(m.eval_mode, 'value', m.eval_mode)) == 'deterministic' and m.audio_decision_model is None and not m.evaluation_cost
        b = m.score_breakdown
        out[name] = dict(score=m.score, counted=len(b['eligible_turns']) if isinstance(b['eligible_turns'], list) else b['eligible_turns'], source=b.get('timing_source'), skipped=b.get('skipped'), events=b['events'], reason=m.reason)
    return out


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--calls'); p.add_argument('--sound'); p.add_argument('--versions', nargs='*', default=['clean']); p.add_argument('--scripted'); p.add_argument('--out', required=True)
    a = p.parse_args()
    assert telemetry_opt_out()
    with open(speech_model_path(), 'rb') as f:
        assert sha(f.read()) == SPEECH_MODEL_SHA256
    with open(os.path.abspath(__file__), 'rb') as f:
        head = dict(head=True, date=datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'), tool='DeepEval ' + deepeval.__version__, mode='deterministic', settings='defaults', python=platform.python_version(),
                    numpy=numpy.__version__, onnxruntime=onnxruntime.__version__, speechModelSha256=SPEECH_MODEL_SHA256, scriptSha256=sha(f.read()))
    rows = []
    if a.scripted:
        with open(a.scripted, encoding='utf-8') as f:
            text = f.read()
        for i, mp3 in re.findall(r'"id":\s*"([\w-]+)".*?"mp3":\s*"([^"]+)"', text, re.S):
            wav = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'mp3', '-i', '-', '-c:a', 'pcm_s16le', '-bitexact', '-f', 'wav', '-'], input=base64.b64decode(mp3), capture_output=True, check=True).stdout
            rows.append(dict(id=i, version='scripted', **judge(wav)))
    else:
        with open(a.calls, encoding='utf-8') as f:
            calls = [json.loads(l) for l in f]
        for v in a.versions:
            for c in calls:
                with open(os.path.join(a.sound, v, c['id'] + '.wav'), 'rb') as f:
                    wav = f.read()
                assert sha(wav) == c['sha256'][v], 'changed file: ' + v + '/' + c['id']
                rows.append(dict(id=c['id'], version=v, **judge(wav)))
    head['networkAttempts'] = blocked
    with open(a.out, 'w', encoding='utf-8', newline='\n') as f:
        f.writelines(json.dumps(r, ensure_ascii=False) + '\n' for r in [head] + rows)
    print(len(rows), 'lines, network attempts:', blocked)


if __name__ == '__main__':
    main()
