"""Graba las frases del profe con Piper (voz es_ES davefx, licencia CC0) en voz/<código>.mp3 y escribe voz.js.
Uso: python3 herramientas/voz.py <carpeta con es_ES-davefx-medium.onnx>   (pip install piper-tts; hace falta ffmpeg)
Vuelve a lanzarlo si cambias algún texto de profe.js: solo graba lo nuevo y borra lo que ya no se usa."""
import re, sys, os, glob, json, subprocess, wave
AQUI = os.path.dirname(os.path.abspath(__file__)) + '/..'
src = open(AQUI + '/profe.js', encoding='utf8').read()
S = r"'((?:[^'\\]|\\.)*)'"
lin = re.findall(r"\b(?:say|ask|why): " + S, src) + re.findall(r"[\[ ]\[-?[\d.]+, " + S + r"\]", src)
lin += [x for x in re.findall(r"[ ;]say\(" + S + r"\);", src)]
lin += ['Te espero. Falta: ' + n + '.' for n in re.findall(r"dur: \d+, n: " + S, src) + re.findall(r"at: -?\d+, n: " + S, src)]
i = src.index("say('Tú solo."); m = re.match(r"say\('(.*?)' \+ \(cls\.prep \? '(.*?)' : ''\) \+ '(.*?)'\);", src[i:])
lin += [m[1] + m[2] + m[3], m[1] + m[3]]
lin = list(dict.fromkeys(lin))
def codigo(t):
    h = 2166136261
    for c in t: h = ((h ^ ord(c)) * 16777619) & 0xffffffff
    return '%08x' % h
COMO_SUENA = [(r'\bPLAY\b', 'pléi'), (r'\bLOW\b', 'lóu'), (r'\bHI\b', 'jái'), (r'\bfader\b', 'féider'), (r'\bFader\b', 'Féider'), (r'\b[Dd]ecks?\b', 'dek'), (r'\bbreak\b', 'bréik'),
  (r'\bBeat FX\b', 'bit efectos'), (r'\bECHO\b', 'eco'), (r'\(ON/OFF\)', ''), (r'\bOFF\b', 'of'), (r'\btechno\b', 'tecno'), (r'\bpad\b', 'pad'), (r'\b1\b', 'uno'), (r'\b2\b', 'dos'), (r'[«»]', ''), (r'AQUÍ', 'aquí'), ('Pa-pam, pa-pam', 'papám, papám'), (r': ', ', ')]
if __name__ == '__main__':
    from piper import PiperVoice, SynthesisConfig
    v = PiperVoice.load(glob.glob(sys.argv[1] + '/*.onnx')[0]); dur = {}
    for t in lin:
        k = codigo(t); f = AQUI + '/voz/' + k + '.mp3'; d = t
        for a, b in COMO_SUENA: d = re.sub(a, b, d)
        if not os.path.exists(f):
            with wave.open('/tmp/v.wav', 'wb') as w: v.synthesize_wav(d, w, syn_config=SynthesisConfig(length_scale=1.08, noise_scale=0.6, noise_w_scale=0.7))
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', '/tmp/v.wav', '-af', 'adelay=90,highpass=f=90,acompressor=threshold=-20dB:ratio=3:attack=5:release=80,equalizer=f=3000:t=q:w=1:g=2,loudnorm=I=-14:TP=-1.5:LRA=7', '-ar', '24000', '-ac', '1', '-b:a', '56k', f], check=True)
        dur[k] = round(float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f])), 2)
        print(k, dur[k], t)
    for f in glob.glob(AQUI + '/voz/*.mp3'):
        if os.path.basename(f)[:-4] not in dur: os.remove(f)
    open(AQUI + '/voz.js', 'w').write('/* Frases grabadas del profe: código → segundos. Lo escribe herramientas/voz.py */\nwindow.VOZ = ' + json.dumps(dur, separators=(',', ':')) + ';\n')
