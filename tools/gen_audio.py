"""지장경 한글음을 남성 음성 mp3로 만드는 스크립트.

tools/lines.json 을 읽어 audio/ 폴더에 줄마다 mp3를 만든다.
  audio/01-t.mp3    제1품 제목
  audio/01-001.mp3  제1품 첫째 줄
이미 있는 파일은 건너뛴다. 목소리를 바꿔 전부 다시 만들려면 FORCE=1 로 실행.
GitHub Actions(.github/workflows/make-audio.yml)에서 자동으로 실행된다.
"""
import asyncio
import json
import os
import sys

import edge_tts

VOICE = os.environ.get("VOICE", "ko-KR-InJoonNeural")  # 한국어 남성 음성
RATE = os.environ.get("RATE", "-12%")                  # 조금 느리게
PITCH = os.environ.get("PITCH", "-8Hz")                # 조금 낮게
VERSION = int(os.environ.get("AUDIO_VERSION", "1"))    # 다시 만들면 올리기 (앱이 새 파일을 받음)
FORCE = os.environ.get("FORCE") == "1"
OUT = "audio"


def jobs(data):
    for c, ch in enumerate(data, 1):
        yield f"{OUT}/{c:02d}-t.mp3", ch["t"]
        for i, line in enumerate(ch["l"], 1):
            yield f"{OUT}/{c:02d}-{i:03d}.mp3", line


async def make(path, text, sem):
    if not FORCE and os.path.exists(path) and os.path.getsize(path) > 0:
        return True
    async with sem:
        for attempt in range(4):
            try:
                tmp = path + ".part"
                await edge_tts.Communicate(text, VOICE, rate=RATE, pitch=PITCH).save(tmp)
                if os.path.getsize(tmp) == 0:
                    raise RuntimeError("빈 파일")
                os.replace(tmp, path)
                return True
            except Exception as e:  # 네트워크 오류 등은 잠시 쉬었다 다시
                print(f"재시도 {attempt + 1}: {path} ({e})", file=sys.stderr)
                await asyncio.sleep(2 * (attempt + 1))
    return False


async def main():
    data = json.load(open("tools/lines.json", encoding="utf-8"))
    os.makedirs(OUT, exist_ok=True)
    todo = list(jobs(data))
    sem = asyncio.Semaphore(6)
    results = await asyncio.gather(*(make(p, t, sem) for p, t in todo))
    failed = [p for (p, _), ok in zip(todo, results) if not ok]
    print(f"완료 {len(todo) - len(failed)} / {len(todo)}")
    if failed:
        print("실패:", *failed, sep="\n  ", file=sys.stderr)
        sys.exit(1)
    manifest = {"v": VERSION, "voice": VOICE, "rate": RATE, "pitch": PITCH, "count": len(todo)}
    with open(f"{OUT}/manifest.json", "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False)


if __name__ == "__main__":
    asyncio.run(main())
