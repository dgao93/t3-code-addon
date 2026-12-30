# T3 add-on

For T3 Code on Windows: several chats side by side, groups in the sidebar, a small box that shows how full a chat is, and a bar that shows how much of your weekly AI limits is used.

## Before you install

- It installs Python, Node and Git if they are missing, and changes T3's own program file. T3's original is kept.
- **[Read what it changes and what it reads](https://github.com/dgao93/t3-code-addon/blob/setup/READ%20ME%20FIRST.txt)**. It is one page.
- The line below runs a program from this page on your PC. A signature check covers the add-on and its updates, but not this first step. So paste the line only if you trust whoever runs this page.

## Install

1. Install T3 Code, open it once, and sign in.
2. Press the Windows key, type `PowerShell` and press Enter. Do not run it as administrator.
3. Paste this line and press Enter:

```
irm https://raw.githubusercontent.com/dgao93/t3-code-addon/setup/install.ps1 | iex
```

4. Follow the window. It takes about 10 minutes, and ends with "All set".

## Update

Press the Windows key, type `Update T3 add-on` and press Enter. Only versions with the right signature go in, and one that does not work on your PC is taken out again.

## Remove

Open the folder `T3 add-on setup` in your user folder, then `Remove T3 add-on`. T3 goes back to how it was shipped, and your own settings come back. Python, Node and Git stay, and so does the folder `.startup-helpers` in your user folder.

## Good to know

- Made for T3 Code in English on Windows, and tried with the T3 release named in `version.json`. A newer T3 can need a newer add-on.
- It is one person's own project. It does not come from the makers of T3 Code, nor from Anthropic, OpenAI or Google, whose names and logos are their own.
- Some of its small drawings are from Lucide and Feather. Their licences are at the end of this page.
- It comes as it is, without a promise that it works or is kept up. Use it at your own risk.
- This branch holds the finished add-on, one commit per version, made by a program: `t3-split/` is the add-on, `t3-usage-bar/` the usage reading, `version.json` the checksum of every file, and `version.json.sig` its signature. A download of it is not an install.

## Licences of the drawings

**Lucide: ISC License.** Copyright (c) Lucide Contributors.

Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

**Feather, which part of Lucide comes from: MIT License.** Copyright (c) Cole Bemis.

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
