// Guided restore, shared by the setup screen (a new computer) and Host options → Data & backups.
// Pick a backup file (finance-….db from a backups folder, or an encrypted finance-….lnbak from the cloud folder),
// enter the backup password or recovery key if it's encrypted, confirm, and the app puts it in place. The data that
// was there is kept in the backups folder first.
window.FDRestore = function (host, opts) {
  const A = window.FDApp; if (!A || !A.restorePick) return;
  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props || {}); e.append(...kids); return e; };
  const clean = (e) => String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  const box = el('div', { className: 'fd-restore' }); host.append(box);
  const msg = el('p', { className: 'note' });
  let picked = null;
  const reset = () => { picked = null; draw(); };
  function draw() {
    box.replaceChildren();
    if (!picked) {
      const b = el('button', { type: 'button', className: 'q', textContent: opts.label || 'Restore from a backup…' });
      b.addEventListener('click', async () => { b.disabled = true; msg.textContent = ''; msg.className = 'note';
        try { picked = await A.restorePick(); } catch (e) { msg.textContent = clean(e); msg.className = 'note bad'; }
        b.disabled = false; draw(); });
      box.append(b, msg); return;
    }
    if (picked.error) { msg.textContent = picked.error; msg.className = 'note bad'; picked = null; draw(); return; }
    const what = el('p', { className: 'note' });
    what.append(el('b', { textContent: picked.name }), picked.encrypted ? ' is an encrypted backup.' : picked.ok ? ` checks out: ${picked.books} dashboard${picked.books === 1 ? '' : 's'}, ${picked.docs} saved items, ${picked.files} receipt photo${picked.files === 1 ? '' : 's'}.` : ` didn’t pass the check (${picked.detail || 'unreadable'}). Pick another copy.`);
    box.append(what);
    if (!picked.encrypted && !picked.ok) { const again = el('button', { type: 'button', className: 'q', textContent: 'Pick another file' }); again.addEventListener('click', reset); box.append(again); return; }
    let pw = null;
    if (picked.encrypted) {
      pw = el('input', { type: 'password', id: 'rsSecret', className: 'q', style: 'width:100%', placeholder: 'Backup password or recovery key', autocomplete: 'off' });
      box.append(el('label', { className: 'f', htmlFor: 'rsSecret', textContent: 'Backup password or recovery key' }), pw);
    }
    const warn = el('p', { className: 'note', textContent: opts.warn || 'This replaces the data on this computer with the backup. What’s there now is kept in the backups folder first.' });
    const go = el('button', { type: 'button', className: 'b', textContent: 'Restore this backup' });
    const cancel = el('button', { type: 'button', className: 'q', textContent: 'Cancel' }); cancel.addEventListener('click', () => { msg.textContent = ''; reset(); });
    go.addEventListener('click', async () => {
      go.disabled = true; cancel.disabled = true; msg.className = 'note'; msg.textContent = 'Restoring… Larenest pauses while the file is put in place.';
      const s = pw ? pw.value.trim() : '';
      const secret = s ? { password: s, recovery: s } : {}; // either one opens it; the password is tried first
      try {
        const r = await A.restoreRun({ file: picked.file, dataDir: opts.dataDir ? opts.dataDir() : '', ...secret });
        if (!r.ok) { msg.className = 'note bad'; msg.textContent = r.error; go.disabled = false; cancel.disabled = false; if (pw) pw.focus(); return; }
        msg.className = 'note ok'; msg.textContent = `Restored ${picked.name}.` + (r.savedAs ? ' The data that was here is saved as ' + r.savedAs.split(/[\\/]/).pop() + ' in the backups folder.' : '');
        picked = null; box.replaceChildren(msg); if (opts.onDone) opts.onDone(r);
      } catch (e) { msg.className = 'note bad'; msg.textContent = clean(e); go.disabled = false; cancel.disabled = false; }
    });
    const bar = el('div', { style: 'display:flex;gap:8px;margin-top:8px;justify-content:flex-end' }, cancel, go);
    box.append(warn, bar, msg);
  }
  draw();
};
