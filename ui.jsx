import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig, motion } from 'framer-motion';
import { zipSync } from 'fflate';
import {
  Cross2Icon,
  LockClosedIcon,
  QuestionMarkCircledIcon,
  ResetIcon,
  UploadIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
} from '@radix-ui/react-icons';
export function mount(App) {
  createRoot(document.querySelector('#root')).render(
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>,
  );
}
export function save(name, data, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 40000);
}
export function zip(name, entries) {
  const values = Object.create(null),
    used = new Set();
  for (const [path, data] of entries) {
    const norm = path.normalize('NFKC').toLowerCase();
    if (
      used.has(norm) ||
      norm
        .split('/')
        .some(
          (s) =>
            !s ||
            s === '..' ||
            s === '.' ||
            /[\\:\x00-\x1f]/.test(s) ||
            ['__proto__', 'constructor', 'prototype'].includes(s),
        )
    )
      throw Error('Invalid or duplicate file name – ' + path);
    used.add(norm);
    values[path] = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  }
  save(name, zipSync(values, { level: 4 }), 'application/zip');
}
export async function read(file, max = 10e6) {
  if (!file || file.size > max) throw Error('File is missing or larger than ' + max / 1e6 + ' MB.');
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      await file.arrayBuffer(),
    );
  } catch {
    throw Error('Save as UTF-8 – ' + file.name);
  }
}
export function checkBatch(files) {
  if (!files.length || files.length > 100 || files.reduce((x, f) => x + f.size, 0) > 40e6)
    throw Error('Choose up to 100 files totaling 40 MB or less.');
  const used = new Set();
  for (const { name } of files) {
    const k = name.normalize('NFKC').toLowerCase();
    if (used.has(k) || /[\\:\x00-\x1f]/.test(k))
      throw Error('Duplicate or invalid file name – ' + name);
    used.add(k);
  }
}
export function useTask() {
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function run(fn) {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(e.message || 'Could not read the file.');
    } finally {
      setBusy(false);
    }
  }
  return { run, error, busy, reset: () => setError('') };
}
export function Pick({
  id,
  accept,
  folder = false,
  multi = false,
  onPick,
  children,
  styleName = 'btn',
  disabled = false,
}) {
  const ref = useRef();
  return (
    <>
      <input
        id={id}
        type="file"
        hidden
        ref={ref}
        accept={accept}
        multiple={multi || folder}
        {...(folder ? { webkitdirectory: '' } : {})}
        onChange={(e) => {
          const a = Array.from(e.target.files);
          e.target.value = '';
          if (a.length) onPick(a);
        }}
      />
      <button
        className={styleName}
        disabled={disabled}
        onClick={() => ref.current.click()}
        data-pick={id}
      >
        {children}
      </button>
    </>
  );
}
export function Modal({ title, close, children }) {
  const ref = useRef();
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="spread sticky top-0 bg-white px-5 pt-4 pb-3 border-b z-[2]">
        <h2>{title}</h2>
        <button className="icon" aria-label="Close" onClick={close}>
          <Cross2Icon />
        </button>
      </div>
      <div className="pads space-y-4">{children}</div>
    </dialog>
  );
}
export function Frame({
  name,
  icon: Icon,
  tag,
  title,
  caption,
  demo,
  onReset,
  help,
  actions,
  task,
  children,
}) {
  const [how, setHow] = useState(false),
    [reset, ask] = useState(false);
  return (
    <>
      <header className="bg-white border-b headbar">
        <div className="wrap flex items-center justify-between py-4 gap-3">
          <div className="line">
            <span className="rounded-xl p-2.5 text-white bg-[var(--accent)]">
              <Icon className="!w-5 !h-5" />
            </span>
            <span className="text-[22px] tracking-[-.05em] font-[680]">{name}</span>
            <span className="hidden sm:inline text-sm muted border-l pl-3">{tag}</span>
          </div>
          <div className="line">
            <span className="hidden md:flex gap-1.5 text-[13px] muted items-center pr-2">
              <LockClosedIcon />
              Runs locally
            </span>
            <button className="btn" onClick={() => setHow(true)}>
              <QuestionMarkCircledIcon />
              How to use
            </button>
          </div>
        </div>
      </header>
      <div className="wrap pb-12">
        <div className="spread my-6 sm:my-9">
          <div>
            <h1>{title}</h1>
            <p className="muted mt-2 max-w-[62ch]">{caption}</p>
          </div>
          <div className="line">{actions}</div>
        </div>
        <div className="spread mb-3">
          <div className="line">
            <span className={'chip ' + (demo ? 'wash' : 'chipgray')}>
              <span className="rounded-full bg-current w-1.5 h-1.5" />
              {demo ? 'Sample project' : 'Your files'}
            </span>
            <span className="muted text-[13px]">
              {demo
                ? 'Try the sample or open your own files'
                : 'Your original files stay untouched'}
            </span>
          </div>
          <button className="link" onClick={() => ask(true)}>
            <ResetIcon />
            Reset sample
          </button>
        </div>
        {task.error && (
          <div role="alert" className="msg spread mb-4">
            <span>{task.error}</span>
            <button aria-label="Dismiss message" className="icon" onClick={task.reset}>
              <Cross2Icon />
            </button>
          </div>
        )}
        {task.busy && (
          <p role="status" className="chip wash animate-pulse mb-3">
            Processing files…
          </p>
        )}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 150, damping: 21 }}
          className="gridwork"
        >
          {children}
        </motion.div>
        <footer className="spread text-[12px] muted mt-6 pt-4 stripe">
          <span>{name} 0.2.0 &nbsp; / &nbsp; Local processing</span>
          <span>
            <a
              className="link"
              target="_blank"
              rel="noopener noreferrer"
              href={'https://github.com/davidamon09-ui/' + name.toLowerCase()}
            >
              Source &amp; offline download
            </a>
          </span>
        </footer>
      </div>
      {how && (
        <Modal title={'Using ' + name} close={() => setHow(false)}>
          {help}
          <p className="muted text-sm">
            Your browser processes files locally. Only explicitly saved data persists here. Review
            exports before sharing.
          </p>
          <details className="text-sm">
            <summary>Software licenses</summary>
            <pre className="mono max-h-60 overflow-auto">
              {document.querySelector('#licenses').content.textContent}
            </pre>
          </details>
        </Modal>
      )}
      {reset && (
        <Modal title="Restore the sample?" close={() => ask(false)}>
          <p>This clears unsaved work in this tab. Previous downloads are unaffected.</p>
          <div className="line">
            <button
              className="btn primary"
              onClick={() => {
                onReset();
                task.reset();
                ask(false);
              }}
            >
              Reset sample
            </button>
            <button className="btn" onClick={() => ask(false)}>
              Cancel
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
export function Drop({ accept, onFiles, id, label, detail, kind }) {
  const [over, setOver] = useState(false);
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onFiles([...e.dataTransfer.files]);
      }}
      className={
        'hero-pane rounded-2xl pads relative ' + (over ? 'ring-4 ring-[var(--light)]' : '')
      }
    >
      <svg
        viewBox="0 0 300 68"
        className="!w-full !h-[58px] mb-4"
        aria-hidden="true"
        fill="none"
        style={{ color: 'var(--light)' }}
      >
        {Array.from({ length: 76 }, (_, i) => {
          const h =
            kind === 'cue'
              ? 4 +
                Math.pow(Math.sin(i * 0.18) + 0.6 * Math.cos(i * 0.5), 2) * 9 +
                Math.pow(Math.sin(i * 1.41), 2) * 13
              : 3 + Math.sin(i * 0.13) * 2;
          return (
            <path
              key={i}
              d={'M' + i * 4 + ' ' + (34 - h * 0.8) + 'v' + h * 1.6}
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              opacity={kind === 'cue' ? 0.55 + (i % 6) / 14 : 0.25}
            />
          );
        })}
        {kind === 'cue' ? (
          <>
            <path d="M183 3V65" stroke="#fff" />
            <path fill="#fff" d="M178 1h10l-5 7z" />
          </>
        ) : (
          <>
            {[0, 1, 2].map((n) => (
              <g key={n} stroke="currentColor" strokeWidth={2}>
                <path d={'M6 ' + (8 + n * 26) + 'H79C118 ' + (8 + n * 26) + ' 118 34 157 34H236'} />
                <rect x="4" y={4 + n * 26} width="8" height="8" rx="2" fill="currentColor" />
              </g>
            ))}
            <path stroke="white" strokeWidth="2" d="M214 34h80m-12-10 12 10-12 10" />
            <circle cx="158" cy="34" r="7" fill="white" />
          </>
        )}
      </svg>
      <h2>{label}</h2>
      <p className="text-sm opacity-80 mt-1.5 mb-4">{detail}</p>
      <Pick id={id} accept={accept} multi onPick={onFiles} styleName="btn w-full">
        <UploadIcon />
        Choose files
      </Pick>
    </div>
  );
}
export function Pager({ page, count, set, per = 50 }) {
  const total = Math.ceil(count / per);
  if (total <= 1) return null;
  return (
    <div className="stripe spread p-3 text-sm">
      <button
        disabled={page === 0}
        className="icon"
        aria-label="Previous"
        onClick={() => set(page - 1)}
      >
        <ChevronLeftIcon />
      </button>
      Page {page + 1} of {total}
      <button
        className="icon"
        aria-label="Next"
        disabled={page + 1 >= total}
        onClick={() => set(page + 1)}
      >
        <ChevronRightIcon />
      </button>
    </div>
  );
}
export function Empty({ children }) {
  return <div className="p-8 my-6 text-center muted text-sm">{children}</div>;
}
export function Download({ click, disabled, children, id }) {
  return (
    <button id={id || 'export'} disabled={disabled} onClick={click} className="btn primary">
      <DownloadIcon />
      {children}
    </button>
  );
}
export function Tabs({ values, value, onChange }) {
  return (
    <div className="bg-[var(--soft)] rounded-lg inline-flex flex-wrap gap-0.5 p-1">
      {Object.entries(values).map(([v, label]) => (
        <button
          type="button"
          className="tab"
          key={v}
          onClick={() => onChange(v)}
          aria-pressed={value === v}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
