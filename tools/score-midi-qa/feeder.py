"""Create a deterministic performance plan, then deliver it to the private QA companion."""
import argparse
import json
import random
import struct
import subprocess
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

PACKAGE = "com.pianofundamentals.scoremiditest"


def midi_events(data):
    """Read Standard MIDI channel events independently of the Trainer parser."""
    if data[:4] != b"MThd":
        raise ValueError("Expected an SMF header")
    header, fmt, count, ppq = struct.unpack_from(">IHHH", data, 4)
    if fmt not in (0, 1) or not 0 < ppq < 32768:
        raise ValueError("The feeder accepts type 0/1 PPQ MIDI")
    position = 8 + header
    timed = []

    def vlq(track):
        value = 0
        for _ in range(4):
            raw = next(track)
            value = value * 128 + (raw & 127)
            if raw < 128:
                return value
        raise ValueError("Invalid MIDI delta")

    for _ in range(count):
        if data[position:position + 4] != b"MTrk":
            raise ValueError("Expected an SMF track")
        size = struct.unpack_from(">I", data, position + 4)[0]
        track = iter(data[position + 8:position + 8 + size])
        position += size + 8
        tick, running = 0, None
        while True:
            try:
                delta = vlq(track)
            except StopIteration:
                break
            tick += delta
            byte = next(track)
            if byte == 255:
                kind = next(track)
                payload = bytes(next(track) for _ in range(vlq(track)))
                if kind == 81:
                    timed.append((tick, 0, int.from_bytes(payload, "big")))
                if kind == 47:
                    break
                continue
            if byte in (240, 247):
                for _ in range(vlq(track)):
                    next(track)
                running = None
                continue
            running, first = (byte, next(track)) if byte & 128 else (running, byte)
            if running is None:
                raise ValueError("Missing MIDI status")
            kind = running >> 4
            second = next(track) if kind not in (12, 13) else 0
            if kind in (8, 9) or kind == 11 and first == 64:
                timed.append((tick, 1, (running, first, second)))
    now, tick, tempo = 0, 0, 500000
    result = []
    for at, kind, value in sorted(timed, key=lambda event: event[:2]):
        now += (at - tick) * tempo / ppq / 1000
        tick = at
        if kind == 0:
            tempo = value
        else:
            result.append((now, *value))
    return result


def xml_events(data):
    """Independent written-order reader. Repeats or jumps need an explicit reference plan."""
    source = ET.fromstring(data)
    if source.tag != "score-partwise" or source.findall(".//repeat") or source.findall(".//ending"):
        raise ValueError("Use an explicit reference plan for repeated or non-partwise MusicXML")
    keys = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
    notes, tempos = [], {0: 120.0}
    pedals = []
    for index, part in enumerate(source.findall("part")):
        start, divisions, beats, beat_type = 0, 1, 4, 4
        tying = {}
        for measure in part.findall("measure"):
            cursor = previous = furthest = 0
            for element in measure:
                if element.tag == "attributes":
                    divisions = int(element.findtext("divisions", str(divisions)))
                    beats = int(element.findtext("time/beats", str(beats)))
                    beat_type = int(element.findtext("time/beat-type", str(beat_type)))
                elif element.tag in ("backup", "forward"):
                    cursor += (-1 if element.tag == "backup" else 1) * int(element.findtext("duration")) / divisions
                    furthest = max(furthest, cursor)
                elif element.tag in ("direction", "sound"):
                    sound = element if element.tag == "sound" else element.find("sound")
                    at = round(start + cursor + int(element.findtext("offset", "0")) / divisions, 8)
                    if sound is not None:
                        if any(key in sound.attrib for key in ("dacapo", "dalsegno", "tocoda", "fine")):
                            raise ValueError("Use an explicit reference plan for a structural jump")
                        if "tempo" in sound.attrib:
                            tempos[at] = float(sound.attrib["tempo"])
                        pedal = sound.get("damper-pedal")
                        if pedal is not None:
                            pedals.append((at, index % 16, 127 if pedal == "yes" else 0 if pedal == "no" else round(float(pedal)*1.27)))
                    pedal = element.find("direction-type/pedal")
                    if pedal is not None:
                        pedals.append((at, index % 16, 0 if pedal.get("type") == "stop" else 127))
                elif element.tag == "note" and element.find("grace") is None:
                    duration = int(element.findtext("duration", "0")) / divisions
                    chord = element.find("chord") is not None
                    at = round(start + (previous if chord else cursor), 8)
                    if not chord:
                        previous = cursor
                        cursor += duration
                    furthest = max(furthest, at - start + duration)
                    pitch = element.find("pitch")
                    if pitch is None:
                        continue
                    value = 12 * (int(pitch.findtext("octave")) + 1) + keys[pitch.findtext("step")] + int(pitch.findtext("alter","0"))
                    key = (element.findtext("staff","1"), element.findtext("voice","1"), value)
                    ties = {tie.get("type") for tie in element.findall("tie")}
                    note = tying.pop(key, None) if "stop" in ties else None
                    if note is None:
                        note = [at, at + duration, index % 16, value]
                        notes.append(note)
                    else:
                        note[1] = at + duration
                    if "start" in ties:
                        tying[key] = note
            start = round(start + (furthest if measure.get("implicit") == "yes" else max(furthest, beats * 4 / beat_type)), 8)

    def millis(beat):
        elapsed, position, bpm = 0, 0, 120
        for at, new_bpm in sorted(tempos.items()):
            if at > beat:
                break
            elapsed += (at - position) * 60000 / bpm
            position, bpm = at, new_bpm
        return elapsed + (beat - position) * 60000 / bpm

    events = [(millis(at), 0xb0 + channel, 64, value) for at, channel, value in pedals]
    for start, end, channel, pitch in notes:
        events += [(millis(start), 0x90 + channel, pitch, 84), (millis(end), 0x80 + channel, pitch, 0)]
    return events


def sorted_events(events):
    # Release a repeated pitch before its new attack at the same timestamp.
    return sorted(events, key=lambda event: (event[0], event[1] >> 4 == 9 and event[3] > 0))


def perform(events, args):
    randomizer = random.Random(args.seed)
    onsets = defaultdict(int)
    active = defaultdict(list)
    take = []
    attack = 0
    for offset, status, key, value in sorted_events(events):
        onset = 0x90 <= status < 0xa0 and value > 0
        identity = (status & 15, key)
        at = args.lead + offset / args.speed + (args.pause_ms if args.pause_at is not None and offset >= args.pause_at else 0)
        if onset:
            attack += 1
            shift = randomizer.randint(-args.jitter, args.jitter) + onsets[offset] * args.stagger
            onsets[offset] += 1
            omitted = args.omit_every and attack % args.omit_every == 0
            active[identity].append((shift, omitted))
            if omitted:
                continue
            if args.wrong_every and attack % args.wrong_every == 0:
                wrong = 24 if key != 24 else 25
                take += [(at+shift-40, status, wrong, value), (at+shift-20, status-16, wrong, 0)]
            at += shift
        elif status < 0xa0 and active[identity]:
            shift, omitted = active[identity].pop(0)
            if omitted:
                continue
            at += shift
        take.append((at,status,key,value))
    return sorted_events((max(0,round(at)),status,key,value) for at,status,key,value in take)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("input", type=Path, help="MIDI, written-order MusicXML or JSON [[ms,status,data1,data2],…]")
    cli.add_argument("--out", type=Path)
    cli.add_argument("--adb", help="Send to this adb executable")
    cli.add_argument("--serial")
    cli.add_argument("--speed", type=float, default=1)
    cli.add_argument("--lead", type=int, default=700)
    cli.add_argument("--seed", type=int, default=42)
    for option in ("jitter","stagger","wrong-every","omit-every","pause-ms"):
        cli.add_argument("--"+option, type=int, default=0)
    cli.add_argument("--pause-at", type=int)
    args = cli.parse_args()
    if args.speed <= 0 or min(args.jitter,args.stagger,args.wrong_every,args.omit_every,args.pause_ms)<0:
        cli.error("Invalid performance variation")
    data = args.input.read_bytes()
    suffix = args.input.suffix.lower()
    events = midi_events(data) if suffix in (".mid",".midi") else json.loads(data) if suffix==".json" else xml_events(data)
    take = perform(events,args)
    output = "".join(f"{at} {status:02x} {key:02x} {value:02x}\n" for at,status,key,value in take).encode("ascii")
    if args.out:
        args.out.write_bytes(output)
    if args.adb:
        adb = [args.adb] + (["-s",args.serial] if args.serial else [])
        subprocess.run(adb + ["shell","-T",f"run-as {PACKAGE} sh -c 'mkdir -p files && cat > files/take.staging && mv files/take.staging files/take.ready'"], input=output, check=True)
    print(f"{len(take)} messages / {take[-1][0] if take else 0} ms / seed {args.seed}")


if __name__ == "__main__":
    main()
