@echo off
rem The app: the collection as cards in a window of its own. Builds what is missing, starts the server, opens the window.
node "%~dp0tools\app.mjs" %*
