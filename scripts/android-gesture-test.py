#!/usr/bin/env python3
"""Exercise REAL Android multi-touch map gestures in the GitHub emulator.

Does not pretend JS compilation is a UI test. Requires an assembled Android
release APK with EXPO_PUBLIC_KHASRA_ZOOM_TRACE=1 and the live Khasra API.
Saves screenshots and native camera logs for evidence. Does not modify data.
"""
import json
import os
import re
import socket
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path

OUT = Path("android-gesture-evidence")
OUT.mkdir(exist_ok=True)
ADB = ["adb"]

def adb(*args, timeout=35):
    return subprocess.run(ADB+list(args),capture_output=True,text=True,
                          timeout=timeout,check=True).stdout

def screen_xml():
    adb("shell","uiautomator","dump","/sdcard/khasra_ui.xml",timeout=25)
    return ET.fromstring(adb("exec-out","cat","/sdcard/khasra_ui.xml"))

def all_nodes():
    return list(screen_xml().iter("node"))

def tap_text(needle, timeout=35, strict=False):
    deadline=time.monotonic()+timeout
    while time.monotonic()<deadline:
        try:
            nodes=all_nodes()
            for node in nodes:
                label=(node.get("text","")+" "+node.get("content-desc","")).strip()
                if (label==needle if strict else needle.lower() in label.lower()):
                    box=re.search(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]",node.get("bounds",""))
                    if box:
                        l,t,r,b=map(int,box.groups())
                        adb("shell","input","tap",str((l+r)//2),str((t+b)//2))
                        return label
        except Exception:
            pass
        time.sleep(2)
    raise RuntimeError("UI element not found: "+needle)

def get_trace():
    log=adb("logcat","-d","-s","ReactNativeJS:*",timeout=35)
    (OUT/"react-native-log.txt").write_text(log,encoding="utf-8")
    return [json.loads(m.group(1)) for line in log.splitlines()
            if (m:=re.search(r"KHASRA_ZOOM_EVENT (\{.*\})",line))]

def snapshot(name):
    with open(OUT/f"{name}.png","wb") as f:
        subprocess.run(ADB+["exec-out","screencap","-p"],check=True,stdout=f,timeout=30)
    (OUT/f"{name}.xml").write_text(ET.tostring(screen_xml(),encoding="unicode"),encoding="utf-8")

class EmulatorConsole:
    def __init__(self):
        ports=re.findall(r"emulator-(\d+)",adb("devices"))
        if not ports:raise RuntimeError("No running Android emulator")
        self.sock=socket.create_connection(("127.0.0.1",int(ports[0])),timeout=12)
        self.sock.settimeout(15)
        self._read()
        token=Path.home().joinpath(".emulator_console_auth_token")
        if token.exists():self.command("auth "+token.read_text().strip())

    def _read(self):
        chunks=[]
        while True:
            data=self.sock.recv(8192)
            if not data:raise RuntimeError("Emulator console unexpectedly closed")
            chunks.append(data.decode(errors="replace"))
            joined="".join(chunks)
            if "OK\r\n" in joined or "KO:" in joined: return joined

    def command(self, cmd):
        self.sock.sendall((cmd+"\n").encode())
        out=self._read()
        if "KO:" in out:raise RuntimeError("Emulator command failed: "+cmd+" -> "+out)
    def event(self,*parts):
        # Send individual hardware events and sync between contacts, matching
        # the official Android Emulator Console multi-touch instructions.
        for part in parts:
            self.command("event send "+part)
    def frame(self,slot_coords):
        for slot,x,y in slot_coords:
            self.event(f"EV_ABS:ABS_MT_SLOT:{slot}",
                       f"EV_ABS:ABS_MT_POSITION_X:{x}",
                       f"EV_ABS:ABS_MT_POSITION_Y:{y}",
                       "EV_SYN:0:0")
    def pinch(self,cx,cy,zoom_in):
        start,end=(45,285) if zoom_in else (285,45)
        self.event("EV_ABS:ABS_MT_SLOT:0",
                   "EV_ABS:ABS_MT_TRACKING_ID:10",
                   f"EV_ABS:ABS_MT_POSITION_X:{cx-start}",
                   f"EV_ABS:ABS_MT_POSITION_Y:{cy}",
                   "EV_KEY:BTN_TOUCH:1","EV_SYN:0:0")
        self.event("EV_ABS:ABS_MT_SLOT:1",
                   "EV_ABS:ABS_MT_TRACKING_ID:11",
                   f"EV_ABS:ABS_MT_POSITION_X:{cx+start}",
                   f"EV_ABS:ABS_MT_POSITION_Y:{cy}","EV_SYN:0:0")
        for idx in range(1,18):
            distance=round(start+(end-start)*idx/17)
            self.frame([(0,cx-distance,cy),(1,cx+distance,cy)])
            time.sleep(.065)
        self.event("EV_ABS:ABS_MT_SLOT:0","EV_ABS:ABS_MT_TRACKING_ID:-1","EV_SYN:0:0")
        self.event("EV_ABS:ABS_MT_SLOT:1","EV_ABS:ABS_MT_TRACKING_ID:-1",
                   "EV_KEY:BTN_TOUCH:0","EV_SYN:0:0")
    def close(self):
        self.sock.close()

def last_zoom(events):
    zooms=[e["zoom"] for e in events if e.get("type")=="camera"
           and isinstance(e.get("zoom"),(int,float))]
    return float(zooms[-1]) if zooms else None

def run():
    adb("logcat","-c")
    adb("shell","am","start","-n","com.khasra.mobile/.MainActivity")
    tap_text("View village map",timeout=55)
    tap_text("Search village",timeout=40)
    tap_text("Search Bhunaksha village",timeout=25)
    adb("shell","input","text","Uggi")
    # Select the intended first numbered map section (not a similarly named village).
    tap_text("Uggi-1",timeout=50)
    tap_text("Fit map",timeout=70)
    snapshot("00-map-loaded")
    bounds=adb("shell","wm","size")
    result=re.search(r"(\d+)x(\d+)",bounds)
    if not result:raise RuntimeError("Unable to determine emulator dimensions")
    w,h=map(int,result.groups())
    center=(w//2,int(h*.52))
    # Establish that Android's gesture handler is receiving real touches
    # before judging the multi-touch injector itself.
    gestures_before=sum(1 for e in get_trace() if e.get("type")=="camera" and e.get("userInteraction"))
    adb("shell","input","swipe",str(center[0]-100),str(center[1]),str(center[0]+100),str(center[1]),"650")
    time.sleep(2)
    gestures_after=sum(1 for e in get_trace() if e.get("type")=="camera" and e.get("userInteraction"))
    if gestures_after<=gestures_before:
        raise RuntimeError("Native map did not recognize preflight single-finger pan; touch test cannot proceed")
    console=EmulatorConsole()
    report=[]
    try:
        for idx,zoom_in in enumerate([True,True,False,False,True,False]):
            before=last_zoom(get_trace())
            console.pinch(*center,zoom_in)
            time.sleep(2)
            immediately=last_zoom(get_trace())
            snapshot(f"{idx+1:02d}-{'in' if zoom_in else 'out'}")
            time.sleep(2)
            settled=last_zoom(get_trace())
            report.append({"direction":"in" if zoom_in else "out",
                           "before":before,"immediately":immediately,"settled":settled})
            # A non-gesture camera reset is distinguishable from a slow WMS redraw.
            if immediately is not None and settled is not None and abs(settled-immediately)>.55:
                raise AssertionError(f"Zoom changed after gesture without another touch: {report[-1]}")
    finally:
        console.close()
    trace=get_trace()
    (OUT/"report.json").write_text(json.dumps({"gestures":report,"events":trace},indent=2))
    measured=[r for r in report if r["before"] is not None and r["settled"] is not None]
    if len(measured)<4:raise AssertionError("Camera zoom telemetry missing; cannot claim UI verified")
    gained=[r for r in measured if r["direction"]=="in" and r["settled"]>r["before"]+.12]
    reduced=[r for r in measured if r["direction"]=="out" and r["settled"]<r["before"]-.12]
    if not gained or not reduced:
        raise AssertionError("True two-finger zoom in AND out were not both verified: "+str(report))
    print("Two-finger native pinch-in/out camera checks passed; screenshots and logs preserved.")
    print(json.dumps(report,indent=2))

if __name__=="__main__":
    try:run()
    except Exception as e:
        try:snapshot("failure")
        except Exception:pass
        try:get_trace()
        except Exception:pass
        (OUT/"failure.txt").write_text(str(e),encoding="utf-8")
        raise
