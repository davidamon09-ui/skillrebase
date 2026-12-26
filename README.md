# SkillRebase

**Keep your local edits when an Agent Skill gets an update.**

You changed the writing style in `SKILL.md` and added a client glossary. The new version changes the output format and ships an updated reference file. SkillRebase shows both folders side by side, combines independent edits when you have a common base, and asks you to resolve conflicts before exporting a new ZIP.

**[Download SkillRebase and source (.zip)](https://github.com/davidamon09-ui/skillrebase/archive/refs/heads/main.zip)** · [Quick start](#quick-start) · [Command line](#command-line) · [Agent Skill](#agent-skill) · [MIT license](LICENSE)

Unzip the download and open **[SkillRebase.html](SkillRebase.html)** from your computer in a desktop browser. The app runs offline in a single file. You can move it out of the folder. You only need Node.js for the optional command line, skill or build.

![A skill update with five files and an unresolved conflict between two title length limits](overview.png)

## Quick start

1. Open the built-in **clip-notes** example. The local title limit is 34 characters. The update proposes 42.
2. In **references/style.md**, select **Use Local** to keep 34. Or use **Edit text** to enter a different limit.
3. Select **clip-notes/SKILL.md**. The combined result keeps *English (UK)* from the local copy and requests a *table of timestamps and quotes* from the update.
4. Check the new and local-only files. Choose **Download ZIP** and inspect the result in a separate folder. **Download report** saves the decisions and paths without the file contents.

![Combined SKILL.md preserving the local language choice and the incoming table format](merge.png)

## Choose the right folders

| Input | What to select |
| --- | --- |
| **Local copy** | The folder you currently use, including local scripts, instructions and references. |
| **Update** | A fresh, unpacked copy of the proposed update. |
| **Common base** | Optional. The unmodified version that both copies started from. Omit it if you are unsure. |

Choose a single skill folder containing `SKILL.md` or a collection of skill folders. Use dedicated directories without secrets. Changing any source resets earlier decisions.

### How decisions work

- **Two folders.** Different versions of the same file require a choice. Files found on only one side are kept by default.
- **Three folders.** A change on one side wins when the other still matches the base. Separate line edits can be combined. Overlaps and one-sided deletions need review.
- **Manual edits.** Choose either complete file or write a draft. The draft uses LF line endings. Large and binary files are handled as complete files.

SkillRebase matches skills by the name in YAML front matter. Two unrelated publishers can use the same name. Check where each copy came from before merging. Duplicate skill names in one collection, nested skills and conflicting file paths can block the export.

### What to review before installing

The browser reads your selected files locally. The app never installs or executes a supplied skill. Review all scripts and automatic merges, including changes on different lines that may contradict each other. Check the omissions list. Hidden files, some key files and unrelated files may be skipped. This is not a secrets scanner.

The browser cannot reliably identify symlinks or preserve executable bits. Check file permissions after extracting. Each source allows 2,500 included files and 32 MB. Text previews stop at 500 KB. Download before closing the tab.

## Command line

The CLI provides a **read-only comparison**. Install dependencies once from the repository root, then supply two or three folders.

```sh
npm ci --ignore-scripts --legacy-peer-deps
node cli.mjs ./local ./update
node cli.mjs ./local ./update ./base > review.json
```

The JSON contains paths, sizes, statuses and proposed choices. The CLI skips symbolic links. Exit code 1 flags unresolved files, warnings or omissions. Exit code 2 means an error. Use the browser to resolve conflicts and export files.

## Agent Skill

The optional [SkillRebase Skill](https://github.com/davidamon09-ui/skillrebase/raw/refs/heads/main/SkillRebase-Skill.zip) contains the [instructions](skill.md.txt), a license and a bundled Node.js script. Extract it and inspect the contents before adding the `skillrebase` folder to a compatible agent’s skills directory. From that folder, substitute `node scripts/run.cjs` for `node cli.mjs` in the examples above. The bundle needs no npm install. Your agent’s data settings apply when you give it files.

## Build and contribute

Use Node.js 22.16 or later. Run these commands from the repository root.

```sh
npm ci --ignore-scripts --legacy-peer-deps
npm test
npm run build
```

The [13 tests](core.test.mjs) cover the shared [processing logic](core.mjs). The build writes the standalone app and skill to `release/`. The copies at the repository root are ready to use.

[Report an issue](https://github.com/davidamon09-ui/skillrebase/issues/new) with your browser or Node version, a minimal synthetic example, and the expected and actual output. Please leave private files and access tokens out of reports. For changes to the processing logic, include a regression test.

[MIT](LICENSE) · Third-party notices are available under **How to use → Software licenses**.

