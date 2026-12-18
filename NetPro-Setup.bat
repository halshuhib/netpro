@echo off
setlocal
title NetPro Setup
echo ============================================================
echo  NetPro one-time setup (free, current user only, no admin)
echo  Installs the local agent and registers the netpro:// button.
echo  After this, the NetPro page button starts the agent for you.
echo ============================================================
set "DEST=%LOCALAPPDATA%\NetPro\agent"
if not exist "%DEST%" mkdir "%DEST%"
py -3 --version >nul 2>nul
if not errorlevel 1 goto have_py
python --version >nul 2>nul
if not errorlevel 1 goto have_python
echo [ERROR] Python 3 was not found on this PC.
echo Install Python 3 from python.org, tick "Add python.exe to PATH", then run this setup again.
goto end
:have_py
set "PY=py -3"
goto install
:have_python
set "PY=python"
goto install
:install
echo Installing NetPro agent to %DEST% ...
> "%DEST%\netpro_agent.py.b64" echo IyEvdXNyL2Jpbi9lbnYgcHl0aG9uMwoiIiJOZXRQcm8gbG9jYWwgYWdlbnQgdjIuMS4wIC0gc3Rk
>> "%DEST%\netpro_agent.py.b64" echo bGliIG9ubHksIGJpbmRzIDEyNy4wLjAuMS4KClNlY3VyaXR5IG1vZGVsOgotIE9uZS10aW1lIHBh
>> "%DEST%\netpro_agent.py.b64" echo aXJpbmcgY29kZSAoNSBtaW4pIHByaW50ZWQgaW4gdGhpcyB3aW5kb3cgLT4gc2Vzc2lvbiB0b2tl
>> "%DEST%\netpro_agent.py.b64" echo bi4KLSBBdXRvLXBhaXJpbmc6IHRoZSBwYWdlIG1pbnRzIGEgc2hvcnQtbGl2ZWQgbm9uY2UsIHBh
>> "%DEST%\netpro_agent.py.b64" echo c3NlcyBpdCBvbmx5IHRocm91Z2gKICB0aGUgbG9jYWwgbmV0cHJvOi8vIHByb3RvY29sIGhhbmRs
>> "%DEST%\netpro_agent.py.b64" echo ZXIsIHRoZW4gcmVkZWVtcyBpdCBvbmNlIGZyb20gYW4KICBhbGxvd2VkIG9yaWdpbi4gVGhlIG5v
>> "%DEST%\netpro_agent.py.b64" echo bmNlIGlzIG5ldmVyIGEgbW9kZW0gcGFzc3dvcmQgYW5kIGRpZXMgaW4gMiBtaW4uCi0gQ09SUyBy
>> "%DEST%\netpro_agent.py.b64" echo ZXN0cmljdGVkIHRvIHRoZSBOZXRQcm8gUGFnZXMgb3JpZ2luIGFuZCBsb2NhbGhvc3QgcGFnZXMu
>> "%DEST%\netpro_agent.py.b64" echo Ci0gTW9kZW0gcGFzc3dvcmQgbGl2ZXMgb25seSBpbiB0aGlzIHByb2Nlc3MgbWVtb3J5OyBkaXNj
>> "%DEST%\netpro_agent.py.b64" echo b25uZWN0IHdpcGVzIGl0LgotIFdyaXRlIGFjdGlvbnMgcmV0dXJuIDQwOSB1bnRpbCBhIG1vZGVt
>> "%DEST%\netpro_agent.py.b64" echo IGNhcGFiaWxpdHkgaXMgcHJvdmVuIGxpdmUuCi0gTm8gZGV2aWNlIGJsb2NraW5nIGV4aXN0cyBp
>> "%DEST%\netpro_agent.py.b64" echo biB0aGlzIHByb2R1Y3QuCiIiIgppbXBvcnQgYXJncGFyc2UsIGpzb24sIG9zLCByZSwgc2VjcmV0
>> "%DEST%\netpro_agent.py.b64" echo cywgc29ja2V0LCBzdWJwcm9jZXNzLCBzeXMsIHRocmVhZGluZywgdGltZSwgd2ViYnJvd3Nlcgpm
>> "%DEST%\netpro_agent.py.b64" echo cm9tIGh0dHAuc2VydmVyIGltcG9ydCBCYXNlSFRUUFJlcXVlc3RIYW5kbGVyLCBUaHJlYWRpbmdI
>> "%DEST%\netpro_agent.py.b64" echo VFRQU2VydmVyCmZyb20gdXJsbGliLnBhcnNlIGltcG9ydCB1cmxwYXJzZSwgcGFyc2VfcXMKClZF
>> "%DEST%\netpro_agent.py.b64" echo UlNJT04gPSAiMi4xLjAiCk5PTkNFX1JFID0gcmUuY29tcGlsZShyIl5bQS1aYS16MC05X1wtXXsx
>> "%DEST%\netpro_agent.py.b64" echo Niw2NH0kIikKQUxMT1dFRF9PUklHSU5TID0geyJodHRwczovL2hhbHNodWhpYi5naXRodWIuaW8i
>> "%DEST%\netpro_agent.py.b64" echo fQpMT0NBTF9PUklHSU4gPSByZS5jb21waWxlKHIiXmh0dHA6Ly8oMTI3XC4wXC4wXC4xfGxvY2Fs
>> "%DEST%\netpro_agent.py.b64" echo aG9zdCkoOlxkKyk/JCIpCkhPU1RfUkUgPSByZS5jb21waWxlKHIiXltBLVphLXowLTkuXC1dezEs
>> "%DEST%\netpro_agent.py.b64" echo MjUzfSQiKQpJUF9SRSA9IHJlLmNvbXBpbGUociJeXGR7MSwzfShcLlxkezEsM30pezN9JCIpCgpj
>> "%DEST%\netpro_agent.py.b64" echo bGFzcyBTdGF0ZToKICAgIGRlZiBfX2luaXRfXyhzZWxmKToKICAgICAgICBzZWxmLmxvY2sgPSB0
>> "%DEST%\netpro_agent.py.b64" echo aHJlYWRpbmcuTG9jaygpCiAgICAgICAgc2VsZi5wYWlyX2NvZGUgPSBOb25lCiAgICAgICAgc2Vs
>> "%DEST%\netpro_agent.py.b64" echo Zi5wYWlyX2V4cGlyZXMgPSAwCiAgICAgICAgc2VsZi50b2tlbiA9IE5vbmUKICAgICAgICBzZWxm
>> "%DEST%\netpro_agent.py.b64" echo Lm1vZGVtID0gTm9uZSAgICAgICAgICAjIHthZGRyZXNzLCB1c2VybmFtZSwgcGFzc3dvcmR9IG1l
>> "%DEST%\netpro_agent.py.b64" echo bW9yeSBvbmx5CiAgICAgICAgc2VsZi5wb3J0ID0gTm9uZQogICAgICAgIHNlbGYuYXV0b3BhaXJf
>> "%DEST%\netpro_agent.py.b64" echo bm9uY2UgPSBOb25lCiAgICAgICAgc2VsZi5hdXRvcGFpcl9leHBpcmVzID0gMAogICAgZGVmIG5l
>> "%DEST%\netpro_agent.py.b64" echo d19wYWlyX2NvZGUoc2VsZik6CiAgICAgICAgd2l0aCBzZWxmLmxvY2s6CiAgICAgICAgICAgIHNl
>> "%DEST%\netpro_agent.py.b64" echo bGYucGFpcl9jb2RlID0gIiUwNmQiICUgc2VjcmV0cy5yYW5kYmVsb3coMTAwMDAwMCkKICAgICAg
>> "%DEST%\netpro_agent.py.b64" echo ICAgICAgc2VsZi5wYWlyX2V4cGlyZXMgPSB0aW1lLnRpbWUoKSArIDMwMAogICAgICAgICAgICBy
>> "%DEST%\netpro_agent.py.b64" echo ZXR1cm4gc2VsZi5wYWlyX2NvZGUKICAgIGRlZiBwYWlyKHNlbGYsIGNvZGUpOgogICAgICAgIHdp
>> "%DEST%\netpro_agent.py.b64" echo dGggc2VsZi5sb2NrOgogICAgICAgICAgICBpZiBub3Qgc2VsZi5wYWlyX2NvZGUgb3IgdGltZS50
>> "%DEST%\netpro_agent.py.b64" echo aW1lKCkgPiBzZWxmLnBhaXJfZXhwaXJlczoKICAgICAgICAgICAgICAgIHJldHVybiBOb25lLCAi
>> "%DEST%\netpro_agent.py.b64" echo 2KfZhtiq2YfYqiDYtdmE2KfYrdmK2Kkg2LHZhdiyINin2YTYp9mC2KrYsdin2YbYmyDYo9i52K8g
>> "%DEST%\netpro_agent.py.b64" echo 2KrYtNi62YrZhCDYp9mE2YjYs9mK2Lcg2YTYsdmF2LIg2KzYr9mK2K8uIgogICAgICAgICAgICBp
>> "%DEST%\netpro_agent.py.b64" echo ZiBub3Qgc2VjcmV0cy5jb21wYXJlX2RpZ2VzdChzdHIoY29kZSBvciAiIiksIHNlbGYucGFpcl9j
>> "%DEST%\netpro_agent.py.b64" echo b2RlKToKICAgICAgICAgICAgICAgIHJldHVybiBOb25lLCAi2LHZhdiyINin2YTYp9mC2KrYsdin
>> "%DEST%\netpro_agent.py.b64" echo 2YYg2LrZitixINi12K3ZititLiIKICAgICAgICAgICAgc2VsZi5wYWlyX2NvZGUgPSBOb25lICAj
>> "%DEST%\netpro_agent.py.b64" echo IG9uZS10aW1lCiAgICAgICAgICAgIHNlbGYudG9rZW4gPSBzZWNyZXRzLnRva2VuX3VybHNhZmUo
>> "%DEST%\netpro_agent.py.b64" echo MjQpCiAgICAgICAgICAgIHJldHVybiBzZWxmLnRva2VuLCBOb25lCiAgICBkZWYgYXJtX2F1dG9w
>> "%DEST%\netpro_agent.py.b64" echo YWlyKHNlbGYsIG5vbmNlKToKICAgICAgICBpZiBub3QgTk9OQ0VfUkUubWF0Y2goc3RyKG5vbmNl
>> "%DEST%\netpro_agent.py.b64" echo IG9yICIiKSk6CiAgICAgICAgICAgIHJldHVybiBGYWxzZQogICAgICAgIHdpdGggc2VsZi5sb2Nr
>> "%DEST%\netpro_agent.py.b64" echo OgogICAgICAgICAgICBzZWxmLmF1dG9wYWlyX25vbmNlID0gc3RyKG5vbmNlKQogICAgICAgICAg
>> "%DEST%\netpro_agent.py.b64" echo ICBzZWxmLmF1dG9wYWlyX2V4cGlyZXMgPSB0aW1lLnRpbWUoKSArIDEyMAogICAgICAgIHJldHVy
>> "%DEST%\netpro_agent.py.b64" echo biBUcnVlCiAgICBkZWYgYXV0b3BhaXIoc2VsZiwgbm9uY2UpOgogICAgICAgIHdpdGggc2VsZi5s
>> "%DEST%\netpro_agent.py.b64" echo b2NrOgogICAgICAgICAgICBpZiBub3Qgc2VsZi5hdXRvcGFpcl9ub25jZSBvciB0aW1lLnRpbWUo
>> "%DEST%\netpro_agent.py.b64" echo KSA+IHNlbGYuYXV0b3BhaXJfZXhwaXJlczoKICAgICAgICAgICAgICAgIHNlbGYuYXV0b3BhaXJf
>> "%DEST%\netpro_agent.py.b64" echo bm9uY2UgPSBOb25lCiAgICAgICAgICAgICAgICByZXR1cm4gTm9uZSwgItin2YbYqtmH2Kog2YXZ
>> "%DEST%\netpro_agent.py.b64" echo h9mE2Kkg2KfZhNin2YLYqtix2KfZhiDYp9mE2KrZhNmC2KfYptmK2Jsg2KfYtti62Lcg2LLYsSDY
>> "%DEST%\netpro_agent.py.b64" echo p9mE2KrYtNi62YrZhCDZhdis2K/Yr9mL2KcuIgogICAgICAgICAgICBpZiBub3Qgc2VjcmV0cy5j
>> "%DEST%\netpro_agent.py.b64" echo b21wYXJlX2RpZ2VzdChzdHIobm9uY2Ugb3IgIiIpLCBzZWxmLmF1dG9wYWlyX25vbmNlKToKICAg
>> "%DEST%\netpro_agent.py.b64" echo ICAgICAgICAgICAgIHJldHVybiBOb25lLCAi2LHZhdiyINin2YTYp9mC2KrYsdin2YYg2KfZhNiq
>> "%DEST%\netpro_agent.py.b64" echo 2YTZgtin2KbZiiDYutmK2LEg2YXYt9in2KjZgi4iCiAgICAgICAgICAgIHNlbGYuYXV0b3BhaXJf
>> "%DEST%\netpro_agent.py.b64" echo bm9uY2UgPSBOb25lICAjIG9uZS10aW1lCiAgICAgICAgICAgIHNlbGYudG9rZW4gPSBzZWNyZXRz
>> "%DEST%\netpro_agent.py.b64" echo LnRva2VuX3VybHNhZmUoMjQpCiAgICAgICAgICAgIHJldHVybiBzZWxmLnRva2VuLCBOb25lCiAg
>> "%DEST%\netpro_agent.py.b64" echo ICBkZWYgYXV0aGVkKHNlbGYsIHRva2VuKToKICAgICAgICByZXR1cm4gYm9vbChzZWxmLnRva2Vu
>> "%DEST%\netpro_agent.py.b64" echo IGFuZCB0b2tlbiBhbmQgc2VjcmV0cy5jb21wYXJlX2RpZ2VzdChzdHIodG9rZW4pLCBzZWxmLnRv
>> "%DEST%\netpro_agent.py.b64" echo a2VuKSkKICAgIGRlZiB3aXBlX21vZGVtKHNlbGYpOgogICAgICAgIHdpdGggc2VsZi5sb2NrOgog
>> "%DEST%\netpro_agent.py.b64" echo ICAgICAgICAgICBzZWxmLm1vZGVtID0gTm9uZQoKU1RBVEUgPSBTdGF0ZSgpClJPT1QgPSBvcy5w
>> "%DEST%\netpro_agent.py.b64" echo YXRoLmRpcm5hbWUob3MucGF0aC5kaXJuYW1lKG9zLnBhdGguYWJzcGF0aChfX2ZpbGVfXykpKQpM
>> "%DEST%\netpro_agent.py.b64" echo T0dfUEFUSCA9IG9zLnBhdGguam9pbihST09ULCAibmV0cHJvLWRpYWdub3N0aWMubG9nIikKCmRl
>> "%DEST%\netpro_agent.py.b64" echo ZiBsb2cobXNnKToKICAgIHRyeToKICAgICAgICB3aXRoIG9wZW4oTE9HX1BBVEgsICJhIiwgZW5j
>> "%DEST%\netpro_agent.py.b64" echo b2Rpbmc9InV0Zi04IikgYXMgZjoKICAgICAgICAgICAgZi53cml0ZSgiJXMgJXNcbiIgJSAodGlt
>> "%DEST%\netpro_agent.py.b64" echo ZS5zdHJmdGltZSgiJVktJW0tJWQgJUg6JU06JVMiKSwgbXNnKSkKICAgIGV4Y2VwdCBPU0Vycm9y
>> "%DEST%\netpro_agent.py.b64" echo OgogICAgICAgIHBhc3MKCmRlZiBwYXJzZV9hcnAodGV4dCk6CiAgICBkZXZpY2VzID0gW10KICAg
>> "%DEST%\netpro_agent.py.b64" echo IGZvciBsaW5lIGluIHRleHQuc3BsaXRsaW5lcygpOgogICAgICAgIG0gPSByZS5zZWFyY2gociIo
>> "%DEST%\netpro_agent.py.b64" echo XGQrXC5cZCtcLlxkK1wuXGQrKVxzKyhbMC05YS1mQS1GXXsyfSg/OlstOl1bMC05YS1mQS1GXXsy
>> "%DEST%\netpro_agent.py.b64" echo fSl7NX0pIiwgbGluZSkKICAgICAgICBpZiBtIGFuZCBub3QgbS5ncm91cCgxKS5lbmRzd2l0aCgi
>> "%DEST%\netpro_agent.py.b64" echo LjI1NSIpOgogICAgICAgICAgICBkZXZpY2VzLmFwcGVuZCh7ImlwIjogbS5ncm91cCgxKSwgIm1h
>> "%DEST%\netpro_agent.py.b64" echo YyI6IG0uZ3JvdXAoMikucmVwbGFjZSgiLSIsICI6IikudXBwZXIoKSwgIm5hbWUiOiAiLS0ifSkK
>> "%DEST%\netpro_agent.py.b64" echo ICAgIHJldHVybiBkZXZpY2VzCgpkZWYgcnVuX3BpbmcoaG9zdCk6CiAgICBpZiBub3QgSE9TVF9S
>> "%DEST%\netpro_agent.py.b64" echo RS5tYXRjaChob3N0IG9yICIiKToKICAgICAgICByZXR1cm4gTm9uZSwgIti52YbZiNin2YYg2LrZ
>> "%DEST%\netpro_agent.py.b64" echo itixINi12KfZhNitINmE2YTYqNmG2YIuIgogICAgZmxhZyA9ICItbiIgaWYgb3MubmFtZSA9PSAi
>> "%DEST%\netpro_agent.py.b64" echo bnQiIGVsc2UgIi1jIgogICAgdHJ5OgogICAgICAgIG91dCA9IHN1YnByb2Nlc3MucnVuKFsicGlu
>> "%DEST%\netpro_agent.py.b64" echo ZyIsIGZsYWcsICIzIiwgaG9zdF0sIGNhcHR1cmVfb3V0cHV0PVRydWUsIHRleHQ9VHJ1ZSwgdGlt
>> "%DEST%\netpro_agent.py.b64" echo ZW91dD0xNSkKICAgIGV4Y2VwdCAoT1NFcnJvciwgc3VicHJvY2Vzcy5UaW1lb3V0RXhwaXJlZCk6
>> "%DEST%\netpro_agent.py.b64" echo CiAgICAgICAgcmV0dXJuIE5vbmUsICLYqti52LDYsSDYqtmG2YHZitiwINin2YTYqNmG2YIuIgog
>> "%DEST%\netpro_agent.py.b64" echo ICAgdGltZXMgPSBbZmxvYXQoeCkgZm9yIHggaW4gcmUuZmluZGFsbChyInRpbWVbPTxdKFtcZC5d
>> "%DEST%\netpro_agent.py.b64" echo KylccyptcyIsIG91dC5zdGRvdXQpXQogICAgaWYgbm90IHRpbWVzOgogICAgICAgIHJldHVybiBO
>> "%DEST%\netpro_agent.py.b64" echo b25lLCAi2YTYpyDYsdivINmF2YYg2KfZhNi52YbZiNin2YYuIgogICAgcmV0dXJuIHJvdW5kKHN1
>> "%DEST%\netpro_agent.py.b64" echo bSh0aW1lcykgLyBsZW4odGltZXMpLCAxKSwgTm9uZQoKZGVmIHByb2JlX21vZGVtKGFkZHJlc3Mp
>> "%DEST%\netpro_agent.py.b64" echo OgogICAgaWYgbm90IElQX1JFLm1hdGNoKGFkZHJlc3Mgb3IgIiIpOgogICAgICAgIHJldHVybiBO
>> "%DEST%\netpro_agent.py.b64" echo b25lLCAi2LnZhtmI2KfZhiDZhdmI2K/ZhSDYutmK2LEg2LXYp9mE2K0uIgogICAgcmVzdWx0ID0g
>> "%DEST%\netpro_agent.py.b64" echo eyJhZGRyZXNzIjogYWRkcmVzcywgInJlYWNoYWJsZSI6IEZhbHNlLCAicG9ydHMiOiBbXX0KICAg
>> "%DEST%\netpro_agent.py.b64" echo IGZvciBwb3J0IGluICg4MCwgNDQzKToKICAgICAgICB0cnk6CiAgICAgICAgICAgIHdpdGggc29j
>> "%DEST%\netpro_agent.py.b64" echo a2V0LmNyZWF0ZV9jb25uZWN0aW9uKChhZGRyZXNzLCBwb3J0KSwgdGltZW91dD0yKToKICAgICAg
>> "%DEST%\netpro_agent.py.b64" echo ICAgICAgICAgIHJlc3VsdFsicG9ydHMiXS5hcHBlbmQocG9ydCkKICAgICAgICBleGNlcHQgT1NF
>> "%DEST%\netpro_agent.py.b64" echo cnJvcjoKICAgICAgICAgICAgcGFzcwogICAgcmVzdWx0WyJyZWFjaGFibGUiXSA9IGJvb2wocmVz
>> "%DEST%\netpro_agent.py.b64" echo dWx0WyJwb3J0cyJdKQogICAgcmV0dXJuIHJlc3VsdCwgTm9uZQoKV1JJVEVfQUNUSU9OUyA9IHsi
>> "%DEST%\netpro_agent.py.b64" echo d2lmaS51cGRhdGUiLCAid2lmaS5zY2hlZHVsZSIsICJkbnMudXBkYXRlIiwgInFvcy51cGRhdGUi
>> "%DEST%\netpro_agent.py.b64" echo LCAibW9kZW0ucmVib290In0KCmNsYXNzIEhhbmRsZXIoQmFzZUhUVFBSZXF1ZXN0SGFuZGxlcik6
>> "%DEST%\netpro_agent.py.b64" echo CiAgICBzZXJ2ZXJfdmVyc2lvbiA9ICJOZXRQcm9BZ2VudC8iICsgVkVSU0lPTgogICAgZGVmIGxv
>> "%DEST%\netpro_agent.py.b64" echo Z19tZXNzYWdlKHNlbGYsICphKTogICMga2VlcCBjb25zb2xlIGNsZWFuLCBubyBzZWNyZXRzCiAg
>> "%DEST%\netpro_agent.py.b64" echo ICAgICAgcGFzcwogICAgZGVmIG9yaWdpbl9vayhzZWxmKToKICAgICAgICBvcmlnaW4gPSBzZWxm
>> "%DEST%\netpro_agent.py.b64" echo LmhlYWRlcnMuZ2V0KCJPcmlnaW4iLCAiIikKICAgICAgICByZXR1cm4gKG5vdCBvcmlnaW4pIG9y
>> "%DEST%\netpro_agent.py.b64" echo IG9yaWdpbiBpbiBBTExPV0VEX09SSUdJTlMgb3IgYm9vbChMT0NBTF9PUklHSU4ubWF0Y2gob3Jp
>> "%DEST%\netpro_agent.py.b64" echo Z2luKSkKICAgIGRlZiBzZW5kX2pzb24oc2VsZiwgY29kZSwgb2JqKToKICAgICAgICBib2R5ID0g
>> "%DEST%\netpro_agent.py.b64" echo anNvbi5kdW1wcyhvYmosIGVuc3VyZV9hc2NpaT1GYWxzZSkuZW5jb2RlKCJ1dGYtOCIpCiAgICAg
>> "%DEST%\netpro_agent.py.b64" echo ICAgc2VsZi5zZW5kX3Jlc3BvbnNlKGNvZGUpCiAgICAgICAgc2VsZi5zZW5kX2hlYWRlcigiQ29u
>> "%DEST%\netpro_agent.py.b64" echo dGVudC1UeXBlIiwgImFwcGxpY2F0aW9uL2pzb247IGNoYXJzZXQ9dXRmLTgiKQogICAgICAgIG9y
>> "%DEST%\netpro_agent.py.b64" echo aWdpbiA9IHNlbGYuaGVhZGVycy5nZXQoIk9yaWdpbiIsICIiKQogICAgICAgIGlmIG9yaWdpbiBh
>> "%DEST%\netpro_agent.py.b64" echo bmQgc2VsZi5vcmlnaW5fb2soKToKICAgICAgICAgICAgc2VsZi5zZW5kX2hlYWRlcigiQWNjZXNz
>> "%DEST%\netpro_agent.py.b64" echo LUNvbnRyb2wtQWxsb3ctT3JpZ2luIiwgb3JpZ2luKQogICAgICAgICAgICBzZWxmLnNlbmRfaGVh
>> "%DEST%\netpro_agent.py.b64" echo ZGVyKCJBY2Nlc3MtQ29udHJvbC1BbGxvdy1Qcml2YXRlLU5ldHdvcmsiLCAidHJ1ZSIpCiAgICAg
>> "%DEST%\netpro_agent.py.b64" echo ICAgICAgIHNlbGYuc2VuZF9oZWFkZXIoIlZhcnkiLCAiT3JpZ2luIikKICAgICAgICBzZWxmLnNl
>> "%DEST%\netpro_agent.py.b64" echo bmRfaGVhZGVyKCJDb250ZW50LUxlbmd0aCIsIHN0cihsZW4oYm9keSkpKQogICAgICAgIHNlbGYu
>> "%DEST%\netpro_agent.py.b64" echo ZW5kX2hlYWRlcnMoKQogICAgICAgIHNlbGYud2ZpbGUud3JpdGUoYm9keSkKICAgIGRlZiBkb19P
>> "%DEST%\netpro_agent.py.b64" echo UFRJT05TKHNlbGYpOgogICAgICAgIGlmIG5vdCBzZWxmLm9yaWdpbl9vaygpOgogICAgICAgICAg
>> "%DEST%\netpro_agent.py.b64" echo ICByZXR1cm4gc2VsZi5zZW5kX2pzb24oNDAzLCB7Im9rIjogRmFsc2UsICJlcnJvciI6ICLYo9i1
>> "%DEST%\netpro_agent.py.b64" echo 2YQg2LrZitixINmF2LPZhdmI2K0uIn0pCiAgICAgICAgc2VsZi5zZW5kX3Jlc3BvbnNlKDIwNCkK
>> "%DEST%\netpro_agent.py.b64" echo ICAgICAgICBvcmlnaW4gPSBzZWxmLmhlYWRlcnMuZ2V0KCJPcmlnaW4iLCAiIikKICAgICAgICBp
>> "%DEST%\netpro_agent.py.b64" echo ZiBvcmlnaW46CiAgICAgICAgICAgIHNlbGYuc2VuZF9oZWFkZXIoIkFjY2Vzcy1Db250cm9sLUFs
>> "%DEST%\netpro_agent.py.b64" echo bG93LU9yaWdpbiIsIG9yaWdpbikKICAgICAgICAgICAgc2VsZi5zZW5kX2hlYWRlcigiQWNjZXNz
>> "%DEST%\netpro_agent.py.b64" echo LUNvbnRyb2wtQWxsb3ctUHJpdmF0ZS1OZXR3b3JrIiwgInRydWUiKQogICAgICAgICAgICBzZWxm
>> "%DEST%\netpro_agent.py.b64" echo LnNlbmRfaGVhZGVyKCJBY2Nlc3MtQ29udHJvbC1BbGxvdy1NZXRob2RzIiwgIkdFVCwgUE9TVCwg
>> "%DEST%\netpro_agent.py.b64" echo T1BUSU9OUyIpCiAgICAgICAgICAgIHNlbGYuc2VuZF9oZWFkZXIoIkFjY2Vzcy1Db250cm9sLUFs
>> "%DEST%\netpro_agent.py.b64" echo bG93LUhlYWRlcnMiLCAiQ29udGVudC1UeXBlLCBYLU5ldFByby1Ub2tlbiwgWC1OZXRQcm8tTGF1
>> "%DEST%\netpro_agent.py.b64" echo bmNoZXIiKQogICAgICAgIHNlbGYuc2VuZF9oZWFkZXIoIkNvbnRlbnQtTGVuZ3RoIiwgIjAiKQog
>> "%DEST%\netpro_agent.py.b64" echo ICAgICAgIHNlbGYuZW5kX2hlYWRlcnMoKQogICAgZGVmIGJvZHlfanNvbihzZWxmKToKICAgICAg
>> "%DEST%\netpro_agent.py.b64" echo ICB0cnk6CiAgICAgICAgICAgIG4gPSBpbnQoc2VsZi5oZWFkZXJzLmdldCgiQ29udGVudC1MZW5n
>> "%DEST%\netpro_agent.py.b64" echo dGgiKSBvciAwKQogICAgICAgICAgICByZXR1cm4ganNvbi5sb2FkcyhzZWxmLnJmaWxlLnJlYWQo
>> "%DEST%\netpro_agent.py.b64" echo bikuZGVjb2RlKCJ1dGYtOCIpKSBpZiBuIGVsc2Uge30KICAgICAgICBleGNlcHQgKFZhbHVlRXJy
>> "%DEST%\netpro_agent.py.b64" echo b3IsIFVuaWNvZGVEZWNvZGVFcnJvcik6CiAgICAgICAgICAgIHJldHVybiB7fQogICAgZGVmIHJl
>> "%DEST%\netpro_agent.py.b64" echo cXVpcmVfYXV0aChzZWxmKToKICAgICAgICBpZiBub3Qgc2VsZi5vcmlnaW5fb2soKToKICAgICAg
>> "%DEST%\netpro_agent.py.b64" echo ICAgICAgc2VsZi5zZW5kX2pzb24oNDAzLCB7Im9rIjogRmFsc2UsICJlcnJvciI6ICLYo9i12YQg
>> "%DEST%\netpro_agent.py.b64" echo 2LrZitixINmF2LPZhdmI2K0uIn0pOyByZXR1cm4gRmFsc2UKICAgICAgICBpZiBub3QgU1RBVEUu
>> "%DEST%\netpro_agent.py.b64" echo YXV0aGVkKHNlbGYuaGVhZGVycy5nZXQoIlgtTmV0UHJvLVRva2VuIiwgIiIpKToKICAgICAgICAg
>> "%DEST%\netpro_agent.py.b64" echo ICAgc2VsZi5zZW5kX2pzb24oNDAxLCB7Im9rIjogRmFsc2UsICJlcnJvciI6ICLZitmE2LLZhSDY
>> "%DEST%\netpro_agent.py.b64" echo p9mE2KfZgtiq2LHYp9mGINio2KfZhNmI2LPZiti3INij2YjZhNmL2KcuIn0pOyByZXR1cm4gRmFs
>> "%DEST%\netpro_agent.py.b64" echo c2UKICAgICAgICByZXR1cm4gVHJ1ZQogICAgZGVmIGRvX0dFVChzZWxmKToKICAgICAgICBwYXRo
>> "%DEST%\netpro_agent.py.b64" echo ID0gdXJscGFyc2Uoc2VsZi5wYXRoKS5wYXRoCiAgICAgICAgaWYgcGF0aCA9PSAiL2FwaS9zdGF0
>> "%DEST%\netpro_agent.py.b64" echo dXMiOgogICAgICAgICAgICByZXR1cm4gc2VsZi5zZW5kX2pzb24oMjAwLCB7Im9rIjogVHJ1ZSwg
>> "%DEST%\netpro_agent.py.b64" echo InNlcnZpY2UiOiAibmV0cHJvLWFnZW50IiwgInZlcnNpb24iOiBWRVJTSU9OLAogICAgICAgICAg
>> "%DEST%\netpro_agent.py.b64" echo ICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgInBvcnQiOiBTVEFURS5wb3J0LCAicGFpcmVk
>> "%DEST%\netpro_agent.py.b64" echo IjogYm9vbChTVEFURS50b2tlbiksCiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAg
>> "%DEST%\netpro_agent.py.b64" echo ICAgICAiYXV0b3BhaXJBcm1lZCI6IGJvb2woU1RBVEUuYXV0b3BhaXJfbm9uY2UpLAogICAgICAg
>> "%DEST%\netpro_agent.py.b64" echo ICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIm1vZGVtU2Vzc2lvbiI6IGJvb2woU1RB
>> "%DEST%\netpro_agent.py.b64" echo VEUubW9kZW0pfSkKICAgICAgICBpZiBwYXRoIGluICgiLyIsICIvaW5kZXguaHRtbCIpOgogICAg
>> "%DEST%\netpro_agent.py.b64" echo ICAgICAgICByZXR1cm4gc2VsZi5zZXJ2ZV9maWxlKCJpbmRleC5odG1sIiwgInRleHQvaHRtbDsg
>> "%DEST%\netpro_agent.py.b64" echo Y2hhcnNldD11dGYtOCIpCiAgICAgICAgaWYgcGF0aC5zdGFydHN3aXRoKCIvYXNzZXRzLyIpIGFu
>> "%DEST%\netpro_agent.py.b64" echo ZCAiLi4iIG5vdCBpbiBwYXRoOgogICAgICAgICAgICBjdHlwZSA9ICJ0ZXh0L2NzcyIgaWYgcGF0
>> "%DEST%\netpro_agent.py.b64" echo aC5lbmRzd2l0aCgiLmNzcyIpIGVsc2UgImFwcGxpY2F0aW9uL2phdmFzY3JpcHQiCiAgICAgICAg
>> "%DEST%\netpro_agent.py.b64" echo ICAgIHJldHVybiBzZWxmLnNlcnZlX2ZpbGUocGF0aC5sc3RyaXAoIi8iKSwgY3R5cGUgKyAiOyBj
>> "%DEST%\netpro_agent.py.b64" echo aGFyc2V0PXV0Zi04IikKICAgICAgICBpZiBwYXRoID09ICIvYXBpL2RldmljZXMiOgogICAgICAg
>> "%DEST%\netpro_agent.py.b64" echo ICAgICBpZiBub3Qgc2VsZi5yZXF1aXJlX2F1dGgoKTogcmV0dXJuCiAgICAgICAgICAgIHRyeToK
>> "%DEST%\netpro_agent.py.b64" echo ICAgICAgICAgICAgICAgIG91dCA9IHN1YnByb2Nlc3MucnVuKFsiYXJwIiwgIi1hIl0sIGNhcHR1
>> "%DEST%\netpro_agent.py.b64" echo cmVfb3V0cHV0PVRydWUsIHRleHQ9VHJ1ZSwgdGltZW91dD0xMCkKICAgICAgICAgICAgICAgIHJl
>> "%DEST%\netpro_agent.py.b64" echo dHVybiBzZWxmLnNlbmRfanNvbigyMDAsIHsib2siOiBUcnVlLCAiZGV2aWNlcyI6IHBhcnNlX2Fy
>> "%DEST%\netpro_agent.py.b64" echo cChvdXQuc3Rkb3V0KX0pCiAgICAgICAgICAgIGV4Y2VwdCAoT1NFcnJvciwgc3VicHJvY2Vzcy5U
>> "%DEST%\netpro_agent.py.b64" echo aW1lb3V0RXhwaXJlZCk6CiAgICAgICAgICAgICAgICByZXR1cm4gc2VsZi5zZW5kX2pzb24oNTAy
>> "%DEST%\netpro_agent.py.b64" echo LCB7Im9rIjogRmFsc2UsICJlcnJvciI6ICLYqti52LDYsSDZgtix2KfYodipINis2K/ZiNmEINin
>> "%DEST%\netpro_agent.py.b64" echo 2YTYo9is2YfYstipLiJ9KQogICAgICAgIHJldHVybiBzZWxmLnNlbmRfanNvbig0MDQsIHsib2si
>> "%DEST%\netpro_agent.py.b64" echo OiBGYWxzZSwgImVycm9yIjogIti62YrYsSDZhdmI2KzZiNivLiJ9KQogICAgZGVmIHNlcnZlX2Zp
>> "%DEST%\netpro_agent.py.b64" echo bGUoc2VsZiwgcmVsLCBjdHlwZSk6CiAgICAgICAgZnVsbCA9IG9zLnBhdGguam9pbihST09ULCBy
>> "%DEST%\netpro_agent.py.b64" echo ZWwpCiAgICAgICAgaWYgbm90IG9zLnBhdGguaXNmaWxlKGZ1bGwpOgogICAgICAgICAgICByZXR1
>> "%DEST%\netpro_agent.py.b64" echo cm4gc2VsZi5zZW5kX2pzb24oNDA0LCB7Im9rIjogRmFsc2UsICJlcnJvciI6ICLYp9mE2YXZhNmB
>> "%DEST%\netpro_agent.py.b64" echo INi62YrYsSDZhdmI2KzZiNivINmB2Yog2KfZhNit2LLZhdipLiJ9KQogICAgICAgIHdpdGggb3Bl
>> "%DEST%\netpro_agent.py.b64" echo bihmdWxsLCAicmIiKSBhcyBmOgogICAgICAgICAgICBkYXRhID0gZi5yZWFkKCkKICAgICAgICBz
>> "%DEST%\netpro_agent.py.b64" echo ZWxmLnNlbmRfcmVzcG9uc2UoMjAwKQogICAgICAgIHNlbGYuc2VuZF9oZWFkZXIoIkNvbnRlbnQt
>> "%DEST%\netpro_agent.py.b64" echo VHlwZSIsIGN0eXBlKQogICAgICAgIHNlbGYuc2VuZF9oZWFkZXIoIkNvbnRlbnQtTGVuZ3RoIiwg
>> "%DEST%\netpro_agent.py.b64" echo c3RyKGxlbihkYXRhKSkpCiAgICAgICAgc2VsZi5lbmRfaGVhZGVycygpCiAgICAgICAgc2VsZi53
>> "%DEST%\netpro_agent.py.b64" echo ZmlsZS53cml0ZShkYXRhKQogICAgZGVmIGRvX1BPU1Qoc2VsZik6CiAgICAgICAgcGF0aCA9IHVy
>> "%DEST%\netpro_agent.py.b64" echo bHBhcnNlKHNlbGYucGF0aCkucGF0aAogICAgICAgIGRhdGEgPSBzZWxmLmJvZHlfanNvbigpCiAg
>> "%DEST%\netpro_agent.py.b64" echo ICAgICAgaWYgcGF0aCA9PSAiL2FwaS9hcm0tYXV0b3BhaXIiOgogICAgICAgICAgICAjIExvY2Fs
>> "%DEST%\netpro_agent.py.b64" echo IGxhdW5jaGVyIG9ubHk6IGJyb3dzZXJzIGFsd2F5cyBzZW5kIE9yaWdpbiBvbiBQT1NUIGZldGNo
>> "%DEST%\netpro_agent.py.b64" echo LAogICAgICAgICAgICAjIHNvIGEgd2ViIHBhZ2UgY2FuIG5ldmVyIHNhdGlzZnkgIm5vIE9yaWdp
>> "%DEST%\netpro_agent.py.b64" echo biArIGxhdW5jaGVyIGhlYWRlciIuCiAgICAgICAgICAgIGlmIHNlbGYuaGVhZGVycy5nZXQoIk9y
>> "%DEST%\netpro_agent.py.b64" echo aWdpbiIpIG9yIHNlbGYuaGVhZGVycy5nZXQoIlgtTmV0UHJvLUxhdW5jaGVyIikgIT0gIjEiOgog
>> "%DEST%\netpro_agent.py.b64" echo ICAgICAgICAgICAgICAgcmV0dXJuIHNlbGYuc2VuZF9qc29uKDQwMywgeyJvayI6IEZhbHNlLCAi
>> "%DEST%\netpro_agent.py.b64" echo ZXJyb3IiOiAi2KrYs9mE2YrYrSDYp9mE2KfZgtiq2LHYp9mGINmE2YTZhdi02LrZkdmEINin2YTZ
>> "%DEST%\netpro_agent.py.b64" echo hdit2YTZiiDZgdmC2LcuIn0pCiAgICAgICAgICAgIGlmIG5vdCBTVEFURS5hcm1fYXV0b3BhaXIo
>> "%DEST%\netpro_agent.py.b64" echo ZGF0YS5nZXQoIm5vbmNlIikpOgogICAgICAgICAgICAgICAgcmV0dXJuIHNlbGYuc2VuZF9qc29u
>> "%DEST%\netpro_agent.py.b64" echo KDQwMCwgeyJvayI6IEZhbHNlLCAiZXJyb3IiOiAi2LHZhdiyINin2YLYqtix2KfZhiDYqtmE2YLY
>> "%DEST%\netpro_agent.py.b64" echo p9im2Yog2LrZitixINi12KfZhNitLiJ9KQogICAgICAgICAgICBsb2coImF1dG9wYWlyIGFybWVk
>> "%DEST%\netpro_agent.py.b64" echo IGJ5IGxvY2FsIGxhdW5jaGVyIikKICAgICAgICAgICAgcmV0dXJuIHNlbGYuc2VuZF9qc29uKDIw
>> "%DEST%\netpro_agent.py.b64" echo MCwgeyJvayI6IFRydWV9KQogICAgICAgIGlmIHBhdGggPT0gIi9hcGkvYXV0b3BhaXIiOgogICAg
>> "%DEST%\netpro_agent.py.b64" echo ICAgICAgICBpZiBub3Qgc2VsZi5vcmlnaW5fb2soKSBvciBub3Qgc2VsZi5oZWFkZXJzLmdldCgi
>> "%DEST%\netpro_agent.py.b64" echo T3JpZ2luIik6CiAgICAgICAgICAgICAgICByZXR1cm4gc2VsZi5zZW5kX2pzb24oNDAzLCB7Im9r
>> "%DEST%\netpro_agent.py.b64" echo IjogRmFsc2UsICJlcnJvciI6ICLYo9i12YQg2LrZitixINmF2LPZhdmI2K0uIn0pCiAgICAgICAg
>> "%DEST%\netpro_agent.py.b64" echo ICAgIHRva2VuLCBlcnIgPSBTVEFURS5hdXRvcGFpcihkYXRhLmdldCgibm9uY2UiKSkKICAgICAg
>> "%DEST%\netpro_agent.py.b64" echo ICAgICAgaWYgZXJyOiByZXR1cm4gc2VsZi5zZW5kX2pzb24oNDAxLCB7Im9rIjogRmFsc2UsICJl
>> "%DEST%\netpro_agent.py.b64" echo cnJvciI6IGVycn0pCiAgICAgICAgICAgIGxvZygiYXV0b3BhaXJlZCBvayIpCiAgICAgICAgICAg
>> "%DEST%\netpro_agent.py.b64" echo IHJldHVybiBzZWxmLnNlbmRfanNvbigyMDAsIHsib2siOiBUcnVlLCAidG9rZW4iOiB0b2tlbiwg
>> "%DEST%\netpro_agent.py.b64" echo InBvcnQiOiBTVEFURS5wb3J0fSkKICAgICAgICBpZiBwYXRoID09ICIvYXBpL3BhaXIiOgogICAg
>> "%DEST%\netpro_agent.py.b64" echo ICAgICAgICBpZiBub3Qgc2VsZi5vcmlnaW5fb2soKToKICAgICAgICAgICAgICAgIHJldHVybiBz
>> "%DEST%\netpro_agent.py.b64" echo ZWxmLnNlbmRfanNvbig0MDMsIHsib2siOiBGYWxzZSwgImVycm9yIjogItij2LXZhCDYutmK2LEg
>> "%DEST%\netpro_agent.py.b64" echo 2YXYs9mF2YjYrS4ifSkKICAgICAgICAgICAgdG9rZW4sIGVyciA9IFNUQVRFLnBhaXIoZGF0YS5n
>> "%DEST%\netpro_agent.py.b64" echo ZXQoImNvZGUiKSkKICAgICAgICAgICAgaWYgZXJyOiByZXR1cm4gc2VsZi5zZW5kX2pzb24oNDAx
>> "%DEST%\netpro_agent.py.b64" echo LCB7Im9rIjogRmFsc2UsICJlcnJvciI6IGVycn0pCiAgICAgICAgICAgIGxvZygicGFpcmVkIG9r
>> "%DEST%\netpro_agent.py.b64" echo IikKICAgICAgICAgICAgcmV0dXJuIHNlbGYuc2VuZF9qc29uKDIwMCwgeyJvayI6IFRydWUsICJ0
>> "%DEST%\netpro_agent.py.b64" echo b2tlbiI6IHRva2VufSkKICAgICAgICBpZiBwYXRoID09ICIvYXBpL3N0b3AiOgogICAgICAgICAg
>> "%DEST%\netpro_agent.py.b64" echo ICAjIE9ubHkgdGhlIGxvY2FsIGxhdW5jaGVyIGhlYWRlciBvciBhbiBhdXRoZWQgc2Vzc2lvbiBt
>> "%DEST%\netpro_agent.py.b64" echo YXkgc3RvcCB1cy4KICAgICAgICAgICAgaWYgc2VsZi5oZWFkZXJzLmdldCgiWC1OZXRQcm8tTGF1
>> "%DEST%\netpro_agent.py.b64" echo bmNoZXIiKSA9PSAiMSIgb3IgU1RBVEUuYXV0aGVkKHNlbGYuaGVhZGVycy5nZXQoIlgtTmV0UHJv
>> "%DEST%\netpro_agent.py.b64" echo LVRva2VuIiwgIiIpKToKICAgICAgICAgICAgICAgIHNlbGYuc2VuZF9qc29uKDIwMCwgeyJvayI6
>> "%DEST%\netpro_agent.py.b64" echo IFRydWUsICJtZXNzYWdlIjogItmK2Y/ZiNmC2YEg2KfZhNmI2LPZiti3INin2YTYotmGLiJ9KQog
>> "%DEST%\netpro_agent.py.b64" echo ICAgICAgICAgICAgICAgdGhyZWFkaW5nLlRocmVhZCh0YXJnZXQ9c2VsZi5zZXJ2ZXIuc2h1dGRv
>> "%DEST%\netpro_agent.py.b64" echo d24sIGRhZW1vbj1UcnVlKS5zdGFydCgpCiAgICAgICAgICAgICAgICByZXR1cm4KICAgICAgICAg
>> "%DEST%\netpro_agent.py.b64" echo ICAgcmV0dXJuIHNlbGYuc2VuZF9qc29uKDQwMywgeyJvayI6IEZhbHNlLCAiZXJyb3IiOiAi2KXZ
>> "%DEST%\netpro_agent.py.b64" echo itmC2KfZgSDYutmK2LEg2YXYtdix2K0uIn0pCiAgICAgICAgaWYgbm90IHNlbGYucmVxdWlyZV9h
>> "%DEST%\netpro_agent.py.b64" echo dXRoKCk6IHJldHVybgogICAgICAgIGlmIHBhdGggPT0gIi9hcGkvcGluZyI6CiAgICAgICAgICAg
>> "%DEST%\netpro_agent.py.b64" echo IG1zLCBlcnIgPSBydW5fcGluZyhzdHIoZGF0YS5nZXQoImhvc3QiKSBvciAiMTkyLjE2OC4xLjEi
>> "%DEST%\netpro_agent.py.b64" echo KSkKICAgICAgICAgICAgaWYgZXJyOiByZXR1cm4gc2VsZi5zZW5kX2pzb24oNTAyLCB7Im9rIjog
>> "%DEST%\netpro_agent.py.b64" echo RmFsc2UsICJlcnJvciI6IGVycn0pCiAgICAgICAgICAgIHJldHVybiBzZWxmLnNlbmRfanNvbigy
>> "%DEST%\netpro_agent.py.b64" echo MDAsIHsib2siOiBUcnVlLCAiYXZnTXMiOiBtc30pCiAgICAgICAgaWYgcGF0aCA9PSAiL2FwaS9t
>> "%DEST%\netpro_agent.py.b64" echo b2RlbS9jb25uZWN0IjoKICAgICAgICAgICAgYWRkcmVzcyA9IHN0cihkYXRhLmdldCgiYWRkcmVz
>> "%DEST%\netpro_agent.py.b64" echo cyIpIG9yICIiKQogICAgICAgICAgICBwcm9iZSwgZXJyID0gcHJvYmVfbW9kZW0oYWRkcmVzcykK
>> "%DEST%\netpro_agent.py.b64" echo ICAgICAgICAgICAgaWYgZXJyOiByZXR1cm4gc2VsZi5zZW5kX2pzb24oNDAwLCB7Im9rIjogRmFs
>> "%DEST%\netpro_agent.py.b64" echo c2UsICJlcnJvciI6IGVycn0pCiAgICAgICAgICAgIHdpdGggU1RBVEUubG9jazoKICAgICAgICAg
>> "%DEST%\netpro_agent.py.b64" echo ICAgICAgIFNUQVRFLm1vZGVtID0geyJhZGRyZXNzIjogYWRkcmVzcywgInVzZXJuYW1lIjogc3Ry
>> "%DEST%\netpro_agent.py.b64" echo KGRhdGEuZ2V0KCJ1c2VybmFtZSIpIG9yICIiKSwKICAgICAgICAgICAgICAgICAgICAgICAgICAg
>> "%DEST%\netpro_agent.py.b64" echo ICAgICJwYXNzd29yZCI6IHN0cihkYXRhLmdldCgicGFzc3dvcmQiKSBvciAiIil9CiAgICAgICAg
>> "%DEST%\netpro_agent.py.b64" echo ICAgIGxvZygibW9kZW0gc2Vzc2lvbiBzdG9yZWQgaW4gbWVtb3J5IG9ubHk7IHJlYWNoYWJsZT0l
>> "%DEST%\netpro_agent.py.b64" echo cyIgJSBwcm9iZVsicmVhY2hhYmxlIl0pCiAgICAgICAgICAgIHJldHVybiBzZWxmLnNlbmRfanNv
>> "%DEST%\netpro_agent.py.b64" echo bigyMDAsIHsib2siOiBUcnVlLCAicHJvYmUiOiBwcm9iZSwKICAgICAgICAgICAgICAgICJtZXNz
>> "%DEST%\netpro_agent.py.b64" echo YWdlIjogItit2Y/Zgdi42Kog2KzZhNiz2Kkg2KfZhNmF2YjYr9mFINmB2Yog2LDYp9mD2LHYqSDY
>> "%DEST%\netpro_agent.py.b64" echo p9mE2YjYs9mK2Lcg2YHZgti3LiDYp9mE2KrYrdmD2YUg2KjYp9mE2YPYqtin2KjYqSDZitmG2KrY
>> "%DEST%\netpro_agent.py.b64" echo uNixINil2KvYqNin2Kog2K/YudmFINin2YTYt9ix2KfYsi4ifSkKICAgICAgICBpZiBwYXRoID09
>> "%DEST%\netpro_agent.py.b64" echo ICIvYXBpL21vZGVtL2Rpc2Nvbm5lY3QiOgogICAgICAgICAgICBTVEFURS53aXBlX21vZGVtKCkK
>> "%DEST%\netpro_agent.py.b64" echo ICAgICAgICAgICAgcmV0dXJuIHNlbGYuc2VuZF9qc29uKDIwMCwgeyJvayI6IFRydWUsICJtZXNz
>> "%DEST%\netpro_agent.py.b64" echo YWdlIjogItmF2Y/Ys9it2Kog2KzZhNiz2Kkg2KfZhNmF2YjYr9mFINmI2YPZhNmF2Kkg2YXYsdmI
>> "%DEST%\netpro_agent.py.b64" echo 2LHZhyDZhdmGINin2YTYsNin2YPYsdipLiJ9KQogICAgICAgIGlmIHBhdGggPT0gIi9hcGkvYXBw
>> "%DEST%\netpro_agent.py.b64" echo bHkiOgogICAgICAgICAgICBhY3Rpb24gPSBzdHIoZGF0YS5nZXQoImFjdGlvbiIpIG9yICIiKQog
>> "%DEST%\netpro_agent.py.b64" echo ICAgICAgICAgICBpZiBhY3Rpb24gbm90IGluIFdSSVRFX0FDVElPTlM6CiAgICAgICAgICAgICAg
>> "%DEST%\netpro_agent.py.b64" echo ICByZXR1cm4gc2VsZi5zZW5kX2pzb24oNDAwLCB7Im9rIjogRmFsc2UsICJlcnJvciI6ICLYpdis
>> "%DEST%\netpro_agent.py.b64" echo 2LHYp9ihINi62YrYsSDZhdi52LHZiNmBLiJ9KQogICAgICAgICAgICBpZiBub3QgZGF0YS5nZXQo
>> "%DEST%\netpro_agent.py.b64" echo ImNvbmZpcm1lZCIpOgogICAgICAgICAgICAgICAgcmV0dXJuIHNlbGYuc2VuZF9qc29uKDQyOCwg
>> "%DEST%\netpro_agent.py.b64" echo eyJvayI6IEZhbHNlLCAiZXJyb3IiOiAi2YrZhNiy2YUg2KrYo9mD2YrYryDYtdix2YrYrSDZgtio
>> "%DEST%\netpro_agent.py.b64" echo 2YQg2KPZiiDYpdis2LHYp9ihINmF2KTYq9ixLiJ9KQogICAgICAgICAgICAjIEhvbmVzdCBnYXRl
>> "%DEST%\netpro_agent.py.b64" echo OiBubyBtb2RlbSB3cml0ZSBjYXBhYmlsaXR5IGlzIHByb3ZlbiBsaXZlIHlldC4KICAgICAgICAg
>> "%DEST%\netpro_agent.py.b64" echo ICAgcmV0dXJuIHNlbGYuc2VuZF9qc29uKDQwOSwgeyJvayI6IEZhbHNlLCAiY29kZSI6ICJjYXBh
>> "%DEST%\netpro_agent.py.b64" echo YmlsaXR5X3VucHJvdmVuIiwKICAgICAgICAgICAgICAgICJlcnJvciI6ICLZh9iw2Kcg2KfZhNil
>> "%DEST%\netpro_agent.py.b64" echo 2KzYsdin2KEg2YTZhSDZitir2KjYqiDYudmE2Ykg2LfYsdin2LIg2YXZiNiv2YXZgyDYrdmK2YvY
>> "%DEST%\netpro_agent.py.b64" echo pyDYqNi52K/YjCDZgdmE2YYg2YbYr9mR2LnZiiDYqtmG2YHZitiw2YcuINis2LHZkdio2Ycg2YHZ
>> "%DEST%\netpro_agent.py.b64" echo iiDYp9mE2LTYqNmD2Kkg2KfZhNiq2KzYsdmK2KjZitipINij2Ygg2KfYt9mE2Kgg2YHYrdi1INiv
>> "%DEST%\netpro_agent.py.b64" echo 2LnZhSDYp9mE2LfYsdin2LIuIn0pCiAgICAgICAgcmV0dXJuIHNlbGYuc2VuZF9qc29uKDQwNCwg
>> "%DEST%\netpro_agent.py.b64" echo eyJvayI6IEZhbHNlLCAiZXJyb3IiOiAi2LrZitixINmF2YjYrNmI2K8uIn0pCgpkZWYgcGlja19w
>> "%DEST%\netpro_agent.py.b64" echo b3J0KHByZWZlcnJlZCk6CiAgICBmb3IgcG9ydCBpbiByYW5nZShwcmVmZXJyZWQsIHByZWZlcnJl
>> "%DEST%\netpro_agent.py.b64" echo ZCArIDIwKToKICAgICAgICB0cnk6CiAgICAgICAgICAgIHNydiA9IFRocmVhZGluZ0hUVFBTZXJ2
>> "%DEST%\netpro_agent.py.b64" echo ZXIoKCIxMjcuMC4wLjEiLCBwb3J0KSwgSGFuZGxlcikKICAgICAgICAgICAgcmV0dXJuIHNydiwg
>> "%DEST%\netpro_agent.py.b64" echo cG9ydAogICAgICAgIGV4Y2VwdCBPU0Vycm9yOgogICAgICAgICAgICBjb250aW51ZQogICAgcmV0
>> "%DEST%\netpro_agent.py.b64" echo dXJuIE5vbmUsIE5vbmUKCmRlZiBtYWluKCk6CiAgICBhcCA9IGFyZ3BhcnNlLkFyZ3VtZW50UGFy
>> "%DEST%\netpro_agent.py.b64" echo c2VyKCkKICAgIGFwLmFkZF9hcmd1bWVudCgiLS1wb3J0IiwgdHlwZT1pbnQsIGRlZmF1bHQ9ODc2
>> "%DEST%\netpro_agent.py.b64" echo NSkKICAgIGFwLmFkZF9hcmd1bWVudCgiLS1uby1icm93c2VyIiwgYWN0aW9uPSJzdG9yZV90cnVl
>> "%DEST%\netpro_agent.py.b64" echo IikKICAgIGFwLmFkZF9hcmd1bWVudCgiLS1hdXRvcGFpci1ub25jZSIsIGRlZmF1bHQ9IiIpCiAg
>> "%DEST%\netpro_agent.py.b64" echo ICBhcmdzID0gYXAucGFyc2VfYXJncygpCiAgICBzcnYsIHBvcnQgPSBwaWNrX3BvcnQoYXJncy5w
>> "%DEST%\netpro_agent.py.b64" echo b3J0KQogICAgaWYgbm90IHNydjoKICAgICAgICBwcmludCgiW0VSUk9SXSBObyBmcmVlIGxvY2Fs
>> "%DEST%\netpro_agent.py.b64" echo IHBvcnQgbmVhciAlZC4gQ2xvc2UgdGhlIG9sZCBhZ2VudCB3aW5kb3cgYW5kIHJldHJ5LiIgJSBh
>> "%DEST%\netpro_agent.py.b64" echo cmdzLnBvcnQpCiAgICAgICAgcmV0dXJuIDEKICAgIFNUQVRFLnBvcnQgPSBwb3J0CiAgICBpZiBh
>> "%DEST%\netpro_agent.py.b64" echo cmdzLmF1dG9wYWlyX25vbmNlOgogICAgICAgIFNUQVRFLmFybV9hdXRvcGFpcihhcmdzLmF1dG9w
>> "%DEST%\netpro_agent.py.b64" echo YWlyX25vbmNlKQogICAgY29kZSA9IFNUQVRFLm5ld19wYWlyX2NvZGUoKQogICAgcHJpbnQoIj0i
>> "%DEST%\netpro_agent.py.b64" echo ICogNjApCiAgICBwcmludCgiIE5ldFBybyBMb2NhbCBBZ2VudCB2JXMgaXMgcnVubmluZy4iICUg
>> "%DEST%\netpro_agent.py.b64" echo VkVSU0lPTikKICAgIHByaW50KCIgQWdlbnQgYWRkcmVzczogaHR0cDovLzEyNy4wLjAuMTolZCIg
>> "%DEST%\netpro_agent.py.b64" echo JSBwb3J0KQogICAgaWYgcG9ydCAhPSBhcmdzLnBvcnQ6CiAgICAgICAgcHJpbnQoIiBOb3RlOiBw
>> "%DEST%\netpro_agent.py.b64" echo b3J0ICVkIHdhcyBidXN5LCB1c2luZyAlZCBpbnN0ZWFkLiBOb3RoaW5nIHdhcyBzdG9wcGVkLiIg
>> "%DEST%\netpro_agent.py.b64" echo JSAoYXJncy5wb3J0LCBwb3J0KSkKICAgIHByaW50KCIgT25lLXRpbWUgcGFpcmluZyBjb2RlICh2
>> "%DEST%\netpro_agent.py.b64" echo YWxpZCA1IG1pbnV0ZXMpOiAlcyIgJSBjb2RlKQogICAgcHJpbnQoIiBUeXBlIGl0IGluIHRoZSBO
>> "%DEST%\netpro_agent.py.b64" echo ZXRQcm8gcGFnZS4gRG8gbm90IHNoYXJlIGl0LiIpCiAgICBwcmludCgiIEtlZXAgdGhpcyB3aW5k
>> "%DEST%\netpro_agent.py.b64" echo b3cgb3Blbi4gU3RvcCB3aXRoIEN0cmwrQyBvciB0aGUgcGFnZSBidXR0b24uIikKICAgIHByaW50
>> "%DEST%\netpro_agent.py.b64" echo KCI9IiAqIDYwKQogICAgbG9nKCJhZ2VudCBzdGFydGVkIHBvcnQ9JWQiICUgcG9ydCkKICAgIGlm
>> "%DEST%\netpro_agent.py.b64" echo IG5vdCBhcmdzLm5vX2Jyb3dzZXI6CiAgICAgICAgdGhyZWFkaW5nLlRpbWVyKDAuNiwgbGFtYmRh
>> "%DEST%\netpro_agent.py.b64" echo OiB3ZWJicm93c2VyLm9wZW4oImh0dHA6Ly8xMjcuMC4wLjE6JWQvIiAlIHBvcnQpKS5zdGFydCgp
>> "%DEST%\netpro_agent.py.b64" echo CiAgICB0cnk6CiAgICAgICAgc3J2LnNlcnZlX2ZvcmV2ZXIoKQogICAgZXhjZXB0IEtleWJvYXJk
>> "%DEST%\netpro_agent.py.b64" echo SW50ZXJydXB0OgogICAgICAgIHBhc3MKICAgIFNUQVRFLndpcGVfbW9kZW0oKQogICAgcHJpbnQo
>> "%DEST%\netpro_agent.py.b64" echo Ik5ldFBybyBhZ2VudCBzdG9wcGVkLiBNb2RlbSBzZXNzaW9uIHdpcGVkLiIpCiAgICByZXR1cm4g
>> "%DEST%\netpro_agent.py.b64" echo MAoKaWYgX19uYW1lX18gPT0gIl9fbWFpbl9fIjoKICAgIHN5cy5leGl0KG1haW4oKSkK
certutil -decode -f "%DEST%\netpro_agent.py.b64" "%DEST%\netpro_agent.py" >nul
del "%DEST%\netpro_agent.py.b64"
> "%DEST%\netpro_launcher.py.b64" echo IyEvdXNyL2Jpbi9lbnYgcHl0aG9uMwoiIiJOZXRQcm8gcHJvdG9jb2wgbGF1bmNoZXI6IG5ldHBy
>> "%DEST%\netpro_launcher.py.b64" echo bzovL3N0YXJ0P25vbmNlPTxvbmUtdGltZT4KCkluc3RhbGxlZCBwZXItdXNlciAoSEtDVSwgbm8g
>> "%DEST%\netpro_launcher.py.b64" echo YWRtaW4pLiBXaGVuIHRoZSBOZXRQcm8gcGFnZSBidXR0b24gbmF2aWdhdGVzCnRvIG5ldHBybzov
>> "%DEST%\netpro_launcher.py.b64" echo L3N0YXJ0P25vbmNlPS4uLiwgV2luZG93cyBydW5zIHRoaXMgc2NyaXB0LiBJdCBlaXRoZXIgYXJt
>> "%DEST%\netpro_launcher.py.b64" echo cyB0aGUKYWxyZWFkeS1ydW5uaW5nIGFnZW50IHdpdGggdGhlIG5vbmNlIG9yIHN0YXJ0cyB0aGUg
>> "%DEST%\netpro_launcher.py.b64" echo YWdlbnQgZGV0YWNoZWQgd2l0aCBpdC4KVGhlIHBhZ2UgdGhlbiByZWRlZW1zIHRoZSBub25jZSBv
>> "%DEST%\netpro_launcher.py.b64" echo bmNlIGZyb20gaXRzIGFsbG93ZWQgb3JpZ2luLiBObyBtb2RlbQpwYXNzd29yZCBldmVyIHRyYXZl
>> "%DEST%\netpro_launcher.py.b64" echo bHMgaW4gdGhlIHByb3RvY29sIFVSTC4KIiIiCmltcG9ydCBqc29uLCBvcywgcmUsIHN1YnByb2Nl
>> "%DEST%\netpro_launcher.py.b64" echo c3MsIHN5cywgdXJsbGliLnJlcXVlc3QsIHVybGxpYi5lcnJvcgpmcm9tIHVybGxpYi5wYXJzZSBp
>> "%DEST%\netpro_launcher.py.b64" echo bXBvcnQgdXJscGFyc2UsIHBhcnNlX3FzCgpOT05DRV9SRSA9IHJlLmNvbXBpbGUociJeW0EtWmEt
>> "%DEST%\netpro_launcher.py.b64" echo ejAtOV9cLV17MTYsNjR9JCIpClBPUlRTID0gcmFuZ2UoODc2NSwgODc4NSkKSEVSRSA9IG9zLnBh
>> "%DEST%\netpro_launcher.py.b64" echo dGguZGlybmFtZShvcy5wYXRoLmFic3BhdGgoX19maWxlX18pKQpBR0VOVCA9IG9zLnBhdGguam9p
>> "%DEST%\netpro_launcher.py.b64" echo bihIRVJFLCAibmV0cHJvX2FnZW50LnB5IikKCmRlZiBwYXJzZV9wcm90b2NvbF91cmwodXJsKToK
>> "%DEST%\netpro_launcher.py.b64" echo ICAgICIiIlJldHVybiBub25jZSBmb3IgbmV0cHJvOi8vc3RhcnQ/bm9uY2U9Li4uLCBlbHNlIE5v
>> "%DEST%\netpro_launcher.py.b64" echo bmUuIiIiCiAgICB0cnk6CiAgICAgICAgdSA9IHVybHBhcnNlKHN0cih1cmwgb3IgIiIpKQogICAg
>> "%DEST%\netpro_launcher.py.b64" echo ZXhjZXB0IFZhbHVlRXJyb3I6CiAgICAgICAgcmV0dXJuIE5vbmUKICAgIGlmIHUuc2NoZW1lICE9
>> "%DEST%\netpro_launcher.py.b64" echo ICJuZXRwcm8iIG9yICh1Lm5ldGxvYyBvciB1LnBhdGguc3RyaXAoIi8iKSkgIT0gInN0YXJ0IjoK
>> "%DEST%\netpro_launcher.py.b64" echo ICAgICAgICByZXR1cm4gTm9uZQogICAgbm9uY2UgPSAocGFyc2VfcXModS5xdWVyeSkuZ2V0KCJu
>> "%DEST%\netpro_launcher.py.b64" echo b25jZSIpIG9yIFsiIl0pWzBdCiAgICByZXR1cm4gbm9uY2UgaWYgTk9OQ0VfUkUubWF0Y2gobm9u
>> "%DEST%\netpro_launcher.py.b64" echo Y2UpIGVsc2UgTm9uZQoKZGVmIF9yZXF1ZXN0KHBvcnQsIHBhdGgsIGRhdGE9Tm9uZSwgaGVhZGVy
>> "%DEST%\netpro_launcher.py.b64" echo cz1Ob25lLCB0aW1lb3V0PTEuNSk6CiAgICByZXEgPSB1cmxsaWIucmVxdWVzdC5SZXF1ZXN0KAog
>> "%DEST%\netpro_launcher.py.b64" echo ICAgICAgICJodHRwOi8vMTI3LjAuMC4xOiVkJXMiICUgKHBvcnQsIHBhdGgpLAogICAgICAgIGRh
>> "%DEST%\netpro_launcher.py.b64" echo dGE9anNvbi5kdW1wcyhkYXRhKS5lbmNvZGUoKSBpZiBkYXRhIGlzIG5vdCBOb25lIGVsc2UgTm9u
>> "%DEST%\netpro_launcher.py.b64" echo ZSwKICAgICAgICBoZWFkZXJzPXsiQ29udGVudC1UeXBlIjogImFwcGxpY2F0aW9uL2pzb24iLCAq
>> "%DEST%\netpro_launcher.py.b64" echo KihoZWFkZXJzIG9yIHt9KX0sCiAgICAgICAgbWV0aG9kPSJQT1NUIiBpZiBkYXRhIGlzIG5vdCBO
>> "%DEST%\netpro_launcher.py.b64" echo b25lIGVsc2UgIkdFVCIpCiAgICB3aXRoIHVybGxpYi5yZXF1ZXN0LnVybG9wZW4ocmVxLCB0aW1l
>> "%DEST%\netpro_launcher.py.b64" echo b3V0PXRpbWVvdXQpIGFzIHI6CiAgICAgICAgcmV0dXJuIGpzb24ubG9hZHMoci5yZWFkKCkuZGVj
>> "%DEST%\netpro_launcher.py.b64" echo b2RlKCJ1dGYtOCIpKQoKZGVmIGZpbmRfcnVubmluZ19hZ2VudCgpOgogICAgZm9yIHBvcnQgaW4g
>> "%DEST%\netpro_launcher.py.b64" echo UE9SVFM6CiAgICAgICAgdHJ5OgogICAgICAgICAgICBqID0gX3JlcXVlc3QocG9ydCwgIi9hcGkv
>> "%DEST%\netpro_launcher.py.b64" echo c3RhdHVzIiwgdGltZW91dD0wLjQpCiAgICAgICAgICAgIGlmIGouZ2V0KCJzZXJ2aWNlIikgPT0g
>> "%DEST%\netpro_launcher.py.b64" echo Im5ldHByby1hZ2VudCI6CiAgICAgICAgICAgICAgICByZXR1cm4gcG9ydAogICAgICAgIGV4Y2Vw
>> "%DEST%\netpro_launcher.py.b64" echo dCBFeGNlcHRpb246CiAgICAgICAgICAgIGNvbnRpbnVlCiAgICByZXR1cm4gTm9uZQoKZGVmIGFy
>> "%DEST%\netpro_launcher.py.b64" echo bV9ydW5uaW5nX2FnZW50KHBvcnQsIG5vbmNlKToKICAgIGogPSBfcmVxdWVzdChwb3J0LCAiL2Fw
>> "%DEST%\netpro_launcher.py.b64" echo aS9hcm0tYXV0b3BhaXIiLCB7Im5vbmNlIjogbm9uY2V9LAogICAgICAgICAgICAgICAgIGhlYWRl
>> "%DEST%\netpro_launcher.py.b64" echo cnM9eyJYLU5ldFByby1MYXVuY2hlciI6ICIxIn0pCiAgICByZXR1cm4gYm9vbChqLmdldCgib2si
>> "%DEST%\netpro_launcher.py.b64" echo KSkKCmRlZiBzcGF3bl9hZ2VudChub25jZSk6CiAgICBsb2dfcGF0aCA9IG9zLnBhdGguam9pbihv
>> "%DEST%\netpro_launcher.py.b64" echo cy5wYXRoLmRpcm5hbWUoSEVSRSksICJuZXRwcm8tYWdlbnQubG9nIikKICAgIGt3YXJncyA9IHsi
>> "%DEST%\netpro_launcher.py.b64" echo Y3dkIjogb3MucGF0aC5kaXJuYW1lKEhFUkUpLAogICAgICAgICAgICAgICJzdGRvdXQiOiBvcGVu
>> "%DEST%\netpro_launcher.py.b64" echo KGxvZ19wYXRoLCAiYWIiKSwgInN0ZGVyciI6IHN1YnByb2Nlc3MuU1RET1VULAogICAgICAgICAg
>> "%DEST%\netpro_launcher.py.b64" echo ICAgICJzdGRpbiI6IHN1YnByb2Nlc3MuREVWTlVMTH0KICAgIGlmIG9zLm5hbWUgPT0gIm50IjoK
>> "%DEST%\netpro_launcher.py.b64" echo ICAgICAgICBrd2FyZ3NbImNyZWF0aW9uZmxhZ3MiXSA9IDB4MDAwMDAwMDggfCAweDAwMDAwMjAw
>> "%DEST%\netpro_launcher.py.b64" echo ICAjIERFVEFDSEVEIHwgTkVXX0dST1VQCiAgICBlbHNlOgogICAgICAgIGt3YXJnc1sic3RhcnRf
>> "%DEST%\netpro_launcher.py.b64" echo bmV3X3Nlc3Npb24iXSA9IFRydWUKICAgIHN1YnByb2Nlc3MuUG9wZW4oW3N5cy5leGVjdXRhYmxl
>> "%DEST%\netpro_launcher.py.b64" echo LCBBR0VOVCwgIi0tbm8tYnJvd3NlciIsCiAgICAgICAgICAgICAgICAgICAgICAiLS1hdXRvcGFp
>> "%DEST%\netpro_launcher.py.b64" echo ci1ub25jZSIsIG5vbmNlXSwgKiprd2FyZ3MpCgpkZWYgaGFuZGxlX3VybCh1cmwpOgogICAgbm9u
>> "%DEST%\netpro_launcher.py.b64" echo Y2UgPSBwYXJzZV9wcm90b2NvbF91cmwodXJsKQogICAgaWYgbm90IG5vbmNlOgogICAgICAgIHJl
>> "%DEST%\netpro_launcher.py.b64" echo dHVybiAyCiAgICBwb3J0ID0gZmluZF9ydW5uaW5nX2FnZW50KCkKICAgIGlmIHBvcnQgYW5kIGFy
>> "%DEST%\netpro_launcher.py.b64" echo bV9ydW5uaW5nX2FnZW50KHBvcnQsIG5vbmNlKToKICAgICAgICByZXR1cm4gMAogICAgc3Bhd25f
>> "%DEST%\netpro_launcher.py.b64" echo YWdlbnQobm9uY2UpCiAgICByZXR1cm4gMAoKZGVmIGluc3RhbGwoKToKICAgICIiIlJlZ2lzdGVy
>> "%DEST%\netpro_launcher.py.b64" echo IG5ldHBybzovLyBmb3IgdGhlIGN1cnJlbnQgdXNlciBvbmx5IChIS0NVLCBubyBhZG1pbikuIiIi
>> "%DEST%\netpro_launcher.py.b64" echo CiAgICBpZiBvcy5uYW1lICE9ICJudCI6CiAgICAgICAgcHJpbnQoIlByb3RvY29sIHJlZ2lzdHJh
>> "%DEST%\netpro_launcher.py.b64" echo dGlvbiBpcyBXaW5kb3dzLW9ubHkuIikKICAgICAgICByZXR1cm4gMQogICAgaW1wb3J0IHdpbnJl
>> "%DEST%\netpro_launcher.py.b64" echo ZwogICAgcHl0aG9udyA9IHN5cy5leGVjdXRhYmxlCiAgICBpZiBweXRob253Lmxvd2VyKCkuZW5k
>> "%DEST%\netpro_launcher.py.b64" echo c3dpdGgoInB5dGhvbi5leGUiKToKICAgICAgICBjYW5kID0gcHl0aG9ud1s6LWxlbigicHl0aG9u
>> "%DEST%\netpro_launcher.py.b64" echo LmV4ZSIpXSArICJweXRob253LmV4ZSIKICAgICAgICBpZiBvcy5wYXRoLmlzZmlsZShjYW5kKToK
>> "%DEST%\netpro_launcher.py.b64" echo ICAgICAgICAgICAgcHl0aG9udyA9IGNhbmQKICAgIGNtZCA9ICciJXMiICIlcyIgIiUlMSInICUg
>> "%DEST%\netpro_launcher.py.b64" echo KHB5dGhvbncsIG9zLnBhdGguYWJzcGF0aChfX2ZpbGVfXykpCiAgICB3aXRoIHdpbnJlZy5DcmVh
>> "%DEST%\netpro_launcher.py.b64" echo dGVLZXkod2lucmVnLkhLRVlfQ1VSUkVOVF9VU0VSLCByIlNvZnR3YXJlXENsYXNzZXNcbmV0cHJv
>> "%DEST%\netpro_launcher.py.b64" echo IikgYXMgazoKICAgICAgICB3aW5yZWcuU2V0VmFsdWVFeChrLCAiIiwgMCwgd2lucmVnLlJFR19T
>> "%DEST%\netpro_launcher.py.b64" echo WiwgIlVSTDpOZXRQcm8gUHJvdG9jb2wiKQogICAgICAgIHdpbnJlZy5TZXRWYWx1ZUV4KGssICJV
>> "%DEST%\netpro_launcher.py.b64" echo UkwgUHJvdG9jb2wiLCAwLCB3aW5yZWcuUkVHX1NaLCAiIikKICAgIHdpdGggd2lucmVnLkNyZWF0
>> "%DEST%\netpro_launcher.py.b64" echo ZUtleSh3aW5yZWcuSEtFWV9DVVJSRU5UX1VTRVIsCiAgICAgICAgICAgICAgICAgICAgICAgICAg
>> "%DEST%\netpro_launcher.py.b64" echo ciJTb2Z0d2FyZVxDbGFzc2VzXG5ldHByb1xzaGVsbFxvcGVuXGNvbW1hbmQiKSBhcyBrOgogICAg
>> "%DEST%\netpro_launcher.py.b64" echo ICAgIHdpbnJlZy5TZXRWYWx1ZUV4KGssICIiLCAwLCB3aW5yZWcuUkVHX1NaLCBjbWQpCiAgICBw
>> "%DEST%\netpro_launcher.py.b64" echo cmludCgiTmV0UHJvIHByb3RvY29sIHJlZ2lzdGVyZWQgZm9yIHRoaXMgV2luZG93cyB1c2VyIChu
>> "%DEST%\netpro_launcher.py.b64" echo byBhZG1pbiBuZWVkZWQpLiIpCiAgICBwcmludCgiR28gYmFjayB0byB0aGUgTmV0UHJvIHBhZ2Ug
>> "%DEST%\netpro_launcher.py.b64" echo YW5kIHByZXNzIHRoZSBhdXRvLXN0YXJ0IGJ1dHRvbi4iKQogICAgcmV0dXJuIDAKCmRlZiB1bmlu
>> "%DEST%\netpro_launcher.py.b64" echo c3RhbGwoKToKICAgIGlmIG9zLm5hbWUgIT0gIm50IjoKICAgICAgICByZXR1cm4gMQogICAgaW1w
>> "%DEST%\netpro_launcher.py.b64" echo b3J0IHdpbnJlZwogICAgZm9yIHN1YiBpbiAociJTb2Z0d2FyZVxDbGFzc2VzXG5ldHByb1xzaGVs
>> "%DEST%\netpro_launcher.py.b64" echo bFxvcGVuXGNvbW1hbmQiLAogICAgICAgICAgICAgICAgciJTb2Z0d2FyZVxDbGFzc2VzXG5ldHBy
>> "%DEST%\netpro_launcher.py.b64" echo b1xzaGVsbFxvcGVuIiwKICAgICAgICAgICAgICAgIHIiU29mdHdhcmVcQ2xhc3Nlc1xuZXRwcm9c
>> "%DEST%\netpro_launcher.py.b64" echo c2hlbGwiLAogICAgICAgICAgICAgICAgciJTb2Z0d2FyZVxDbGFzc2VzXG5ldHBybyIpOgogICAg
>> "%DEST%\netpro_launcher.py.b64" echo ICAgIHRyeToKICAgICAgICAgICAgd2lucmVnLkRlbGV0ZUtleSh3aW5yZWcuSEtFWV9DVVJSRU5U
>> "%DEST%\netpro_launcher.py.b64" echo X1VTRVIsIHN1YikKICAgICAgICBleGNlcHQgT1NFcnJvcjoKICAgICAgICAgICAgcGFzcwogICAg
>> "%DEST%\netpro_launcher.py.b64" echo cHJpbnQoIk5ldFBybyBwcm90b2NvbCB1bnJlZ2lzdGVyZWQuIFlvdSBtYXkgZGVsZXRlIHRoZSBO
>> "%DEST%\netpro_launcher.py.b64" echo ZXRQcm8gZm9sZGVyLiIpCiAgICByZXR1cm4gMAoKaWYgX19uYW1lX18gPT0gIl9fbWFpbl9fIjoK
>> "%DEST%\netpro_launcher.py.b64" echo ICAgIGFyZyA9IHN5cy5hcmd2WzFdIGlmIGxlbihzeXMuYXJndikgPiAxIGVsc2UgIiIKICAgIGlm
>> "%DEST%\netpro_launcher.py.b64" echo IGFyZyA9PSAiLS1pbnN0YWxsIjoKICAgICAgICBzeXMuZXhpdChpbnN0YWxsKCkpCiAgICBpZiBh
>> "%DEST%\netpro_launcher.py.b64" echo cmcgPT0gIi0tdW5pbnN0YWxsIjoKICAgICAgICBzeXMuZXhpdCh1bmluc3RhbGwoKSkKICAgIHN5
>> "%DEST%\netpro_launcher.py.b64" echo cy5leGl0KGhhbmRsZV91cmwoYXJnKSkK
certutil -decode -f "%DEST%\netpro_launcher.py.b64" "%DEST%\netpro_launcher.py" >nul
del "%DEST%\netpro_launcher.py.b64"
%PY% "%DEST%\netpro_launcher.py" --install
if errorlevel 1 goto failed
> "%LOCALAPPDATA%\NetPro\NetPro-Uninstall.bat" echo @echo off
>> "%LOCALAPPDATA%\NetPro\NetPro-Uninstall.bat" echo %PY% "%%LOCALAPPDATA%%\NetPro\agent\netpro_launcher.py" --uninstall
>> "%LOCALAPPDATA%\NetPro\NetPro-Uninstall.bat" echo pause
echo.
echo [OK] Setup finished. Go back to the NetPro page and press:
echo      the auto-start button. Windows or your browser may ask
echo      once to confirm opening NetPro - that is a security
echo      prompt nobody can bypass. Allow it, and pairing is
echo      automatic after that. No codes to copy, no BAT to run.
goto end
:failed
echo [ERROR] Setup failed. Nothing was registered. Try running it again.
:end
echo.
echo Press any key to close.
pause >nul
endlocal
