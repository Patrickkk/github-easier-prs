# github-easier-prs

A Chromium extension (Chrome, Vivaldi, Edge) for reviewing GitHub pull requests from the keyboard.

## What it does

On a pull request's changed files page:

| Keys | What happens |
| --- | --- |
| <kbd>Ctrl</kbd> + <kbd>Space</kbd> | When the end of the top file is on screen: mark it as viewed and jump to the next unviewed file. Otherwise scroll down one page. A line cut off at the bottom edge becomes the first line of the next page. |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Space</kbd> | Mark the top file as viewed right away and jump to the next unviewed file. For generated files you don't need to read. |
| <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>Space</kbd> | Mark every unviewed file from the top of the pull request down to where you are as viewed. The file at the top of the screen counts only when its end is on screen; then it jumps to the next unviewed file. Otherwise you stay where you are. For when you scrolled through files without marking them. |

Files that are already viewed are skipped. The shortcuts do nothing while you type in a comment box.

In the settings you can also:

- list file patterns that are always marked as viewed, such as `*.Designer.cs`. They use `.gitignore` rules: without a `/` the pattern matches the file name in any folder, with a `/` it matches from the repository root (`src/Generated/**`, `**/Migrations/*.cs`). If you un-mark such a file by hand, it stays un-marked until you reload the page.
- turn off line wrapping in diffs, so wide files scroll sideways instead. In split view each side gets its own scrollbar, and the two sides scroll together, like VS Code's side-by-side diff. A side whose lines all fit stays put. The scrollbars stick to the bottom of the window while the file is on screen. A horizontal wheel or trackpad swipe over the code, or <kbd>Shift</kbd> + wheel, scrolls both sides too.

It's tested on GitHub's classic diff page at `/pull/N/files`, in both unified and split view. GitHub also has a newer diff page at `/pull/N/changes` (the "Try the new experience" button). The extension has selectors for it, but they haven't been tested there yet, and its split view doesn't get the side-by-side scrollbars.

## Install

1. Open `vivaldi://extensions` (or `chrome://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and pick this folder.
4. Click the extension's toolbar button to open its settings.

After changing the code, click the reload icon on the extension's card and reload the GitHub tab.

If <kbd>Ctrl</kbd> + <kbd>Space</kbd> does nothing, check that the browser or Windows doesn't use it already: Vivaldi under Settings → Keyboard, Windows under the input-language switching keys.
