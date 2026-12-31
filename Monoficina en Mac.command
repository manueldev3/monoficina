#!/bin/bash
# Doble clic para instalar y abrir Monoficina.
clear
exec /bin/bash "$(cd "$(dirname "$0")" && pwd)/instalador/unix.sh"
