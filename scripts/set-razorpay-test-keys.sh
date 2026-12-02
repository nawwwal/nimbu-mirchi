#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -s "$HOME/.nvm/nvm.sh" ]; then
  . "$HOME/.nvm/nvm.sh"
  nvm use >/dev/null
fi

read -rsp "Razorpay test Key Id (rzp_test_…): " KEY_ID; echo
read -rsp "Razorpay test Key Secret: " KEY_SECRET; echo

case "$KEY_ID" in
  rzp_test_*) ;;
  *) echo "That Key Id doesn't start with rzp_test_. Only test keys go in this store." >&2; exit 1 ;;
esac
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
