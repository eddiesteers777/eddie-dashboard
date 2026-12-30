# Frames from scripts/record-booking.mjs -> phone frame (bezel, status bar) -> tour mp4 + scrub mp4 + poster
import os,subprocess,sys,glob
from PIL import Image,ImageDraw,ImageFont,ImageFilter
R=(sys.argv[1] if len(sys.argv)>1 else '/tmp/booking')+'/'; OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','videos','tour')+'/'
W,H=440,928; S=4
def mask(size,box,r):
    m=Image.new('L',(size[0]*S,size[1]*S),0); ImageDraw.Draw(m).rounded_rectangle([v*S for v in box],r*S,fill=255); return m.resize(size,Image.LANCZOS)
base=Image.new('RGB',(W,H),'#0B1118'); base.paste('#2A3642',(0,0,W,H),mask((W,H),(0,0,W-1,H-1),62)); base.paste('#05080C',(0,0,W,H),mask((W,H),(3,3,W-4,H-4),59))
scr=mask((W,H),(12,12,W-13,H-13),50)
F=ImageFont.load_default(17)
def comp(f):
    i=Image.open(f).convert('RGB'); i=i.resize((416,904),Image.LANCZOS); fr=base.copy(); L=Image.new('RGB',(W,H)); L.paste(i,(12,12))
    # status strip: the top of the page itself, softened, so text stays readable over scrolled content
    top=i.crop((0,0,416,46)).filter(ImageFilter.GaussianBlur(14)); lum=sum(top.resize((1,1)).getpixel((0,0)))/3; dark=lum<120
    L.paste(top,(12,12)); d=ImageDraw.Draw(L); ink='#F2F5F8' if dark else '#14202B'
    d.text((46,27),'9:41',font=F,fill=ink,stroke_width=0); d.rounded_rectangle((372,29,396,41),4,outline=ink,width=1); d.rounded_rectangle((374,31,390,39),2,fill=ink)
    d.rounded_rectangle((164,22,276,54),16,fill='#000')
    fr.paste(L,(0,0),scr); return fr
def clip(name,dirs):
    fs=[f for d in dirs for f in sorted(glob.glob(R+d+'/*.jpg'))]; p=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r','15','-i','-','-c:v','libx264','-preset','slow','-crf','24','-pix_fmt','yuv420p','-movflags','+faststart',OUT+name+'.mp4'],stdin=subprocess.PIPE)
    last=None;c={}
    first=None
    for f in fs:
        k=(os.path.getsize(f),open(f,'rb').read(4000)); 
        if k not in c: c={k:comp(f)}
        first=first or c[k]; p.stdin.write(c[k].tobytes())
    p.stdin.close(); p.wait(); first.save(OUT+name+'.webp','WEBP',quality=80)
    subprocess.check_call(['ffmpeg','-v','error','-y','-i',OUT+name+'.mp4','-an','-vf','fps=15,scale=360:-2','-c:v','libx264','-preset','slow','-crf','30','-g','3','-keyint_min','3','-sc_threshold','0','-pix_fmt','yuv420p','-movflags','+faststart',OUT+'scrub/'+name+'.mp4']); print(name,len(fs),os.path.getsize(OUT+name+'.mp4')//1024,os.path.getsize(OUT+'scrub/'+name+'.mp4')//1024)
ALL={'book':['book'],'send':['send','send2'],'booked':['booked'],'change':['change'],'report':['report'],'homework':['homework','homework2'],'practice':['practice'],'family':['family']}
for n in (sys.argv[2].split(',') if len(sys.argv)>2 else ALL): clip(n,ALL[n])
