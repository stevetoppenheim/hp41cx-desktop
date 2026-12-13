# Builds tests/TESTMOD.ROM: an original test module (no HP code) in HP's ROM user-code format: FAT entry with bit 9 set; first byte of every
# instruction flagged with 0x100; program ends with END whose last byte is 0x22F.
import struct
W=[0]*4096
W[0]=20
def lbl(name): return [0x1C0,0x000,0xF0|(len(name)+1),0x000]+[ord(c) for c in name]
END=[0x1C0,0x000,0x22F]
progs=[('DBL2',[0x112,0x142,0x185]),            # 2 * RTN
       ('PAUSE',[0x111,0x184,0x112,0x140,0x185])] # 1 STOP 2 + RTN
addr=0x40; fat=2
# function 0: same as a FOCAL title program so CATALOG 2 shows it
progs=[('TSTMOD',[0x185])]+progs
for name,body in progs:
    code=lbl(name)+body+END
    W[fat]=0x200|((addr>>8)&0xF); W[fat+1]=addr&0xFF; fat+=2
    for i,b in enumerate(code): W[addr+i]=b
    addr+=len(code)+2
W[1]=len(progs); W[fat]=0; W[fat+1]=0
import os
out=os.path.join(os.path.dirname(os.path.abspath(__file__)),'TESTMOD.ROM')
open(out,'wb').write(b''.join(struct.pack('>H',w) for w in W))
