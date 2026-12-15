#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
for ca in goodca wrongca; do
 openssl req -x509 -newkey rsa:2048 -days 1 -nodes -keyout "$tmp/$ca.key" -out "$tmp/$ca.pem" -subj "/CN=Isolated MCP $ca" 2>/dev/null
done
for peer in valid wrongsan; do
 openssl req -new -newkey rsa:2048 -nodes -keyout "$tmp/$peer.key" -out "$tmp/$peer.csr" -subj '/CN=Owned MCP fixture' 2>/dev/null
 case "$peer" in valid) san='IP:127.0.0.1';; wrongsan) san='DNS:wrong.fixture.invalid';; esac
 printf 'subjectAltName=%s\n' "$san" > "$tmp/$peer.cnf"
 openssl x509 -req -in "$tmp/$peer.csr" -CA "$tmp/goodca.pem" -CAkey "$tmp/goodca.key" -CAcreateserial -out "$tmp/$peer.pem" -days 1 -extfile "$tmp/$peer.cnf" 2>/dev/null
done
node proof.mjs "$tmp"
