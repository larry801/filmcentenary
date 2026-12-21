#!/bin/sh
# hkvps runs Docker with bridge networking and iptables disabled, so every
# service is on `network_mode: host` and the app listens on :3000 directly.
# Caddy reaches it on loopback; this rule keeps the outside world off :3000 so
# traffic cannot bypass TLS. Install as an OpenRC boot hook:
#
#   cp deploy/host/guard-3000.sh /etc/local.d/guard-3000.start
#   chmod +x /etc/local.d/guard-3000.start
#
# The `! -i lo` guard is what lets Caddy keep talking to the app. Docker with
# `"iptables": false` creates no DOCKER chains, so INPUT is enough.
set -eu

iptables -C INPUT -p tcp --dport 3000 ! -i lo -j DROP 2>/dev/null ||
    iptables -A INPUT -p tcp --dport 3000 ! -i lo -j DROP
ip6tables -C INPUT -p tcp --dport 3000 ! -i lo -j DROP 2>/dev/null ||
    ip6tables -A INPUT -p tcp --dport 3000 ! -i lo -j DROP
