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

def touch_device():
    """Find the real Linux multitouch device and its hardware coordinate range."""
    adb("root",timeout=30)
    adb("wait-for-device",timeout=30)
    raw=adb("shell","getevent","-lp",timeout=30)
    (OUT/"touch-device.txt").write_text(raw,encoding="utf-8")
    for match in re.finditer(r"add device \d+:\s*(/dev/input/event\d+)(.*?)(?=add device \d+:|\Z)",raw,re.S):
        path,block=match.groups()
        # getevent -lp emits symbolic ABS_MT_* labels (unlike -p which
        # emits hexadecimal codes); Android versions vary between the two.
        required=(("ABS_MT_POSITION_X","0035"),("ABS_MT_POSITION_Y","0036"),
                  ("ABS_MT_TRACKING_ID","0039"),("ABS_MT_SLOT","002f"))
        if all(any(token in block for token in pair) for pair in required):
            x=re.search(r"(?:ABS_MT_POSITION_X|0035)\s*:\s*value.*?max\s+(\d+)",block)
            y=re.search(r"(?:ABS_MT_POSITION_Y|0036)\s*:\s*value.*?max\s+(\d+)",block)
            if x and y and int(x.group(1))>0 and int(y.group(1))>0:
                return path,int(x.group(1)),int(y.group(1))
    raise RuntimeError("Android emulator has no usable Linux multitouch input device")

def run_pinch(device,cx,cy,scale_x,zoom_in):
    """Inject actual Linux ABS_MT contacts, not emulator console text events."""
    start,end=(round(50*scale_x),round(270*scale_x)) if zoom_in else (
        round(270*scale_x),round(50*scale_x))
    # A single adb shell runs the entire gesture to avoid per-frame ADB delays.
    # Each EV_SYN/SYN_REPORT is sent only after both contacts have moved.
    script="""#!/system/bin/sh
dev="$1"
cx="$2"; cy="$3"; start="$4"; finish="$5"
ev() { sendevent "$dev" "$1" "$2" "$3"; }
ev 3 47 0
ev 3 57 50
ev 3 53 $((cx-start))
ev 3 54 "$cy"
ev 1 330 1
ev 0 0 0
ev 3 47 1
ev 3 57 51
ev 3 53 $((cx+start))
ev 3 54 "$cy"
ev 0 0 0
i=1
while [ "$i" -le 20 ]; do
    d=$((start+(finish-start)*i/20))
    ev 3 47 0
    ev 3 53 $((cx-d))
    ev 3 54 "$cy"
    ev 3 47 1
    ev 3 53 $((cx+d))
    ev 3 54 "$cy"
    ev 0 0 0
    sleep 0.07
    i=$((i+1))
done
ev 3 47 0
ev 3 57 -1
ev 3 47 1
ev 3 57 -1
ev 1 330 0
ev 0 0 0
"""
    local=OUT/"native-pinch.sh"
    local.write_text(script,encoding="utf-8")
    subprocess.run(ADB+["push",str(local),"/data/local/tmp/khasra-pinch.sh"],
                   check=True,capture_output=True,timeout=25)
    adb("shell","sh","/data/local/tmp/khasra-pinch.sh",
        device,str(cx),str(cy),str(start),str(end),timeout=40)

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
    device,maxx,maxy=touch_device()
    report=[]
    for idx,zoom_in in enumerate([True,True,False,False,True,False]):
        before=last_zoom(get_trace())
        run_pinch(device,round(center[0]*maxx/w),round(center[1]*maxy/h),
                  maxx/w,zoom_in)
        time.sleep(2)
        immediately=last_zoom(get_trace())
        snapshot(f"{idx+1:02d}-{'in' if zoom_in else 'out'}")
        time.sleep(2)
        settled=last_zoom(get_trace())
        report.append({"direction":"in" if zoom_in else "out",
                       "before":before,"immediately":immediately,"settled":settled})
        if idx==0 and (before is None or settled is None or settled<=before+.12):
            raise AssertionError("Native two-finger pinch was not delivered to map; input device: "+device+
                                 "; test evidence preserved")
        if immediately is not None and settled is not None and abs(settled-immediately)>.55:
            raise AssertionError(f"Zoom changed after gesture without another touch: {report[-1]}")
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
