#!/bin/sh
# Applies any new database migrations, then starts the server (or runs the given command).
set -e
./node_modules/.bin/prisma migrate deploy
exec "$@"
