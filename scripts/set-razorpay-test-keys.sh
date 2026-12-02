#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -s "$HOME/.nvm/nvm.sh" ]; then
  . "$HOME/.nvm/nvm.sh"
  nvm use >/dev/null
fi

echo "Typing is hidden. Paste each value once, then press Enter."
read -rsp "Razorpay test Key Id (rzp_test_…): " KEY_ID; echo " (${#KEY_ID} characters)"
read -rsp "Razorpay test Key Secret: " KEY_SECRET; echo " (${#KEY_SECRET} characters)"

case "$KEY_ID" in
  rzp_test_*) ;;
  *) echo "That Key Id doesn't start with rzp_test_. Only test keys go in this store." >&2; exit 1 ;;
esac
if [ "${KEY_ID#rzp_test_*rzp_}" != "$KEY_ID" ]; then
  echo "That Key Id has rzp_ in it twice, so it was probably pasted twice. Paste it once." >&2
  exit 1
fi
if ! printf '%s' "$KEY_ID" | grep -Eq '^rzp_test_[A-Za-z0-9]+$'; then
  echo "That Key Id has characters a Razorpay key doesn't have." >&2
  exit 1
fi
if [ -z "$KEY_SECRET" ]; then
  echo "The Key Secret is empty." >&2
  exit 1
fi

touch .dev.vars
grep -v -e '^RAZORPAY_KEY_ID=' -e '^RAZORPAY_KEY_SECRET=' .dev.vars > .dev.vars.tmp || true
printf 'RAZORPAY_KEY_ID="%s"\nRAZORPAY_KEY_SECRET="%s"\n' "$KEY_ID" "$KEY_SECRET" >> .dev.vars.tmp
mv .dev.vars.tmp .dev.vars
chmod 600 .dev.vars
echo "Saved to .dev.vars for localhost."

if [ "${1:-}" = "--local-only" ]; then
  exit 0
fi

npx cf workers secrets update RAZORPAY_KEY_ID --worker nimbu-mirchi --type secret_text --text "$KEY_ID" >/dev/null
npx cf workers secrets update RAZORPAY_KEY_SECRET --worker nimbu-mirchi --type secret_text --text "$KEY_SECRET" >/dev/null
echo "Set on the live Worker. Open https://nimbu-mirchi.aditya-nawal.workers.dev/checkout to check the pay tab is on."
