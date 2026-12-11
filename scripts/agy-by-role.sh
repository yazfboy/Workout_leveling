#!/usr/bin/env bash
set -euo pipefail

# The orchestrator probes the executable before assigning an agent identity.
if [[ $# -eq 1 && ( $1 == --version || $1 == --help ) ]]; then
  exec agy "$@"
fi

name=${MULTIAGENTS_NAME:-}
role=${MULTIAGENTS_ROLE:-}

case "${name,,}" in
  reviewer) model=gemini-4-neon-high ;;
  coder) model=gemini-4-neon-medium ;;
  qa) model=gemini-4-hydrogen-medium ;;
  *)
    case "${role,,}" in
      reviewer|"code reviewer") model=gemini-4-neon-high ;;
      coder|"software engineer") model=gemini-4-neon-medium ;;
      qa|"qa engineer") model=gemini-4-hydrogen-medium ;;
      *)
        printf 'Workout Leveling: no agy model configured for agent %q (role %q).\n' "$name" "$role" >&2
        exit 2
        ;;
    esac
    ;;
esac

# Replace a legacy global model argument while preserving MCP transport flags.
agy_args=()
while (($#)); do
  case "$1" in
    --model)
      if (( $# < 2 )) || [[ $2 == --* ]]; then
        printf 'Workout Leveling: missing value for --model.\n' >&2
        exit 2
      fi
      shift 2
      ;;
    --model=*) shift ;;
    --) agy_args+=("$@"); break ;;
    *) agy_args+=("$1"); shift ;;
  esac
done

unset MULTIAGENTS_ANTIGRAVITY_MODEL
exec agy --model "$model" "${agy_args[@]}"
