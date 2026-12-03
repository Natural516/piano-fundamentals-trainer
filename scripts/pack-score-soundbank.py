"""Build a local QA soundbank from the verified original Salamander V3 release."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import zipfile


def sha256(path):
    with path.open("rb") as data:
        return hashlib.file_digest(data, "sha256").hexdigest()


def build(source, target, key):
    sfz = (source / "SalamanderGrandPianoV3.sfz").read_text(encoding="latin-1")
    # The first two groups contain the original 88-key attack mapping.
    # The rest are SFZ-specific release/resonance/noise instructions.
    attack_group = "\n".join(sfz.split("<group>")[1:3])
    anchors = []
    sources = {}
    for line in attack_group.splitlines():
        if not line.lstrip().startswith("<region>"):
            continue
        opcodes = dict(re.findall(r"(\w+)=([^\s]+)", line))
        sample = Path(opcodes["sample"].replace("\\", "/"))
        relative = "samples/" + sample.stem.replace("#", "s") + ".flac"
        sources[relative] = source / sample
        anchors.append(dict(path=relative, root=int(opcodes.get("pitch_keycenter", "60")),
                            keyLow=int(opcodes["lokey"]), keyHigh=int(opcodes["hikey"]),
                            low=int(opcodes.get("lovel", "1")), high=int(opcodes.get("hivel", "127"))))
    assert len(anchors) == 480 and len(sources) == 480
    for pitch in range(21, 109):
        for velocity in range(1, 128):
            assert sum(a["keyLow"] <= pitch <= a["keyHigh"] and a["low"] <= velocity <= a["high"] for a in anchors) == 1
    payload = target.parent / "sal-v3-pack-input"
    (payload / "samples").mkdir(parents=True, exist_ok=True)

    def encode(item):
        relative, wav = item
        out = payload / relative
        subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
                        "-i", str(wav), "-map_metadata", "-1", "-c:a", "flac",
                        "-compression_level", "5", str(out)], check=True)
        return dict(path=relative, bytes=out.stat().st_size, sha256=sha256(out))

    with ThreadPoolExecutor(max_workers=8) as pool:
        files = list(pool.map(encode, sources.items()))
    info = dict(schemaVersion=1, id="salamander-v3", version="1.0.0",
                name="Salamander Grand Piano V3", author="Alexander Holm", license="CC-BY-3.0",
                licenseUrl="https://creativecommons.org/licenses/by/3.0/",
                source="https://archive.org/details/SalamanderGrandPianoV3",
                changes="Lossless WAV to FLAC conversion, original unretuned attack samples and velocity regions. Web Audio release envelope and CC64; auxiliary SFZ resonance/noise regions are not used.",
                sampleRate=48000, bits=24, channels=2, anchors=anchors, files=files)
    manifest = payload / "manifest.json"
    signature = payload / "manifest.sig"
    manifest.write_text(json.dumps(info, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    code = "const f=require('fs'),c=require('crypto');const [m,s,k]=process.argv.slice(1);f.writeFileSync(s,c.sign('sha256',f.readFileSync(m),f.readFileSync(k)))"
    subprocess.run(["node","-e",code,str(manifest),str(signature),str(key)], check=True)
    with zipfile.ZipFile(target, "x", compression=zipfile.ZIP_STORED) as archive:
        archive.write(manifest, manifest.name)
        archive.write(signature, signature.name)
        for entry in files:
            archive.write(payload / entry["path"], entry["path"])
    print(json.dumps(dict(files=len(files), archiveBytes=target.stat().st_size,
                          installedBytes=sum(f["bytes"] for f in files)+manifest.stat().st_size+signature.stat().st_size,
                          sha256=sha256(target)), indent=2))


if __name__ == "__main__":
    build(*(Path(arg).resolve() for arg in sys.argv[1:]))
