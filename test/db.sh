#!/bin/bash
# fresh local database on port 5544
set -e
D=/tmp/wotcha-pg; B=/usr/lib/postgresql/16/bin; H=/home/claude/wotcha
if [ ! -d $D ]; then mkdir -p $D && chown postgres $D && su postgres -c "$B/initdb -D $D -A trust -U postgres >/dev/null"; fi
su postgres -c "$B/pg_isready -q -p 5544 -h 127.0.0.1" || su postgres -c "$B/pg_ctl -D $D -o '-p 5544 -c listen_addresses=127.0.0.1 -c unix_socket_directories=/tmp' -l /tmp/wotcha-pg.log -w start >/dev/null"
P="psql -h 127.0.0.1 -p 5544 -U postgres -v ON_ERROR_STOP=1 -q"
$P -c "drop database if exists wotcha with (force)" -c "create database wotcha"
$P -d wotcha -f $H/test/stub.sql
for f in $H/supabase/migrations/*.sql; do $P -d wotcha -1 -f $f; done
echo database ready
