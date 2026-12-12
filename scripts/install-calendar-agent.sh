#!/usr/bin/env bash
# Install a macOS launchd agent that runs `pnpm push:calendar` every 6 hours.
# Why off-Cloudflare: the FairEconomy feed rate-limits Cloudflare's shared egress (429),
# and it only shows the current week, so a missed week of consensus is lost for good.
# launchd runs a missed calendar slot when the Mac wakes. Logs: ~/Library/Logs/meridian-push-calendar.log
# Uninstall: launchctl bootout gui/$(id -u)/com.meridian.push-calendar && rm ~/Library/LaunchAgents/com.meridian.push-calendar.plist
set -euo pipefail

LABEL=com.meridian.push-calendar
REPO="$(cd "$(dirname "$0")/.." && pwd)"
PNPM="$(command -v pnpm)"
NODE_DIR="$(dirname "$(command -v node)")"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/meridian-push-calendar.log"

[ -f "$REPO/.env" ] || { echo "missing $REPO/.env (needs MERIDIAN_URL, MERIDIAN_ADMIN_TOKEN)"; exit 1; }

intervals=""
for h in 0 6 12 18; do
  intervals+="<dict><key>Hour</key><integer>$h</integer><key>Minute</key><integer>20</integer></dict>"
done

cat >"$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>$PNPM</string><string>push:calendar</string></array>
  <key>WorkingDirectory</key><string>$REPO</string>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>$NODE_DIR:/usr/bin:/bin</string></dict>
  <key>StartCalendarInterval</key>
  <array>$intervals</array>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
EOF

plutil -lint "$PLIST"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "installed $LABEL (00:20, 06:20, 12:20, 18:20 local); log: $LOG"
