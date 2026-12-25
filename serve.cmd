@echo off
cd /d "%~dp0"
echo Open http://127.0.0.1:8790/baisha-jiaxu-green-designer.html
python -m http.server 8790 --bind 127.0.0.1
