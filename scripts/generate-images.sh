#!/usr/bin/env bash
# Generates catalogue imagery from scripts/image-prompts.json via Gemini (media-tools generate.py, flash tier).
# Usage: GEMINI_API_KEY=... MEDIA_TOOLS_GENERATE=/path/to/generate.py scripts/generate-images.sh [key-prefix-or-key ...]
# Keys look like "products/kansa-thali-set"; output goes to public/images/<key>.webp at 1600px wide. Existing files are skipped.
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROMPTS="$ROOT/scripts/image-prompts.json"
OUT="$ROOT/public/images"
: "${GEMINI_API_KEY:?Set GEMINI_API_KEY}"
: "${MEDIA_TOOLS_GENERATE:?Set MEDIA_TOOLS_GENERATE to the media-tools scripts/generate.py path}"
PYTHON="${PYTHON:-python3}"
export ROOT PROMPTS OUT GEMINI_API_KEY MEDIA_TOOLS_GENERATE PYTHON

gen_one() {
  key="$1"
  dest="$OUT/$key.webp"
  [ -s "$dest" ] && { echo "skip  $key"; return 0; }
  mkdir -p "$(dirname "$dest")"
  prompt=$(jq -r --arg k "$key" '.[$k]' "$PROMPTS")
  ratio="4:3"; [ "$key" = "hero/home" ] && ratio="16:9"
  size="1600 0"; [ "$key" = "hero/home" ] && size="1600 900"
  tmp="$dest.tmp.png"
  for attempt in 1 2 3; do
    if "$PYTHON" "$MEDIA_TOOLS_GENERATE" --prompt "$prompt" --tier flash --aspect-ratio "$ratio" --size 2K --output "$tmp" >/dev/null 2>&1 \
      && cwebp -quiet -q 82 -resize $size "$tmp" -o "$dest"; then
      rm -f "$tmp"; echo "ok    $key"; return 0
    fi
    echo "retry $key (attempt $attempt)" >&2
    rm -f "$tmp" "$dest"
    sleep 4
  done
  echo "FAIL  $key" >&2; return 1
}
export -f gen_one

if [ $# -gt 0 ]; then
  keys=$(jq -r 'keys[]' "$PROMPTS" | grep -E "^($(IFS='|'; echo "$*"))" || true)
else
  keys=$(jq -r 'keys[]' "$PROMPTS")
fi
echo "$keys" | xargs -P 4 -I{} bash -c 'gen_one "$@"' _ {}
