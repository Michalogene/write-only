"""A contact sheet: python studio/film/sheet.py a [columns] [width]"""
import sys,glob,os
from PIL import Image,ImageDraw
D='studio/renders/film/look-'+sys.argv[1]; fs=sorted(glob.glob(D+'/*.jpg'));c=int(sys.argv[2]) if len(sys.argv)>2 else 4;w=int(sys.argv[3]) if len(sys.argv)>3 else 480;h=w*9//16
s=Image.new('RGB',(c*w,-(-len(fs)//c)*h))
for i,f in enumerate(fs):
    im=Image.open(f).resize((w,h),Image.LANCZOS);ImageDraw.Draw(im).text((6,4),os.path.basename(f)[:-4],fill='white');s.paste(im,(i%c*w,i//c*h))
s.save(D+'.jpg',quality=90)
