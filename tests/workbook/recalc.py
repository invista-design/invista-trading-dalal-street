"""Recalculates xlsx files with LibreOffice (headless, through UNO) and saves the values.
Usage: python3 recalc.py <in.xlsx> <out.xlsx> [...pairs]"""
import subprocess, sys, time, os, uno
from com.sun.star.beans import PropertyValue

def prop(n, v):
    p = PropertyValue(); p.Name = n; p.Value = v; return p

proc = subprocess.Popen(["soffice", "--headless", "--invisible", "--nologo", "--norestore",
                         "--accept=socket,host=localhost,port=2002;urp;"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
ctx = None
local = uno.getComponentContext()
resolver = local.ServiceManager.createInstanceWithContext("com.sun.star.bridge.UnoUrlResolver", local)
for _ in range(60):
    try:
        ctx = resolver.resolve("uno:socket,host=localhost,port=2002;urp;StarOffice.ComponentContext"); break
    except Exception:
        time.sleep(1)
desktop = ctx.ServiceManager.createInstanceWithContext("com.sun.star.frame.Desktop", ctx)
args = sys.argv[1:]
for i in range(0, len(args), 2):
    src, dst = os.path.abspath(args[i]), os.path.abspath(args[i + 1])
    doc = desktop.loadComponentFromURL(uno.systemPathToFileUrl(src), "_blank", 0, (prop("Hidden", True),))
    doc.calculateAll()
    doc.storeToURL(uno.systemPathToFileUrl(dst), (prop("FilterName", "Calc Office Open XML"),))
    doc.close(True)
    print("recalculated", dst)
try:
    desktop.terminate()
except Exception:
    pass
proc.wait(timeout=30)
