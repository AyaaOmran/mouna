#!/usr/bin/env bash
set -eu

migration_dir="project/src/database/migrations"
failures=0

for file in "$migration_dir"/*.ts; do
  [ -f "$file" ] || continue
  basename="$(basename "$file")"

  if printf '%s' "$basename" | grep -Eq '^([0-9]+)-(.+)\.ts$'; then
    timestamp="$(printf '%s' "$basename" | sed -E 's/^([0-9]+)-(.+)\.ts$/\1/')"
    descriptor="$(printf '%s' "$basename" | sed -E 's/^([0-9]+)-(.+)\.ts$/\2/')"
    class_name="$(sed -nE 's/^export class ([A-Za-z_$][A-Za-z0-9_$]*).*/\1/p' "$file" | head -n 1)"

    if [ -z "$class_name" ]; then
      echo "Migration $file has no export class name" >&2
      failures=$((failures + 1))
    elif [ "$class_name" != "${descriptor}${timestamp}" ]; then
      echo "Migration $file class name must be ${descriptor}${timestamp}; found $class_name" >&2
      failures=$((failures + 1))
    fi
  else
    echo "Invalid migration filename $file: expected <timestamp>-<Name>.ts" >&2
    failures=$((failures + 1))
  fi
done

duplicate_timestamps="$(for file in "$migration_dir"/*.ts; do
  [ -f "$file" ] || continue
  basename="$(basename "$file")"
  printf '%s' "$basename" | sed -nE 's/^([0-9]+)-.*\.ts$/\1/p'
done | sort | uniq -d)"
if [ -n "$duplicate_timestamps" ]; then
  for timestamp in $duplicate_timestamps; do
    echo "Duplicate migration timestamp $timestamp" >&2
    failures=$((failures + 1))
  done
fi

duplicate_classes="$(for file in "$migration_dir"/*.ts; do
  [ -f "$file" ] || continue
  sed -nE 's/^export class ([A-Za-z_$][A-Za-z0-9_$]*).*/\1/p' "$file"
done | sort | uniq -d)"
if [ -n "$duplicate_classes" ]; then
  for class_name in $duplicate_classes; do
    echo "Duplicate migration class name $class_name" >&2
    failures=$((failures + 1))
  done
fi

if [ "${GITHUB_EVENT_NAME:-}" = "pull_request" ]; then
  base_ref="${GITHUB_BASE_REF:-}"
  if [ -z "$base_ref" ]; then
    echo "GITHUB_BASE_REF is required for pull_request migration immutability checks" >&2
    exit 1
  fi

  diff_output="$(git diff --name-status --diff-filter=MDR "origin/${base_ref}...HEAD" -- "$migration_dir/")"
  if [ -n "$diff_output" ]; then
    echo "Migration immutability violation: files that exist on origin/$base_ref were modified, deleted, or renamed:" >&2
    printf '%s\n' "$diff_output" >&2
    failures=$((failures + 1))
  fi
fi

if [ "$failures" -gt 0 ]; then
  exit 1
fi

echo "Migration naming and immutability checks passed"
