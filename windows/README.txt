Sirdar Studio for Windows
=========================

Start
  1. Copy the whole folder to your computer, for example to the desktop.
     If you got it as a zip file, unpack the zip file first.
  2. Double-click start.cmd.
     Windows may ask whether you want to run the file, because it was
     downloaded from the internet. Choose to run it.
  3. Your browser opens http://localhost:8642/ with Sirdar Studio.

Stop
  Close the black window that start.cmd opened.

Good to know
  - Works in Chrome, Edge and Firefox. Windows 10 or later.
  - Nothing is installed. start.cmd runs server.ps1, a small script that
    uses the web server built into Windows. You can open it in Notepad
    and read what it does.
  - The app can be reached from this computer only, not from the network.
  - Your diagrams are stored in your web browser, for this address. They
    stay when you close the app, and when you replace this folder with a
    newer version. They are not stored in this folder: another browser
    or another computer has its own diagrams. Use Export to move them.
  - If port 8642 is taken by another program, start.cmd says so and stops.

Sirdar Studio is open source under the Apache License 2.0, see LICENSE.
Source code: https://github.com/nemegrod/sirdar-studio
