"""How loud, moment by moment: python studio/film/meter.py file.wav"""
import sys,subprocess,re
o=subprocess.run(['ffmpeg','-hide_banner','-i',sys.argv[1],'-af','ebur128=peak=true','-f','null','-'],capture_output=True,text=True).stderr
m=[(float(a),float(b)) for a,b in re.findall(r't: *([\d.]+) .*? M: *(-?[\d.]+)',o)]
print(' '.join(f'{t:.1f}:{v:.0f}' for t,v in m[3::4])); print(re.findall(r'I: +(-[\d.]+ LUFS)',o)[-1],re.findall(r'Peak: +(-?[\d.]+ dBFS)',o)[-1:],re.findall(r'LRA: +([\d.]+ LU)',o)[-1])
