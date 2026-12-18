#!/usr/bin/env bash
# Alternate A/B client bench runs. ab.sh <out.jsonl> <runs> <labelA> <distA> <labelB> <distB> [extra args]
out=$1; runs=$2; la=$3; da=$4; lb=$5; db=$6; shift 6
cd "$(dirname "$0")"
for i in $(seq 1 "$runs"); do
  for pair in "$la|$da" "$lb|$db"; do
    l=${pair%%|*}; d=${pair#*|}
    node client-bench.mjs --root C:/lcw/chat-speed --label "$l" --dist "$d" --home C:/lcw/chat-speed-home --headed --out "$out" "$@" > /dev/null 2>> "$out.err" || echo "run $l $i failed" >> "$out.err"
  done
done
