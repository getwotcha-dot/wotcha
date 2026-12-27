#!/bin/bash
cd /home/claude/wotcha; ./test/db.sh
for f in /tmp/wotcha-mock.pid /tmp/wotcha-fn.pid; do [ -f $f ] && kill $(cat $f) 2>/dev/null; done; sleep .4
nohup node test/server.mjs >/tmp/wotcha-mock.log 2>&1 & echo $! >/tmp/wotcha-mock.pid
SUPABASE_URL=http://127.0.0.1:8124 SUPABASE_SECRET_KEYS='{"default":"sb_secret_test"}' DENO_NO_UPDATE_CHECK=1 DENO_SERVE_ADDRESS=tcp:127.0.0.1:8765 nohup ./node_modules/.bin/deno run -A supabase/functions/account/index.ts >/tmp/wotcha-fn.log 2>&1 & echo $! >/tmp/wotcha-fn.pid
for i in $(seq 60); do curl -s -o /dev/null -X OPTIONS http://127.0.0.1:8765/ && break; sleep .5; done; echo up
