#!/bin/sh
# Runs PHP and nginx together and ends when either of them ends.
if [ -z "$CSR_PASSWORD" ] && [ -z "$CSR_PASSWORD_HASH" ]; then
    echo "Set CSR_PASSWORD to your own password (12 characters or more), for example: docker run -e CSR_PASSWORD=..."
elif [ -n "$CSR_PASSWORD" ] && [ "${#CSR_PASSWORD}" -lt 12 ]; then
    echo "CSR_PASSWORD is too short, use at least 12 characters."
fi
if [ "$(id -u)" = 0 ]; then
    echo "The recorder does not run as root. Leave out --user and give the data folder to user 1000: chown 1000:1000 FOLDER"
    exit 1
fi
[ -w "$CSR_DATA_DIR" ] || echo "Cannot write to $CSR_DATA_DIR as user $(id -u). Give the folder to this user, or start the container with --user."

trap 'exit 0' TERM INT
rm -f /tmp/php.sock
php-fpm84 &
php=$!
# If PHP cannot start, the container must end and not stay up with an error page.
i=0
until [ -S /tmp/php.sock ]; do
    i=$((i + 1))
    [ $i -gt 100 ] && { echo "PHP did not start."; exit 1; }
    sleep 0.1
done
nginx -e stderr -g 'daemon off;' &
nginx=$!
stopping=
trap 'stopping=1; kill -QUIT $nginx $php' TERM INT
wait -n
[ -n "$stopping" ] && { wait; exit 0; }
kill $php $nginx 2>/dev/null
exit 1
