import { useState, useMemo } from 'react';
import {
  Share2Icon,
  CheckIcon,
  FileTextIcon,
  StackIcon,
  Cross2Icon,
  UploadIcon,
  Pencil1Icon,
} from '@radix-ui/react-icons';
import {
  mount,
  Frame,
  Pick,
  Download,
  Empty,
  Pager,
  Modal,
  Tabs,
  save,
  zip,
  useTask,
} from './ui.jsx';
import { string, encode, allowed, catalog, plan, resolved, summary, hunks } from './core.mjs';
import { audit, isScript } from './audit.mjs';
import { fetchUpdate } from './github.mjs';
import { listVersions, saveVersion, restoreVersion, removeVersion } from './history.mjs';
const main =
  '---\nname: clip-notes\ndescription: Create chapters from an interview.\n---\n\n# Editing notes\n\nLanguage: English\n\nWrite a list of timestamps.\n';
const baseText = 'Time format: MM:SS\nTitle: 50 characters\nLanguage: English\n';
function sample(i) {
  const versions = [
    main.replace('English', 'English (UK)'),
    main.replace('list of timestamps', 'table of timestamps and quotes'),
    main,
  ];
  const files = [
    ['SKILL.md', versions[i]],
    ['references/style.md', baseText.replace('50', ['34', '42', '50'][i])],
    ['assets/template.txt', 'Start | Chapter\n'],
  ];
  if (i === 1) files.push(['references/export.md', 'Format chapters as HH:MM:SS.\n']);
  if (i === 0) files.push(['references/client.md', 'Preserve product name spelling.\n']);
  return {
    ...catalog(files.map(([p, s]) => [p, encode(s)])),
    folder: ['My project', 'New version', 'Original'][i],
  };
}
const samples = [0, 1, 2].map(sample);
const titles = ['Local copy', 'Update', 'Common base'];
const states = {
  same: 'Identical',
  conflict: 'Conflict',
  local: 'Local',
  update: 'Update',
  remove: 'Deletion',
  merged: 'Merged',
};
const labels = { local: 'Local', incoming: 'Update', merged: 'Merged', manual: 'Draft' };
async function ingest(files) {
  let size = 0;
  const entries = [],
    ignored = [];
  if (!files[0]?.webkitRelativePath) throw Error('Choose a skill folder.');
  const folder = files[0].webkitRelativePath.split('/')[0];
  for (const f of files) {
    const rel = f.webkitRelativePath.slice(folder.length + 1);
    if (!allowed(rel)) {
      ignored.push(rel);
      continue;
    }
    if ((size += f.size) > 32e6 || entries.length >= 2500)
      throw Error('Choose a smaller folder (32 MB and 2,500 files maximum).');
    entries.push([rel, new Uint8Array(await f.arrayBuffer())]);
  }
  const cat = catalog(entries);
  return { ...cat, folder, ignored: cat.ignored.concat(ignored) };
}
function Compare({ row, decide }) {
  const [edit, start] = useState(false),
    [draft, setDraft] = useState('');
  const [left, right] = [string(row.local), string(row.incoming)];
  const diffs = useMemo(() => {
    if (left === null || right === null) return [new Set(), new Set()];
    const a = left.split('\n'),
      b = right.split('\n');
    return [hunks(a, b), hunks(b, a)].map(
      (arr) =>
        new Set(
          arr?.flatMap((h) => Array.from({ length: h.end - h.start }, (_, i) => h.start + i)),
        ),
    );
  }, [left, right]);
  function field(key, s, index) {
    const bytes = row[key],
      active = row.choice === key;
    return (
      <div
        className={
          'rounded-xl overflow-hidden border ' +
          (active ? 'border-[var(--accent)]' : 'border-[var(--border)]')
        }
      >
        <div className={'spread py-2 px-3 text-sm ' + (active ? 'wash' : 'bg-[var(--soft)]')}>
          <b>{labels[key]}</b>
          {bytes ? <span className="mono">{bytes.length} B</span> : 'Missing'}
        </div>
        <pre className="mono min-h-[92px] max-h-[276px] overflow-auto py-2">
          {s !== null && s.split('\n').length <= 4000 ? (
            s.split('\n').map((t, i) => (
              <div key={i} className={'px-3 ' + (diffs[index].has(i) ? 'wash' : '')}>
                {t || ' '}
              </div>
            ))
          ) : (
            <span className="block p-3 muted">
              {bytes ? 'Binary file or too large to preview' : 'Absent in this version'}
            </span>
          )}
        </pre>
        <button
          className={'stripe w-full !rounded-none btn ' + (active ? 'primary' : '')}
          aria-pressed={active}
          onClick={() => decide({ choice: key })}
        >
          {active && <CheckIcon />}
          {!bytes ? 'Omit file' : 'Use ' + labels[key]}
        </button>
      </div>
    );
  }
  const result = string(row[row.choice]);
  return (
    <section data-comparison className="stripe pads space-y-4">
      <div className="spread">
        <h3>{row.path}</h3>
        {(left !== null || right !== null) && (
          <button
            className="link"
            onClick={() => {
              setDraft(result ?? left ?? right);
              start(true);
            }}
          >
            <Pencil1Icon />
            Edit text
          </button>
        )}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {field('local', left, 0)}
        {field('incoming', right, 1)}
      </div>
      {row.merged && (
        <button
          className={'btn ' + (row.choice === 'merged' ? 'primary' : '')}
          onClick={() => decide({ choice: 'merged' })}
        >
          {row.choice === 'merged' && <CheckIcon />}Use merged text
        </button>
      )}
      {row.manual && (
        <button className="link ml-2" onClick={() => decide({ choice: 'manual' })}>
          Select draft
        </button>
      )}
      {row.base && (
        <details className="text-sm">
          <summary>Show common base</summary>
          <pre className="mono mt-2 max-h-52 overflow-auto">
            {string(row.base) ?? 'Binary file or too large'}
          </pre>
        </details>
      )}
      {row.choice && (
        <div className="rounded-xl bg-[var(--soft)] p-3">
          <strong className="text-sm">
            Export · {row[row.choice] ? labels[row.choice] : 'File omitted'}
          </strong>
          {['manual', 'merged'].includes(row.choice) && (
            <pre className="mono mt-2 max-h-60 overflow-auto">{result}</pre>
          )}
        </div>
      )}
      {edit && (
        <Modal title={'Edit text · ' + row.file} close={() => start(false)}>
          <textarea
            className="mono"
            aria-label="Custom draft"
            rows={12}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <p className="text-sm muted">
            This changes only your export draft. Line endings will use LF.
          </p>
          <button
            className="btn primary"
            onClick={() => {
              decide({ choice: 'manual', manual: encode(draft.replace(/\r\n?/g, '\n')) });
              start(false);
            }}
          >
            Use draft
          </button>
        </Modal>
      )}
    </section>
  );
}
function ImportDialog({ close, done }) {
  const [repo, changeRepo] = useState(''),
    [folder, changeFolder] = useState(''),
    [ref, changeRef] = useState(''),
    task = useTask();
  return (
    <Modal
      title="Import a public GitHub update"
      close={() => {
        if (!task.busy) close();
      }}
    >
      <p>
        GitHub receives the repository, ref and file requests. Local files stay on your device.
        Importing replaces the Update slot and resets review choices.
      </p>
      {[
        [repo, changeRepo, 'Public repository', 'owner/repository'],
        [folder, changeFolder, 'Skill folder (optional)', 'skills/example'],
        [ref, changeRef, 'Branch or commit (optional)', 'HEAD'],
      ].map(([value, setValue, label, hint]) => (
        <label key={label} className="block text-sm">
          {label}
          <input
            type="text"
            className="block w-full p-2 mt-1 border rounded-lg mono"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={hint}
            disabled={task.busy}
          />
        </label>
      ))}
      <p className="muted text-sm">
        Up to 40 files and 32 MB. No login, tokens or private repositories. Check publisher and
        source before using scripts.
      </p>
      {task.error && (
        <p role="alert" className="msg">
          {task.error}
        </p>
      )}
      <button
        disabled={!repo.trim() || task.busy}
        className="btn primary"
        onClick={() => task.run(async () => done(await fetchUpdate(repo, folder, ref)))}
      >
        {task.busy ? 'Loading files…' : 'Import update'}
      </button>
    </Modal>
  );
}
function App() {
  const [dialog, setDialog] = useState(''),
    [versions, list] = useState([]),
    [title, nameVersion] = useState(''),
    [pendingDelete, askDelete] = useState(null);
  const historyTask = useTask();
  const [cats, load] = useState(samples),
    [updates, update] = useState(new Map()),
    [current, select] = useState('');
  const [filter, show] = useState('all'),
    [page, set] = useState(0);
  const demo = cats.some((c) => samples.includes(c)),
    task = useTask();
  const result = useMemo(() => {
    try {
      return { rows: cats[0] && cats[1] ? plan(...cats) : [] };
    } catch (e) {
      return { rows: [], error: e.message };
    }
  }, [cats]);
  const rows = useMemo(
    () => result.rows.map((r) => ({ ...r, ...updates.get(r.path) })),
    [updates, result],
  );
  const findings = useMemo(() => audit(rows), [rows]);
  const open = rows.filter((r) => !r.choice);
  const filtered =
    filter === 'all' ? rows : filter === 'open' ? open : rows.filter((r) => r.status !== 'same');
  const section = filtered.slice(page * 12, (page + 1) * 12);
  const currentRow =
    section.find((r) => r.path === current) || section.find((r) => !r.choice) || section[0];
  const notes = cats.flatMap((c, i) =>
    !c
      ? []
      : [...c.warnings, ...c.ignored.map((f) => 'Skipped · ' + f)].map(
          (t) => titles[i] + ' · ' + t,
        ),
  );
  function refresh(arr) {
    load(arr);
    update(new Map());
    select('');
    set(0);
    show('all');
  }
  function change(index, files) {
    task.run(async () => {
      const next = demo ? [] : [...cats];
      next[index] = files ? await ingest(files) : undefined;
      refresh(next);
    });
  }
  function decide(values) {
    const map = new Map(updates);
    map.set(currentRow.path, { ...map.get(currentRow.path), ...values });
    update(map);
    select(currentRow.path);
    task.reset();
    if (filter === 'open') set(0);
  }
  function reveal(path) {
    show('all');
    set(Math.max(0, Math.floor(rows.findIndex((r) => r.path === path) / 12)));
    select(path);
    setDialog('');
    requestAnimationFrame(() =>
      document.querySelector('[data-comparison]')?.scrollIntoView({ block: 'start' }),
    );
  }
  function exportFiles() {
    task.run(() => {
      zip('SkillRebase.zip', resolved(rows));
      setDialog('');
    });
  }
  function download() {
    if (findings.length) setDialog('review');
    else exportFiles();
  }
  function history() {
    task.run(async () => {
      list(await listVersions());
      askDelete(null);
      historyTask.reset();
      setDialog('versions');
    });
  }
  function auditList() {
    return (
      <div className="max-h-60 overflow-y-auto divide-y">
        {findings.slice(0, 200).map((x, i) => (
          <div key={i} className="py-2 text-sm space-y-1">
            <p>{x.message}</p>
            <div className="line">
              <button className="link mono text-left" onClick={() => reveal(x.path)}>
                {x.path}
                {x.line ? ' · line ' + x.line : ''}
              </button>
              {x.otherPath && (
                <button className="link" onClick={() => reveal(x.otherPath)}>
                  Other file
                </button>
              )}
              {x.target && rows.some((r) => r.path === x.target) && (
                <button className="link" onClick={() => reveal(x.target)}>
                  Review missing file
                </button>
              )}
            </div>
          </div>
        ))}
        {findings.length > 200 && <p>First 200 shown. Download the report for the full list.</p>}
      </div>
    );
  }
  function manifest() {
    save(
      'SkillRebase-report.json',
      JSON.stringify({ files: summary(rows), notes, findings, github: cats[1]?.source }, null, 2),
      'application/json',
    );
  }
  return (
    <Frame
      name="SkillRebase"
      tag="Agent Skills"
      icon={Share2Icon}
      title="Review skill updates"
      caption="Compare local edits with an update and export your choices in a new ZIP."
      task={task}
      demo={demo}
      onReset={() => refresh(samples)}
      actions={
        <>
          <button disabled={!rows.length} className="btn" onClick={manifest}>
            <FileTextIcon />
            Download report
          </button>
          <Download disabled={!rows.length || !!open.length} click={download}>
            Download ZIP
          </Download>
        </>
      }
      help={
        <ol className="list-decimal space-y-3 pl-5">
          <li>
            Choose the local folder and the incoming version. Each can hold one or several skills.
            The name in the YAML front matter determines the exported folder.
          </li>
          <li>
            Optionally add the common base, the version you started from before making local edits.
            Without it, you decide which version of each differing file to keep.
          </li>
          <li>
            Select a file to compare highlighted lines. Examine new scripts and automatic merges.
            Pick a version or write your own draft.
          </li>
          <li>
            Resolve conflicts before exporting a ZIP. The report lists paths and decisions without
            file contents.
          </li>
          <li>
            Use dedicated folders without private data. Some hidden files, key files and unrelated
            files are skipped. The browser cannot preserve Unix permissions or reliably identify
            symlinks. Review all scripts yourself.
          </li>
        </ol>
      }
    >
      <aside className="space-y-4">
        <section className="panel overflow-hidden">
          <div className="hero-pane pads">
            <div className="line mb-3">
              <StackIcon />
              <span className="micro text-[var(--light)]">Sources</span>
            </div>
            <h2>Choose versions</h2>
            <p className="text-sm opacity-80 mt-1">
              Choose folders containing one or more SKILL.md files.
            </p>
          </div>
          <div className="px-5 divide-y">
            {titles.map((title, i) => (
              <div key={title} className="py-4">
                <div className="spread text-sm mb-1">
                  <strong>{title}</strong>
                  {i === 2 && <span className="chip chipgray">Optional</span>}
                </div>
                <div className="spread">
                  <div>
                    <p className="text-sm">{cats[i]?.folder || 'No folder selected'}</p>
                    {cats[i] && (
                      <p className="muted text-xs mt-1">
                        {cats[i].skills.size} {cats[i].skills.size === 1 ? 'Skill' : 'Skills'}
                      </p>
                    )}
                  </div>
                  <div className="line !gap-1">
                    {i === 2 && cats[i] && (
                      <button
                        aria-label="Remove base"
                        className="icon"
                        onClick={() => (demo ? refresh(samples.slice(0, 2)) : change(i, null))}
                      >
                        <Cross2Icon />
                      </button>
                    )}
                    <Pick
                      id={'source' + i}
                      folder
                      disabled={task.busy}
                      styleName="btn !px-2.5 !py-1.5"
                      onPick={(f) => change(i, f)}
                    >
                      <UploadIcon />
                      Choose
                    </Pick>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
        <div className="panel pads space-y-2">
          <h3>{cats[2] ? 'Three-way review' : 'Two-way review'}</h3>
          <p className="muted text-sm">
            {cats[2]
              ? 'Separate edits are combined. You decide how to handle overlapping edits and deletions.'
              : 'Choose a version whenever both folders contain a file with different contents.'}
          </p>
          <p className="muted text-sm">
            Review new scripts before using them. Exporting never installs or runs a skill.
          </p>
        </div>
        <div className="panel pads text-sm space-y-3">
          <h2>Sources &amp; history</h2>
          <button className="btn w-full" disabled={task.busy} onClick={() => setDialog('github')}>
            Import from GitHub
          </button>
          <button className="btn w-full" disabled={task.busy} onClick={history}>
            Version history
          </button>
          <p className="muted">Snapshots stay in this browser. You choose what to save.</p>
        </div>
      </aside>
      <section className="panel overflow-hidden">
        <div className="pads space-y-4">
          <div className="spread">
            <h2>File comparison</h2>
            {rows.length > 0 && (
              <span className={'chip ' + (open.length ? 'warn' : 'wash')} role="status">
                {open.length
                  ? open.length + ' unresolved'
                  : findings.length
                    ? 'Review before export'
                    : 'Ready to export'}
              </span>
            )}
          </div>
          <Tabs
            values={{
              all: 'All (' + rows.length + ')',
              changed: 'Changed (' + rows.filter((r) => r.status !== 'same').length + ')',
              open: 'Open (' + open.length + ')',
            }}
            value={filter}
            onChange={(f) => {
              show(f);
              set(0);
              select('');
            }}
          />
          {result.error && (
            <p className="msg" role="alert">
              {result.error}
            </p>
          )}
          {!!findings.length && (
            <details
              className="msg"
              open={findings.some((x) => x.kind === 'script' || x.kind === 'reference')}
            >
              <summary>
                Review selection · {findings.length}{' '}
                {findings.length === 1 ? 'warning' : 'warnings'}
              </summary>
              <p className="text-sm mt-2">
                Checks cover selected files. Unresolved files are left out.
              </p>
              {auditList()}
            </details>
          )}
          {notes.length > 0 && (
            <details className="msg max-h-56 overflow-y-auto">
              <summary>{notes.length} warnings and omissions to review</summary>
              {notes.map((n, i) => (
                <p key={i}>{n}</p>
              ))}
            </details>
          )}
        </div>
        {section.map((r) => (
          <button
            key={r.path}
            aria-pressed={currentRow === r}
            onClick={() => select(r.path)}
            className={
              'w-full text-left stripe grid gap-2 sm:gap-4 grid-cols-[1fr_auto] items-center px-4 sm:px-6 py-3 ' +
              (currentRow === r ? 'wash' : 'hover:bg-[var(--soft)]')
            }
          >
            <div className="flex items-center gap-2">
              <FileTextIcon />
              <span className="mono">{r.path}</span>
              {isScript(r.path, r.incoming) && r.incoming && r.status !== 'same' && (
                <span className="chip warn">{r.local ? 'Script change' : 'New script'}</span>
              )}
            </div>
            <span
              className={
                'chip ' + (!r.choice ? 'warn' : currentRow === r ? 'bg-white' : 'chipgray')
              }
            >
              {r.choice && <CheckIcon />}
              {r.choice === 'manual'
                ? 'Draft'
                : r.choice && !r[r.choice]
                  ? 'Omitted'
                  : r.choice && (['conflict', 'remove'].includes(r.status) || updates.has(r.path))
                    ? labels[r.choice]
                    : states[r.status]}
            </span>
          </button>
        ))}
        <Pager
          page={page}
          count={filtered.length}
          per={12}
          set={(p) => {
            set(p);
            select(filtered[p * 12].path);
          }}
        />
        {currentRow ? (
          <Compare key={currentRow.path} row={currentRow} decide={decide} />
        ) : (
          <Empty>
            {!rows.length
              ? 'Choose a local folder and an update to compare.'
              : 'No files in this selection.'}
          </Empty>
        )}
      </section>
      {dialog === 'github' && (
        <ImportDialog
          close={() => setDialog('')}
          done={(cat) => {
            const next = demo ? [] : [...cats];
            next[1] = cat;
            refresh(next);
            setDialog('');
          }}
        />
      )}
      {dialog === 'review' && (
        <Modal title="Review before export" close={() => setDialog('')}>
          <p>Inspect these files and resolve accidental changes. Nothing in the ZIP runs here.</p>
          {auditList()}
          <button className="btn primary" onClick={exportFiles}>
            Download reviewed ZIP
          </button>
        </Modal>
      )}
      {dialog === 'versions' && (
        <Modal title="Version history" close={() => setDialog('')}>
          <p>
            Save a complete selection locally, including scripts and file contents. Anyone using
            this browser profile may be able to read it. Keep a separate backup.
          </p>
          <label className="block text-sm">
            Version name
            <input
              type="text"
              value={title}
              onChange={(e) => nameVersion(e.target.value)}
              maxLength={70}
              placeholder="Before editing references"
              className="block w-full mt-1 p-2 border rounded-lg"
            />
          </label>
          <button
            className="btn primary"
            disabled={!title.trim() || !rows.length || !!open.length || historyTask.busy}
            onClick={() =>
              historyTask.run(async () => {
                await saveVersion(resolved(rows), title.trim());
                list(await listVersions());
                nameVersion('');
              })
            }
          >
            Save snapshot
          </button>
          {!!open.length && <p className="muted text-sm">Resolve pending files before saving.</p>}
          {historyTask.error && (
            <p role="alert" className="msg">
              {historyTask.error}
            </p>
          )}
          {!versions.length && <p className="muted">No saved versions in this browser yet.</p>}
          {versions.length > 0 && (
            <p className="muted text-sm">
              Restore replaces the Local copy and resets review choices. It leaves files on disk
              untouched. Saved ZIPs reflect the exact selection at save time.
            </p>
          )}
          {versions.map((v) => (
            <div key={v.id} className="stripe pt-3 space-y-2">
              <strong>{v.name}</strong>
              <div className="text-sm muted">
                {new Date(v.time).toLocaleString()} · {v.count} files
              </div>
              <div className="line">
                <button
                  className="btn"
                  onClick={() =>
                    historyTask.run(async () => {
                      const { source } = await restoreVersion(v.id);
                      refresh([source, ...(demo ? [] : cats.slice(1))]);
                      setDialog('');
                    })
                  }
                >
                  Restore as local
                </button>
                <button
                  className="link"
                  onClick={() =>
                    historyTask.run(async () =>
                      zip('SkillRebase-' + v.id + '.zip', (await restoreVersion(v.id)).files),
                    )
                  }
                >
                  Download snapshot
                </button>
                {pendingDelete === v.id ? (
                  <>
                    <button
                      className="link"
                      onClick={() =>
                        historyTask.run(async () => {
                          await removeVersion(v.id);
                          list(await listVersions());
                          askDelete(null);
                        })
                      }
                    >
                      Confirm removal
                    </button>
                    <button className="link" onClick={() => askDelete(null)}>
                      Cancel
                    </button>
                  </>
                ) : (
                  <button className="link" onClick={() => askDelete(v.id)}>
                    Remove
                  </button>
                )}
              </div>
            </div>
          ))}
        </Modal>
      )}
    </Frame>
  );
}
mount(App);
